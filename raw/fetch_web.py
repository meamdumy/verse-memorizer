"""Download the full World English Bible (WEB) from bible-api.com, chapter by chapter,
and save it in the same JSON structure as en_bsb.json: [{abbrev, name, chapters: [[v1, v2, ...]]}]"""
import json, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

BSB = json.load(open('en_bsb.json', encoding='utf-8'))
BOOKS = [(b['abbrev'], b['name'], len(b['chapters'])) for b in BSB]

# bible-api book display names (canonical English names)
API_NAMES = {
    'gn': 'Genesis', 'ex': 'Exodus', 'lv': 'Leviticus', 'nu': 'Numbers', 'de': 'Deuteronomy',
    'jos': 'Joshua', 'jdg': 'Judges', 'ru': 'Ruth', '1sa': '1 Samuel', '2sa': '2 Samuel',
    '1ki': '1 Kings', '2ki': '2 Kings', '1ch': '1 Chronicles', '2ch': '2 Chronicles',
    'ezr': 'Ezra', 'ne': 'Nehemiah', 'es': 'Esther', 'job': 'Job', 'ps': 'Psalms',
    'pr': 'Proverbs', 'ec': 'Ecclesiastes', 'ss': 'Song of Solomon', 'isa': 'Isaiah',
    'je': 'Jeremiah', 'la': 'Lamentations', 'ez': 'Ezekiel', 'da': 'Daniel', 'ho': 'Hosea',
    'jl': 'Joel', 'am': 'Amos', 'ob': 'Obadiah', 'jon': 'Jonah', 'mi': 'Micah', 'na': 'Nahum',
    'hab': 'Habakkuk', 'zp': 'Zephaniah', 'hg': 'Haggai', 'ze': 'Zechariah', 'ml': 'Malachi',
    'mt': 'Matthew', 'mk': 'Mark', 'lu': 'Luke', 'jo': 'John', 'ac': 'Acts', 'ro': 'Romans',
    '1co': '1 Corinthians', '2co': '2 Corinthians', 'ga': 'Galatians', 'ep': 'Ephesians',
    'ph': 'Philippians', 'co': 'Colossians', '1th': '1 Thessalonians', '2th': '2 Thessalonians',
    '1ti': '1 Timothy', '2ti': '2 Timothy', 'ti': 'Titus', 'phm': 'Philemon', 'he': 'Hebrews',
    'ja': 'James', '1pe': '1 Peter', '2pe': '2 Peter', '1jo': '1 John', '2jo': '2 John',
    '3jo': '3 John', 'ju': 'Jude', 're': 'Revelation',
}

def fetch(abbrev, name, chapter, tries=4):
    url = f"https://bible-api.com/{urllib.parse.quote(API_NAMES[abbrev])}%20{chapter}?translation=web"
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'verse-memorizer-build/1.0'})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.loads(r.read().decode('utf-8'))
            verses = data['verses']
            if len(verses) != len(BSB[0]['chapters']) and False:
                pass
            return abbrev, chapter, [v['text'].replace('\n', ' ').strip() for v in verses]
        except Exception as e:
            last = e
            time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"{name} {chapter}: {last}")

import urllib.parse

results = {}
jobs = []
for a, n, nch in BOOKS:
    for c in range(1, nch + 1):
        jobs.append((a, n, c))

failures = []
with ThreadPoolExecutor(max_workers=12) as ex:
    futs = [ex.submit(fetch, *j) for j in jobs]
    for f in as_completed(futs):
        try:
            a, ch, verses = f.result()
            results[(a, ch)] = verses
        except Exception as e:
            failures.append(str(e))

# verify against BSB structure
mismatch = []
for a, n, nch in BOOKS:
    for c in range(1, nch + 1):
        got = results.get((a, c))
        want = BSB[[b['abbrev'] for b in BSB].index(a)]['chapters'][c - 1]
        if got is None:
            mismatch.append(f"{n} {c}: MISSING")
        elif len(got) != len(want):
            mismatch.append(f"{n} {c}: {len(got)} vs {len(want)}")

print('fetched:', len(results), 'failures:', len(failures), 'mismatches:', len(mismatch))
for m in mismatch[:20]:
    print(' ', m)
for f_ in failures[:20]:
    print(' FAIL', f_)

if not failures and not mismatch:
    out = [{'abbrev': a, 'name': n,
            'chapters': [results[(a, c)] for c in range(1, nch + 1)]}
           for a, n, nch in BOOKS]
    with open('en_web.json', 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False)
    print('WROTE en_web.json')
else:
    # save what we got for a retry pass
    with open('en_web_partial.json', 'w', encoding='utf-8') as fh:
        json.dump({f"{a}:{c}": v for (a, c), v in results.items()}, fh, ensure_ascii=False)
    print('PARTIAL - rerun needed')