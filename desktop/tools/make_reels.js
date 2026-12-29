'use strict';
// Assemble review reels from tools/anim-shots/<scenario>/frame-*.png:
//   tools/anim-reels/<scenario>.gif        — looping GIF (8 fps, 300px wide)
//   tools/anim-reels/<scenario>-sheet.png  — one-row contact sheet with indices
// Desktop frames are landscape, so the sheet tiles preserve aspect ratio
// inside a landscape box (the mobile mirror resizes to a fixed portrait
// tile that suits 390×844 frames).
// Usage: node tools/make_reels.js
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'tools', 'anim-shots');
const REELS = path.join(ROOT, 'tools', 'anim-reels');
fs.mkdirSync(REELS, { recursive: true });

const dirs = fs.readdirSync(SHOTS).filter(d => fs.statSync(path.join(SHOTS, d)).isDirectory()).sort();
if (!dirs.length) { console.error('no scenario dirs in ' + SHOTS + ' — run anim_check.js first'); process.exit(1); }

for (const dir of dirs) {
  const frames = fs.readdirSync(path.join(SHOTS, dir)).filter(f => /^frame-\d+\.png$/.test(f)).sort();
  if (!frames.length) { console.log('skip (empty):', dir); continue; }

  // GIF via ffmpeg (glob input, high-quality palette)
  const gif = spawnSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-framerate', '8',
    '-pattern_type', 'glob', '-i', path.join(SHOTS, dir, 'frame-*.png'),
    '-vf', 'scale=300:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3',
    '-loop', '0',
    path.join(REELS, dir + '.gif'),
  ], { encoding: 'utf8' });
  if (gif.status !== 0) { console.error('GIF failed:', dir, gif.stderr); process.exit(1); }

  // contact sheet via PIL (one row, indexed, aspect preserved in a landscape box)
  const py = spawnSync('python3', ['-c', `
from PIL import Image, ImageDraw
import glob, os
d = "${path.join(SHOTS, dir)}"
files = sorted(glob.glob(os.path.join(d, "frame-*.png")))
BOX = (430, 270)
GUT, PAD = 6, 10
tiles = []
for f in files:
    im = Image.open(f).convert("RGB")
    im.thumbnail(BOX, Image.LANCZOS)
    tiles.append(im)
TW, TH = BOX
W = PAD*2 + sum(t.width for t in tiles) + (len(tiles)-1)*GUT
H = PAD*2 + TH + 18
sheet = Image.new("RGB", (W, H), (250, 250, 248))
draw = ImageDraw.Draw(sheet)
x = PAD
for i, t in enumerate(tiles):
    sheet.paste(t, (x + (BOX[0]-t.width)//2, PAD + (BOX[1]-t.height)//2))
    draw.text((x + BOX[0]//2 - 4, PAD + TH + 4), str(i+1), fill=(60, 58, 50))
    x += t.width + GUT
sheet.save("${path.join(REELS, dir + '-sheet.png')}")
print("sheet", len(files), "frames")
`], { encoding: 'utf8' });
  if (py.status !== 0) { console.error('sheet failed:', dir, py.stderr); process.exit(1); }
  console.log('reel:', dir, '(' + frames.length + ' frames)');
}
console.log('done —', REELS);