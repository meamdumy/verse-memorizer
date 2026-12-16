"""Assemble clean WEB (World English Bible) from raw/webu/*.json (wolberius-dev/bible-json).

- Skips rows lacking __text (the WEB merges/omits a handful of verses; gaps are kept as ""
  placeholders so verse numbering still matches the printed WEB).
- Validates structure against raw/en_bsb.json: every chapter/verse count must match BSB
  except the 5 known WEB merger chapters + Romans 16 (WEB ends at v24, no doxology).
Writes raw/en_web.json in the same structure as en_bsb.json.
"""
import json, os, sys

HERE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'raw'))
BSB = json.load(open(os.path.join(HERE, 'en_bsb.json'), encoding='utf-8'))

CODE = [
    ('Genesis', 'GEN'), ('Exodus', 'EXO'), ('Leviticus', 'LEV'), ('Numbers', 'NUM'),
    ('Deuteronomy', 'DEU'), ('Joshua', 'JOS'), ('Judges', 'JDG'), ('Ruth', 'RUT'),
    ('1 Samuel', '1SA'), ('2 Samuel', '2SA'), ('1 Kings', '1KI'), ('2 Kings', '2KI'),
    ('1 Chronicles', '1CH'), ('2 Chronicles', '2CH'), ('Ezra', 'EZR'), ('Nehemiah', 'NEH'),
    ('Esther', 'EST'), ('Job', 'JOB'), ('Psalm', 'PSA'), ('Proverbs', 'PRO'),
    ('Ecclesiastes', 'ECC'), ('Song of Solomon', 'SNG'), ('Isaiah', 'ISA'), ('Jeremiah', 'JER'),
    ('Lamentations', 'LAM'), ('Ezekiel', 'EZK'), ('Daniel', 'DAN'), ('Hosea', 'HOS'),
    ('Joel', 'JOL'), ('Amos', 'AMO'), ('Obadiah', 'OBA'), ('Jonah', 'JON'), ('Micah', 'MIC'),
    ('Nahum', 'NAM'), ('Habakkuk', 'HAB'), ('Zephaniah', 'ZEP'), ('Haggai', 'HAG'),
    ('Zechariah', 'ZEC'), ('Malachi', 'MAL'), ('Matthew', 'MAT'), ('Mark', 'MRK'),
    ('Luke', 'LUK'), ('John', 'JHN'), ('Acts', 'ACT'), ('Romans', 'ROM'),
    ('1 Corinthians', '1CO'), ('2 Corinthians', '2CO'), ('Galatians', 'GAL'),
    ('Ephesians', 'EPH'), ('Philippians', 'PHP'), ('Colossians', 'COL'),
    ('1 Thessalonians', '1TH'), ('2 Thessalonians', '2TH'), ('1 Timothy', '1TI'),
    ('2 Timothy', '2TI'), ('Titus', 'TIT'), ('Philemon', 'PHM'), ('Hebrews', 'HEB'),
    ('James', 'JAS'), ('1 Peter', '1PE'), ('2 Peter', '2PE'), ('1 John', '1JO'),
    ('2 John', '2JO'), ('3 John', '3JO'), ('Jude', 'JUD'), ('Revelation', 'REV'),
]

# chapters where the printed WEB merges verses (expected verse-count diffs vs BSB)
KNOWN_GAPS = {('Luke', 17), ('Acts', 8), ('Acts', 15), ('Acts', 24), ('Romans', 16)}

problems = []
out = []
total = 0
for bi, (name, code) in enumerate(CODE):
    bsb_book = BSB[bi]
    assert bsb_book['name'] == name, f"BSB order mismatch: {bsb_book['name']} != {name}"
    path = os.path.join(HERE, 'webu', code + '.json')
    rows = json.load(open(path, encoding='utf-8'))
    byc = {}
    for row in rows:
        c = int(row['_c']); v = int(row['_v'])
        if '__text' in row and row['__text'].strip():
            byc.setdefault(c, {})[v] = row['__text'].replace('\xa0', ' ').strip()
    nch = len(bsb_book['chapters'])
    chapters = sorted(byc.keys())
    if chapters != list(range(1, nch + 1)):
        problems.append(f'{name}: chapter set {chapters[:5]}... vs BSB {nch}')
        continue
    assembled = []
    for c in range(1, nch + 1):
        want = len(bsb_book['chapters'][c - 1])
        got = byc[c]
        maxv = max(got.keys())
        arr = [got.get(v, '') for v in range(1, want + 1)]
        empty = [v + 1 for v, t in enumerate(arr) if t == '']
        beyond = [v for v in got if v > want]
        if empty or beyond:
            tag = f'{name} {c}'
            if (name, c) in KNOWN_GAPS:
                problems.append(f'OK-gap {tag}: empty verses {empty}, beyond-BSB {beyond}')
            else:
                problems.append(f'UNEXPECTED {tag}: empty {empty}, beyond {beyond}')
        assembled.append(arr)
        total += sum(1 for t in arr if t)
    out.append({'abbrev': bsb_book['abbrev'], 'name': name, 'chapters': assembled})

ok_gaps = [p for p in problems if p.startswith('OK-gap')]
bad = [p for p in problems if not p.startswith('OK-gap')]
print(f'books: {len(out)}/66  verses(with text): {total}  known-gap chapters: {len(ok_gaps)}  unexpected: {len(bad)}')
for p in bad[:30]:
    print(' ', p)
for p in ok_gaps:
    print(' ', p)

if len(out) == 66 and not bad:
    with open(os.path.join(HERE, 'en_web.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False)
    print('WROTE en_web.json')
else:
    print('NOT WRITTEN')
    sys.exit(1)