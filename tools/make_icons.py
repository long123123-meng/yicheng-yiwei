#!/usr/bin/env python3
"""生成 PWA 图标：红底「味」字，与页面 favicon 保持同一套视觉。

用法：python tools/make_icons.py
输出：assets/icons/icon-192.png、icon-512.png、icon-maskable-512.png
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

RED = (191, 59, 43, 255)        # #BF3B2B，与 favicon 一致
CREAM = (255, 246, 236, 255)    # #FFF6EC
GOLD = (232, 178, 92, 110)   # 半透明金，只做细环

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\msyhbd.ttc",
    r"C:\Windows\Fonts\msyh.ttc",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
]


def load_font(size):
    for p in FONT_CANDIDATES:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def draw_icon(size: int, maskable: bool) -> Image.Image:
    """maskable 版本内容缩到 68%，保证被系统裁成圆形时不切字。"""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if maskable:
        # 满铺底色，四角不留透明，系统怎么裁都不会露黑边
        d.rectangle([0, 0, size, size], fill=RED)
    else:
        radius = int(size * 0.22)
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=RED)

    # 细金环作装饰，取在字号外侧一点
    scale = 0.60 if maskable else 0.66
    ring = int(size * scale)
    pad = (size - ring) // 2
    d.ellipse([pad, pad, pad + ring, pad + ring], outline=GOLD, width=max(1, size // 120))

    text = "味"
    font = load_font(int(size * (0.30 if maskable else 0.38)))
    bbox = d.textbbox((0, 0), text, font=font)
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((size - w) / 2 - bbox[0], (size - h) / 2 - bbox[1]), text, font=font, fill=CREAM)

    return img


def main():
    for size in (192, 512):
        p = OUT / f"icon-{size}.png"
        draw_icon(size, False).save(p, optimize=True)
        print(f"  {p.name}  {p.stat().st_size / 1024:.1f} KB")

    p = OUT / "icon-maskable-512.png"
    draw_icon(512, True).save(p, optimize=True)
    print(f"  {p.name}  {p.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
