#!/usr/bin/env python3
"""把站点绝对域名批量换成目标部署域名。

用于在 workbuddy 托管域名与 GitHub Pages 域名之间切换。
只改「站点自身的对外地址」（canonical / og / JSON-LD / sitemap / robots / 分享链接），
不动云端接口地址（recommend.js、reviews.js 里的 ENDPOINT 指向后端服务，与静态站点托管位置无关）。

用法：
    python tools/set_site_url.py --to https://long123123-meng.github.io/yicheng-yiwei
    python tools/set_site_url.py --to https://yicheng-yiwei.app.workbuddy.host
"""
import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_FROM = "https://yicheng-yiwei.app.workbuddy.host"

# 全量替换的文件（这些文件里的域名只用于站点自身地址）
FULL_REPLACE = [
    "index.html",
    "city.html",
    "shops.html",
    "sitemap.xml",
    "robots.txt",
]

# 只替换特定变量的文件：文件名 -> 行前缀
LINE_REPLACE = {
    "assets/js/city.js": ("const SITE =",),
}


def replace_full(path: Path, old: str, new: str) -> int:
    text = path.read_text(encoding="utf-8")
    n = text.count(old)
    if n:
        path.write_text(text.replace(old, new), encoding="utf-8", newline="\n")
    return n


def replace_lines(path: Path, prefixes, old: str, new: str) -> int:
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    n = 0
    for i, line in enumerate(lines):
        if any(line.lstrip().startswith(p) for p in prefixes) and old in line:
            lines[i] = line.replace(old, new)
            n += 1
    if n:
        path.write_text("".join(lines), encoding="utf-8", newline="\n")
    return n


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--to", required=True, help="目标站点根地址，不带结尾斜杠")
    ap.add_argument("--from", dest="src", default=None, help="原站点根地址，默认自动探测")
    args = ap.parse_args()

    new = args.to.rstrip("/")
    if not re.match(r"^https://[^/\s]+", new):
        print(f"目标地址不合法：{new}", file=sys.stderr)
        return 1

    # 自动探测当前域名：以 index.html 的 canonical 为准
    if args.src:
        old = args.src.rstrip("/")
    else:
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        m = re.search(r'<link rel="canonical" href="(https://[^/"]+)', html)
        if not m:
            print("未能从 index.html 探测到 canonical，请用 --from 指定", file=sys.stderr)
            return 1
        old = m.group(1)

    if old == new:
        print(f"已经是 {new}，无需修改")
        return 0

    total = 0
    for rel in FULL_REPLACE:
        p = ROOT / rel
        if not p.exists():
            print(f"跳过（不存在）：{rel}")
            continue
        n = replace_full(p, old, new)
        total += n
        print(f"{rel}: {n} 处")

    for rel, prefixes in LINE_REPLACE.items():
        p = ROOT / rel
        if not p.exists():
            continue
        n = replace_lines(p, prefixes, old, new)
        total += n
        print(f"{rel}: {n} 处")

    print(f"\n完成：{old} -> {new}，共 {total} 处")
    if total == 0:
        print("警告：没有匹配到任何内容，请检查原域名", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
