# -*- coding: utf-8 -*-
"""为城市封面与菜品图生成 WebP 版本（宽度按展示尺寸下调，避免超采样）。"""
import os, glob
from PIL import Image

def build(pattern, out_dir, width, quality):
    files = sorted(glob.glob(pattern))
    before = after = 0
    for f in files:
        name = os.path.splitext(os.path.basename(f))[0]
        out = os.path.join(out_dir, name + '.webp')
        before += os.path.getsize(f)
        im = Image.open(f).convert('RGB')
        if im.width > width:
            h = round(im.height * width / im.width)
            im = im.resize((width, h), Image.LANCZOS)
        im.save(out, 'WEBP', quality=quality, method=6)
        after += os.path.getsize(out)
    print('%s: %d 张  %.1fMB -> %.1fMB (%.0f%% 缩减)' % (
        out_dir, len(files), before/1048576, after/1048576, (1-after/before)*100))
    return len(files), before, after

build('assets/img/cities/*.jpg', 'assets/img/cities', 840, 78)
build('assets/img/dishes/*.jpg', 'assets/img/dishes', 640, 76)
