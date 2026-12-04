# -*- coding: utf-8 -*-
"""
按目的地抓取真实照片，裁成 4:3 卡片封面。
用法：python _fetch_photos.py cities.json  // {out_path: "搜索词"}
"""
import json, os, re, sys, io, hashlib, html
import urllib.request, urllib.parse
from PIL import Image

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

FREE_HOSTS = ("upload.wikimedia.org", "images.unsplash.com", "images.pexels.com",
              "cdn.pixabay.com", "static.pexels.com", "images.pexels.com")


def fetch(url, timeout=25, referer=None):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,image/avif,image/webp,image/*,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9",
        **({"Referer": referer} if referer else {}),
    })
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def bing_urls(query, pages=2):
    out = []
    for p in range(pages):
        q = urllib.parse.quote(query)
        url = (f"https://cn.bing.com/images/search?q={q}&first={p*35+1}"
               f"&count=35&qft=+filterui:imagesize-large&form=IRFLTR")
        try:
            raw = fetch(url).decode("utf-8", "ignore")
        except Exception as e:
            print("  search fail", e)
            continue
        found = re.findall(r'murl&quot;:&quot;(.*?)&quot;', raw)
        found = [html.unescape(u) for u in found if u.startswith("http")]
        out.extend(found)
    # 免费图源优先，其余按原顺序
    free = [u for u in out if any(h in u for h in FREE_HOSTS)]
    rest = [u for u in out if u not in free]
    return free + rest


def score_img(im):
    w, h = im.size
    if w < 900 or h < 600:
        return 0
    ar = w / h
    if not (1.15 <= ar <= 2.1):
        return 0
    s = min(w, 3000) / 1000.0
    if 1.3 <= ar <= 1.75:
        s += 1.0
    return s


def cover(raw, out_path, size=(1000, 750)):
    im = Image.open(io.BytesIO(raw))
    if im.mode != "RGB":
        im = im.convert("RGB")
    w, h = im.size
    tw, th = size
    target = tw / th
    if w / h > target:
        nw = int(h * target)
        x = (w - nw) // 2
        im = im.crop((x, 0, x + nw, h))
    else:
        nh = int(w / target)
        y = max(0, int((h - nh) * 0.38))   # 略微偏上，多留天空/建筑
        im = im.crop((0, y, w, y + nh))
    im = im.resize(size, Image.LANCZOS)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    im.save(out_path, "JPEG", quality=82, optimize=True, progressive=True)
    return im.size


def grab(query, out_path, tries=8, verbose=True):
    urls = bing_urls(query, pages=2)
    if verbose:
        print(f"[{query}] 候选 {len(urls)}")
    best = None
    for u in urls[:tries + 6]:
        try:
            raw = fetch(u, timeout=15, referer="https://cn.bing.com/")
        except Exception:
            continue
        if len(raw) < 40 * 1024:
            continue
        try:
            im = Image.open(io.BytesIO(raw))
            s = score_img(im)
        except Exception:
            continue
        if s <= 0:
            continue
        if best is None or s > best[0]:
            best = (s, raw, u)
            if s >= 2.4 and not any(h in u for h in FREE_HOSTS):
                break
    if not best:
        print("  !! no image", query)
        return None
    cover(best[1], out_path)
    print(f"  ok {out_path} <- {best[2][:90]}")
    return best[2]


if __name__ == "__main__":
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    manifest = {}
    for out_path, q in spec.items():
        if os.path.exists(out_path) and "--force" not in sys.argv:
            print("skip", out_path)
            continue
        src = grab(q, out_path)
        if src:
            manifest[out_path] = {"query": q, "src": src}
    if manifest:
        mf = "_photo_sources.json"
        old = json.load(open(mf, encoding="utf-8")) if os.path.exists(mf) else {}
        old.update(manifest)
        json.dump(old, open(mf, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
