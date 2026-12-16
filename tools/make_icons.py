"""Generate app icons in the app's printer's-paper palette:
warm paper background, ink-colored open book, rubric-red cross."""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'web', 'icons')
OUT = os.path.abspath(OUT)
os.makedirs(OUT, exist_ok=True)

PAPER = (245, 243, 238, 255)   # --bg
INK   = (35, 32, 25, 255)      # --text / --accent
PAPER_CARD = (252, 251, 248, 255)
RULE  = (216, 211, 198, 255)   # --border
RUBRIC = (161, 44, 30, 255)    # --rubric


def _draw_book(d, S):
    """Open book in ink with rubric-red cross above, on a 512 grid."""
    cx = S(256)
    # left page (slightly darker paper tone for the near page)
    d.polygon([(S(96), S(196)), (S(248), S(172)), (S(248), S(376)), (S(96), S(400))], fill=PAPER_CARD)
    # right page
    d.polygon([(S(264), S(172)), (S(416), S(196)), (S(416), S(400)), (S(264), S(376))], fill=PAPER)
    # ink outline: draw both page quads as outlines
    for quad in ([(S(96), S(196)), (S(248), S(172)), (S(248), S(376)), (S(96), S(400))],
                 [(S(264), S(172)), (S(416), S(196)), (S(416), S(400)), (S(264), S(376))]):
        d.line(quad + [quad[0]], fill=INK, width=max(2, S(10)))
    # rubric text lines inside the pages
    for i, y in enumerate([222, 254, 286, 318]):
        d.line([(S(126), S(y + 18)), (S(222), S(y))], fill=RULE, width=max(2, S(7)))
        d.line([(S(290), S(y)), (S(386), S(y + 18))], fill=RULE, width=max(2, S(7)))
    # spine
    d.line([(S(256), S(172)), (S(256), S(376))], fill=INK, width=max(2, S(8)))
    # rubric-red cross above the book
    cw = max(3, S(16))
    d.rectangle([cx - cw // 2, S(48), cx + cw // 2, S(140)], fill=RUBRIC)
    d.rectangle([S(218), S(72), S(294), S(72) + cw], fill=RUBRIC)


def make_icon(size, path):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = int(size * 0.22)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=PAPER)
    d = ImageDraw.Draw(img)
    s = size / 512.0
    def S(v): return int(v * s)
    _draw_book(d, S)
    img.save(path)
    print('wrote', path)


def make_launcher(size, path):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, size - 1, size - 1], fill=PAPER)
    s = size / 512.0
    def S(v): return int(v * s)
    _draw_book(d, S)
    img.save(path)
    print('wrote', path)


def make_maskable(size, path):
    """Full-bleed paper background; artwork inside the central 80% safe zone."""
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, size - 1, size - 1], fill=PAPER)
    s = size / 512.0
    inset = 0.10  # 10% margin each side -> artwork within central 80%
    def S(v): return int((v * 0.8 + 512.0 * inset) * s)
    _draw_book(d, S)
    img.save(path)
    print('wrote', path)


def make_notification_icon(size, path):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size / 96.0
    def S(v): return int(v * s)
    white = (255, 255, 255, 255)
    d.polygon([(S(8), S(34)), (S(46), S(28)), (S(46), S(78)), (S(8), S(84))], fill=white)
    d.polygon([(S(50), S(28)), (S(88), S(34)), (S(88), S(84)), (S(50), S(78))], fill=white)
    d.rectangle([S(46), S(26), S(50), S(80)], fill=(0, 0, 0, 0))
    img.save(path)
    print('wrote', path)


make_icon(512, os.path.join(OUT, 'icon-512.png'))
make_icon(192, os.path.join(OUT, 'icon-192.png'))
make_icon(128, os.path.join(OUT, 'icon-128.png'))
make_icon(64,  os.path.join(OUT, 'icon-64.png'))
make_launcher(512, os.path.join(OUT, 'ic_launcher.png'))
make_launcher(192, os.path.join(OUT, 'ic_launcher-192.png'))
make_maskable(512, os.path.join(OUT, 'icon-maskable-512.png'))
make_maskable(192, os.path.join(OUT, 'icon-maskable-192.png'))
make_notification_icon(96, os.path.join(OUT, 'ic_notification.png'))
make_notification_icon(48, os.path.join(OUT, 'ic_notification-48.png'))