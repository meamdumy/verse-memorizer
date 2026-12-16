"""Combine raw/en_bsb.json + raw/en_web.json into web/bible-data.js.

Output format:
  window.BIBLE_DATA = {"bsb":[{abbrev,name,chapters:[[v,...],...]} x66], "web":[...]}
"""
import json, os, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
RAW = os.path.join(ROOT, 'raw')
OUT = os.path.join(ROOT, 'web', 'bible-data.js')

BST_NAME = {'en_bsb.json': 'bsb_bst.json', 'en_web.json': 'web_bst.json'}

def load(name):
    # prefer the biblestudytools-scraped authoritative files when present
    path = os.path.join(RAW, BST_NAME.get(name, name))
    if not os.path.exists(path):
        path = os.path.join(RAW, name)
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    if not isinstance(data, list) or len(data) != 66:
        sys.exit(f"{name}: expected 66 books, got {type(data)} len {len(data) if hasattr(data,'__len__') else '?'}")
    total = sum(len(b['chapters']) for b in data)
    for b in data:
        if 'abbrev' not in b or 'name' not in b or 'chapters' not in b:
            sys.exit(f"{name}: book missing fields: {b.keys()}")
        for ch in b['chapters']:
            if not isinstance(ch, list) or not all(isinstance(v, str) for v in ch):
                sys.exit(f"{name}: bad chapter in {b['name']}")
    return [{'abbrev': b['abbrev'], 'name': b['name'], 'chapters': b['chapters']} for b in data], total

bsb, n_bsb = load('en_bsb.json')
web, n_web = load('en_web.json')

# structural parity check (verse counts should match per book/chapter)
mismatch = 0
for i, (a, b) in enumerate(zip(bsb, web)):
    if len(a['chapters']) != len(b['chapters']):
        mismatch += 1
        print(f"chapter-count mismatch in {a['name']}: {len(a['chapters'])} vs {len(b['chapters'])}")
        continue
    for ci, (ca, cb) in enumerate(zip(a['chapters'], b['chapters'])):
        if len(ca) != len(cb):
            mismatch += 1
            if mismatch <= 10:
                print(f"verse-count mismatch {a['name']} {ci+1}: {len(ca)} vs {len(cb)}")
print(f"BSB verses: {n_bsb}, WEB verses: {n_web}, structural mismatches: {mismatch}")

payload = {'bsb': bsb, 'web': web}
with open(OUT, 'w', encoding='utf-8') as f:
    f.write('// Verse Memorizer bible data — BSB (Berean Standard Bible) & WEB (World English Bible), public domain.\n')
    f.write('// Generated from thiagobodruk/bible (BSB) and bible-api.com (WEB).\n')
    f.write('window.BIBLE_DATA = ')
    json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
    f.write(';\n')
print(f"wrote {OUT} ({os.path.getsize(OUT)/1e6:.1f} MB)")