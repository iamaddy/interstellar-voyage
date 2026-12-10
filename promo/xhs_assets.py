"""Xiaohongshu listing images: icon PNGs and covers (3:4, 1:1, 9:16) from a rendered promo frame.
Usage (from promo/): python3 xhs_assets.py frames/f00978.jpg
"""
import sys, pathlib
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = pathlib.Path('xiaohongshu'); OUT.mkdir(exist_ok=True)
src = Image.open(sys.argv[1]).convert('RGB')          # 1080x1920 promo frame
THIN = '/System/Library/Fonts/STHeiti Light.ttc'
SANS = '/System/Library/Fonts/Hiragino Sans GB.ttc'
EN = '/System/Library/Fonts/HelveticaNeue.ttc'

def spaced(draw, cx, y, text, font, spacing, fill):
    """Centered text with letter spacing (PIL has none)."""
    widths = [draw.textlength(c, font=font) for c in text]
    total = sum(widths) + spacing * (len(text) - 1)
    x = cx - total / 2
    for c, w in zip(text, widths):
        draw.text((x, y), c, font=font, fill=fill); x += w + spacing

def shade(img, top=0.55, bottom=0.35):
    """Darken top and bottom bands so the type reads over the scene."""
    w, h = img.size
    g = Image.new('L', (1, h))
    for y in range(h):
        k = y / h
        a = max(0, (0.42 - k) / 0.42) * top + max(0, (k - 0.7) / 0.3) * bottom
        g.putpixel((0, y), int(255 * min(1, a)))
    black = Image.new('RGB', (w, h), (0, 0, 0))
    return Image.composite(black, img, g.resize((w, h)))

def cover(size, crop_box, title_y, name):
    img = src.crop(crop_box).resize(size, Image.LANCZOS)
    img = shade(img)
    w, h = size; s = w / 1080
    glow = Image.new('RGBA', size, (0, 0, 0, 0)); d = ImageDraw.Draw(glow)
    big = ImageFont.truetype(THIN, int(150 * s)); en = ImageFont.truetype(EN, int(30 * s), index=7)
    sub = ImageFont.truetype(SANS, int(40 * s), index=0); small = ImageFont.truetype(SANS, int(30 * s), index=0)
    y = title_y * h
    for dd in (d,):
        spaced(dd, w / 2, y, '星际穿越', big, 40 * s, (238, 244, 255, 255))
        spaced(dd, w / 2, y + 185 * s, 'INTERSTELLAR', en, 16 * s, (200, 220, 255, 190))
        spaced(dd, w / 2, y + 250 * s, '3D 硬科幻太空飞行', sub, 8 * s, (232, 240, 255, 235))
        spaced(dd, w / 2, y + 315 * s, '七个章节 · 从地球飞到黑洞边缘', small, 5 * s, (205, 218, 240, 200))
    shadow = glow.split()[3].filter(ImageFilter.GaussianBlur(14 * s)).point(lambda v: int(v * 0.7))
    img.paste((0, 0, 0), (0, 0), shadow)
    img.paste(glow, (0, 0), glow)
    img.save(OUT / name, optimize=True)
    print(name, img.size, (OUT / name).stat().st_size // 1024, 'KB')

# 3:4 note cover 1080x1440: window over the black hole and the ship
cover((1080, 1440), (0, 160, 1080, 1600), 0.075, 'cover-3x4.png')
# 1:1 card 1080x1080
cover((1080, 1080), (0, 40, 1080, 1120), 0.05, 'cover-1x1.png')
# 9:16 full frame 1080x1920
cover((1080, 1920), (0, 0, 1080, 1920), 0.09, 'cover-9x16.png')

# icon: the same artwork as the makegame icon
icon = Image.open('shots/makegame/interstellar-768.webp').convert('RGB')
for n in (512, 1024):
    icon.resize((n, n), Image.LANCZOS).save(OUT / f'icon-{n}.png', optimize=True)
    print(f'icon-{n}.png', (OUT / f'icon-{n}.png').stat().st_size // 1024, 'KB')
