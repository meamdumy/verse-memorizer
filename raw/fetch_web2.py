"""Fetch clean WEB (World English Bible) text from wolberius-dev/bible-json (66 standard books),
assemble into the same structure as en_bsb.json, and verify verse counts against BSB.
Writes en_web_clean.json (promoted to en_web.json after review)."""
import json, time, os, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BSB = json.load(open(os.path.join(HERE, 'en_bsb.json'), encoding='utf-8'))

# book name -> wolberius file code (WEB Unlimited naming; standard books only)
CODE = {
    'Genesis': 'GEN', 'Exodus': 'EXO', 'Leviticus': 'LEV', 'Numbers': 'NUM',
    'Deuteronomy': 'DEU', 'Joshua': 'JOS', 'Judges': 'JDG', 'Ruth': 'RUT',
    '1 Samuel': '1SA', '2 Samuel': '2SA', '1 Kings': '1KI', '2 Kings': '2KI',
    '1 Chronicles': '1CH', '2 Chronicles': '2CH', 'Ezra': 'EZR', 'Nehemiah': 'NEH',
    'Esther': 'EST', 'Job': 'JOB', 'Psalm': 'PSA', 'Proverbs': 'PRO',
    'Ecclesiastes': 'ECC', 'Song of Solomon': 'SNG', 'Isaiah': 'ISA', 'Jeremiah': 'JER',
    'Lamentations': 'LAM', 'Ezekiel': 'EZK', 'Daniel': 'DAN', 'Hosea': 'HOS',
    'Joel': 'JOL', 'Amos': 'AMO', 'Obadiah': 'OBA', 'Jonah': 'JON', 'Micah': 'MIC',
    'Nahum': 'NAM', 'Habakkuk': 'HAB', 'Zephaniah': 'ZEP', 'Haggai': 'HAG',
    'Zechariah': 'ZEC', 'Malachi': 'MAL', 'Matthew': 'MAT', 'Mark': 'MRK',
    'Luke': 'LUK', 'John': 'JHN', 'Acts': 'ACT', 'Romans': 'ROM',
    '1 Corinthians': '1CO', '2 Corinthians': '2CO', 'Galatians': 'GAL',
    'Ephesians': 'EPH', 'Philippians': 'PHP', 'Colossians': 'COL',
    '1 Thessalonians': '1TH', '2 Thessalonians': '2TH', '1 Timothy': '1TI',
    '2 Timothy': '2TI', 'Titus': 'TIT', 'Philemon': 'PHM', 'Hebrews': 'HEB',
    'James': 'JAS', '1 Peter': '1PE', '2 Peter': '2PE', '1 John': '1JO',
    '2 John': '2JO', '3 John': '3JO', 'Jude': 'JUD', 'Revelation': 'REV',
}

BASE = 'https://raw.githubusercontent.com/wolberius-dev/bible-json/master/engwebu_%s.json'

def fetch(code, tries=4):
    url = BASE % code
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'verse-memorizer-build/1.0'})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode('utf-8'))
        except Exception as e:
            last = e
            time.sleep(1.5 * (i + 1))
    raise RuntimeError(f'{code}: {last}')

out = []
problems = []
total = 0
for b in BSB:
    ab, name, chapters = b['abbrev'], b['name'], b['chapters']
    code = CODE[name]
    data = fetch(code)
    # group by chapter, order by verse
    byc = {}
    for row in data:
        c = int(row['_c']); v = int(row['_v'])
        byc.setdefault(c, {})[v] = row['__text']
    nch = len(chapters)
    if sorted(byc.keys()) != list(range(1, nch + 1)):
        problems.append(f'{name}: chapter set mismatch (got {len(byc)}, want {nch})')
        continue
    assembled = []
    ok_book = True
    for c in range(1, nch + 1):
        want = len(chapters[c - 1])
        got = byc[c]
        if sorted(got.keys()) != list(range(1, want + 1)):
            problems.append(f'{name} {c}: verse set mismatch (got {len(got)}, want {want})')
            ok_book = False
            break
        assembled.append([got[v] for v in range(1, want + 1)])
    if ok_book:
        out.append({'abbrev': ab, 'name': name, 'chapters': assembled})
        total += sum(len(ch) for ch in assembled)

print(f'books assembled: {len(out)}/66, verses: {total}, problems: {len(problems)}')
for p in problems[:20]:
    print(' ', p)

if len(out) == 66 and not problems:
    with open(os.path.join(HERE, 'en_web_clean.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False)
    print('WROTE en_web_clean.json')
else:
    print('NOT WRITTEN — fix problems first')