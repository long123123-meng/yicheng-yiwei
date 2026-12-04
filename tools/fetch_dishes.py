# -*- coding: utf-8 -*-
"""菜品图（360 图片源，白名单优先）。输出 800x600。"""
import io, os, json, sys, threading, queue, urllib.request, urllib.parse
from PIL import Image

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36"
LOCK = threading.Lock()

CLEAN = ("c-ctrip.com", "qunarzz.com", "sinaimg.cn", "itc.cn", "zhimg.com",
         "mafengwo", "xiachufang", "meishichina", "douguo", "sohu.com",
         "517cdn", "tripcdn", "qunar", "dianping")
BAD = ("699pic", "58pic", "qiantu", "zcool", "tuchong", "gettyimages", "veer",
       "nipic", "bigstock", "shutterstock", "adobe", "pngtree", "lovepik",
       "51miz", "xuexila", "doc88", "book118", "taobao", "tmall", "jd.com",
       "aliimg", "baidu.com/it/u=", "bdstatic.com/-")
SKIP_WORDS = ("报价", "价格表", "菜单", "做法大全", "简笔", "矢量", "素材", "海报",
              "模板", "PSD", "设计", "教程", "图片大全", "头像", "壁纸")

def so360(q, pn=40):
    url = "https://image.so.com/j?q=" + urllib.parse.quote(q) + "&src=srp&sn=0&pn=%d" % pn
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://image.so.com/"})
    return json.loads(urllib.request.urlopen(req, timeout=12).read().decode("utf-8", "ignore")).get("list", [])

def fetch(u):
    req = urllib.request.Request(u, headers={"User-Agent": UA, "Referer": "https://image.so.com/"})
    return urllib.request.urlopen(req, timeout=12).read()

def save(raw, out, size=(800, 600)):
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    w, h = im.size; tw, th = size; t = tw / th
    if w / h > t:
        nw = int(h * t); x = (w - nw) // 2; im = im.crop((x, 0, x + nw, h))
    else:
        nh = int(w / t); y = max(0, int((h - nh) * 0.45)); im = im.crop((0, y, w, y + nh))
    im = im.resize(size, Image.LANCZOS)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, "JPEG", quality=82, optimize=True, progressive=True)

def grab(dish, city, out):
    items = so360("%s %s" % (dish, city), 40)
    cands = []
    for it in items:
        title = (it.get("title") or "").replace(" ", "")
        if dish not in title: continue
        if any(w in title for w in SKIP_WORDS): continue
        w, h = int(it.get("width") or 0), int(it.get("height") or 0)
        if w < 700 or h < 400: continue
        if not (1.05 <= w / h <= 2.3): continue
        u = it.get("img") or it.get("thumb")
        if not u or any(b in u for b in BAD): continue
        score = min(w, 2400) / 1000 + (1 if 1.2 <= w / h <= 1.9 else 0)
        if any(c in u for c in CLEAN): score += 1.2
        cands.append((score, u))
    cands.sort(key=lambda x: -x[0])
    for score, u in cands[:10]:
        try: raw = fetch(u)
        except Exception: continue
        if len(raw) < 45 * 1024: continue
        try:
            im = Image.open(io.BytesIO(raw))
            if im.size[0] < 700: continue
        except Exception: continue
        save(raw, out)
        with LOCK:
            with open("_dish_sources.jsonl", "a", encoding="utf-8") as f:
                f.write(json.dumps({"path": out, "src": u, "score": round(score, 2)}, ensure_ascii=False) + "\n")
        return True
    return False

def worker(q):
    while True:
        try: dish, city, out = q.get_nowait()
        except queue.Empty: return
        try:
            print(("ok  " if grab(dish, city, out) else "MISS") + " " + out, flush=True)
        except Exception as e:
            print("ERR " + out + " " + str(e), flush=True)

if __name__ == "__main__":
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))
    todo = [tuple(v) + (p,) for p, v in jobs.items() if not os.path.exists(p)]
    print("todo", len(todo), flush=True)
    q = queue.Queue()
    for t in todo: q.put(t)
    ths = [threading.Thread(target=worker, args=(q,), daemon=True) for _ in range(4)]
    for t in ths: t.start()
    for t in ths: t.join()
