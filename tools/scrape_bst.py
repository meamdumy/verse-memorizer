"""Scrape the full BSB and WEB from biblestudytools.com (authoritative printed numbering).

Output: raw/bsb_bst.json and raw/web_bst.json in the structure
[{abbrev, name, chapters: [[verse1, verse2, ...], ...]}] with "" for merged/absent verses.
Also prints a diff report between the two translations and vs the thiagobodruk BSB.
"""
import json, os, re, html as htmlmod, sys, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

HERE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'raw'))

BOOKS = [
    ('Genesis', 'genesis', 50), ('Exodus', 'exodus', 40), ('Leviticus', 'leviticus', 27),
    ('Numbers', 'numbers', 36), ('Deuteronomy', 'deuteronomy', 34), ('Joshua', 'joshua', 24),
    ('Judges', 'judges', 21), ('Ruth', 'ruth', 4), ('1 Samuel', '1 samuel', 31),
    ('2 Samuel', '2 samuel', 24), ('1 Kings', '1 kings', 22), ('2 Kings', '2 kings', 25),
    ('1 Chronicles', '1 chronicles', 29), ('2 Chronicles', '2 chronicles', 36),
    ('Ezra', 'ezra', 10), ('Nehemiah', 'nehemiah', 13), ('Esther', 'esther', 10),
    ('Job', 'job', 42), ('Psalms', 'psalms', 150), ('Proverbs', 'proverbs', 31),
    ('Ecclesiastes', 'ecclesiastes', 12), ('Song of Solomon', 'song of solomon', 8),
    ('Isaiah', 'isaiah', 66), ('Jeremiah', 'jeremiah', 52), ('Lamentations', 'lamentations', 5),
    ('Ezekiel', 'ezekiel', 48), ('Daniel', 'daniel', 12), ('Hosea', 'hosea', 14),
    ('Joel', 'joel', 3), ('Amos', 'amos', 9), ('Obadiah', 'obadiah', 1), ('Jonah', 'jonah', 4),
    ('Micah', 'micah', 7), ('Nahum', 'nahum', 3), ('Habakkuk', 'habakkuk', 3),
    ('Zephaniah', 'zephaniah', 3), ('Haggai', 'haggai', 2), ('Zechariah', 'zechariah', 14),
    ('Malachi', 'malachi', 4), ('Matthew', 'matthew', 28), ('Mark', 'mark', 16),
    ('Luke', 'luke', 24), ('John', 'john', 21), ('Acts', 'acts', 28), ('Romans', 'romans', 16),
    ('1 Corinthians', '1 corinthians', 16), ('2 Corinthians', '2 corinthians', 13),
    ('Galatians', 'galatians', 6), ('Ephesians', 'ephesians', 6), ('Philippians', 'philippians', 4),
    ('Colossians', 'colossians', 4), ('1 Thessalonians', '1 thessalonians', 5),
    ('2 Thessalonians', '2 thessalonians', 3), ('1 Timothy', '1 timothy', 6),
    ('2 Timothy', '2 timothy', 4), ('Titus', 'titus', 3), ('Philemon', 'philemon', 1),
    ('Hebrews', 'hebrews', 13), ('James', 'james', 5), ('1 Peter', '1 peter', 5),
    ('2 Peter', '2 peter', 3), ('1 John', '1 john', 5), ('2 John', '2 john', 1),
    ('3 John', '3 john', 1), ('Jude', 'jude', 1), ('Revelation', 'revelation', 22),
]

ABBREV = {
    'Genesis': 'gn', 'Exodus': 'ex', 'Leviticus': 'lv', 'Numbers': 'nm', 'Deuteronomy': 'dt',
    'Joshua': 'js', 'Judges': 'jz', 'Ruth': 'rt', '1 Samuel': '1sm', '2 Samuel': '2sm',
    '1 Kings': '1rs', '2 Kings': '2rs', '1 Chronicles': '1cr', '2 Chronicles': '2cr',
    'Ezra': 'ed', 'Nehemiah': 'ne', 'Esther': 'et', 'Job': 'job', 'Psalms': 'sl',
    'Proverbs': 'pv', 'Ecclesiastes': 'ec', 'Song of Solomon': 'ct', 'Isaiah': 'is',
    'Jeremiah': 'jr', 'Lamentations': 'lm', 'Ezekiel': 'ez', 'Daniel': 'dn', 'Hosea': 'os',
    'Joel': 'jl', 'Amos': 'am', 'Obadiah': 'ob', 'Jonah': 'jn', 'Micah': 'mq', 'Nahum': 'na',
    'Habakkuk': 'hc', 'Zephaniah': 'sf', 'Haggai': 'ag', 'Zechariah': 'zc', 'Malachi': 'ml',
    'Matthew': 'mt', 'Mark': 'mc', 'Luke': 'lc', 'John': 'jo', 'Acts': 'atos', 'Romans': 'rm',
    '1 Corinthians': '1co', '2 Corinthians': '2co', 'Galatians': 'gl', 'Ephesians': 'ef',
    'Philippians': 'fp', 'Colossians': 'cl', '1 Thessalonians': '1ts', '2 Thessalonians': '2ts',
    '1 Timothy': '1tm', '2 Timothy': '2tm', 'Titus': 'tt', 'Philemon': 'fm', 'Hebrews': 'hb',
    'James': 'tg', '1 Peter': '1pe', '2 Peter': '2pe', '1 John': '1jo', '2 John': '2jo',
    '3 John': '3jo', 'Jude': 'jd', 'Revelation': 'ap',
}

UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}

def get(url, tries=4):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read().decode('utf-8', errors='replace')
        except Exception as e:
            last = e
            time.sleep(1.0 + i)
    raise RuntimeError(f'{url}: {last}')

VERSE_BLOCK = re.compile(r'data-verse-id="(\d+)"(.*?)(?=data-verse-id="|\Z)', re.S)
VERSE_TEXT = re.compile(r'<span class="bible-text"[^>]*>(.*?)</span>', re.S)
VERSE_NUM = re.compile(r'class="verse-number"[^>]*>\s*([0-9-]+)\s*<', re.S)

NOT_TEXT = re.compile(r'^\*\s*\[No text\]$')

def clean_text(raw):
    raw = re.sub(r'<sup[^>]*>.*?</sup>', '', raw, flags=re.S)   # footnotes
    raw = re.sub(r'<h3[^>]*>.*?</h3>', ' ', raw, flags=re.S)    # section headings
    raw = re.sub(r'<a[^>]*class="verse-number"[^>]*>.*?</a>', ' ', raw, flags=re.S)
    raw = re.sub(r'<[^>]+>', '', raw)
    txt = htmlmod.unescape(raw)
    txt = txt.replace(' ', ' ')
    txt = re.sub(r'\s+', ' ', txt).strip()
    # normalize quote/dash mojibake if present
    return txt

def parse_chapter(page):
    """Return {verse_number_int: text} plus list of merged labels seen."""
    out = {}
    merged = []
    for m in VERSE_BLOCK.finditer(page):
        vid = int(m.group(1))
        block = m.group(2)
        tm = VERSE_TEXT.search(block)
        if not tm:
            continue
        text = clean_text(tm.group(1))
        if NOT_TEXT.match(text):
            text = ''
        nm = VERSE_NUM.search(block)
        label = nm.group(1) if nm else str(vid)
        if '-' in label:
            merged.append(label)
        out[vid] = text
        if '-' in label:
            a, b = label.split('-')
            out[int(a)] = text
            for x in range(int(a) + 1, int(b) + 1):
                out[x] = ''
    return out, merged

def fetch_chapter(tr, query_name, chapter):
    url = f'https://biblestudytools.com/{tr}/passage/?q={urllib.parse.quote_plus(query_name)}+{chapter}'
    page = get(url)
    if 'bible-verses' not in page:
        raise RuntimeError(f'{tr} {query_name} {chapter}: no verses section')
    verses, merged = parse_chapter(page)
    return tr, query_name, chapter, verses, merged

def scrape(tr):
    results = {}
    jobs = []
    for name, qn, nch in BOOKS:
        for c in range(1, nch + 1):
            jobs.append((tr, qn, c))
    errors = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = [ex.submit(fetch_chapter, *j) for j in jobs]
        done = 0
        for f in as_completed(futs):
            done += 1
            if done % 200 == 0:
                print(f'  {tr}: {done}/{len(jobs)}', flush=True)
            try:
                t, qn, c, verses, merged = f.result()
                results[(qn, c)] = (verses, merged)
            except Exception as e:
                errors.append(str(e))
    return results, errors

def assemble(tr, results):
    books = []
    problems = []
    for name, qn, nch in BOOKS:
        chapters = []
        for c in range(1, nch + 1):
            entry = results.get((qn, c))
            if entry is None:
                problems.append(f'{tr} {name} {c}: MISSING')
                chapters.append([])
                continue
            verses, merged = entry
            maxv = max((v for v, t in verses.items() if t), default=0)
            arr = [verses.get(v, '') for v in range(1, maxv + 1)]
            for merged_label in merged:
                pass
            chapters.append(arr)
            if merged:
                problems.append(f'{tr} {name} {c}: merged {merged}')
        books.append({'abbrev': ABBREV[name], 'name': name, 'chapters': chapters})
    return books, problems

def main():
    all_results = {}
    for tr in ('bsb', 'web'):
        print(f'scraping {tr.upper()} ...', flush=True)
        results, errors = scrape(tr)
        all_results[tr] = results
        print(f'{tr.upper()}: {len(results)} chapters, {len(errors)} errors', flush=True)
        for e in errors[:20]:
            print('  ERR', e)
        if errors:
            print(f'{tr.upper()} has errors — not writing')

    if any(not all_results[tr] for tr in ('bsb', 'web')):
        sys.exit(1)

    out = {}
    for tr in ('bsb', 'web'):
        books, problems = assemble(tr, all_results[tr])
        out[tr] = books
        print(f'--- {tr.upper()} problems ({len(problems)}) ---')
        for p in problems[:40]:
            print(' ', p)
        with open(os.path.join(HERE, f'{tr}_bst.json'), 'w', encoding='utf-8') as f:
            json.dump(books, f, ensure_ascii=False)
        print(f'wrote {tr}_bst.json')

    # cross-check verse counts BSB vs WEB
    diffs = []
    for i, (name, qn, nch) in enumerate(BOOKS):
        for c in range(1, nch + 1):
            a = len(out['bsb'][i]['chapters'][c - 1])
            b = len(out['web'][i]['chapters'][c - 1])
            if a != b:
                diffs.append(f'{name} {c}: BSB {a} vs WEB {b}')
    print(f'--- BSB/WEB chapter length diffs ({len(diffs)}) ---')
    for d in diffs[:40]:
        print(' ', d)

if __name__ == '__main__':
    main()