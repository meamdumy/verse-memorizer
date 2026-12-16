"""Re-fetch the chapters that came back empty (multi-word book names broke the URL),
using properly encoded queries, and patch bsb_bst.json / web_bst.json in place."""
import json, os, re, sys, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed

TOOLS = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, TOOLS)
from scrape_bst import BOOKS, parse_chapter  # reuse definitions

qn_to_name = {qn: name for name, qn, nch in BOOKS}

HERE = os.path.abspath(os.path.join(TOOLS, '..', 'raw'))
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}

def get(url, tries=5):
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

def fetch(tr, qn, c):
    url = f'https://biblestudytools.com/{tr}/passage/?q={urllib.parse.quote_plus(qn)}+{c}'
    page = get(url)
    if 'bible-verses' not in page:
        raise RuntimeError(f'{tr} {qn} {c}: no verses section')
    verses, merged = parse_chapter(page)
    if not verses:
        raise RuntimeError(f'{tr} {qn} {c}: parsed empty')
    return tr, qn, c, verses

import urllib.parse

multiword = [(name, qn, nch) for name, qn, nch in BOOKS if ' ' in qn]
print('multiword books:', [m[1] for m in multiword])

for tr in ('bsb', 'web'):
    path = os.path.join(HERE, f'{tr}_bst.json')
    data = json.load(open(path, encoding='utf-8'))
    by_name = {b['name']: b for b in data}
    jobs = []
    for name, qn, nch in multiword:
        for c in range(1, nch + 1):
            ch = by_name[name]['chapters'][c - 1]
            if not ch or all(not t for t in ch):
                jobs.append((tr, qn, c))
    print(f'{tr}: refetching {len(jobs)} empty chapters...', flush=True)
    errors = []
    fixed = 0
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(fetch, *j) for j in jobs]
        for f in as_completed(futs):
            try:
                t, qn, c, verses = f.result()
                maxv = max((v for v, txt in verses.items() if txt), default=0)
                by_name[qn_to_name[qn]]['chapters'][c - 1] = [verses.get(v, '') for v in range(1, maxv + 1)]
                fixed += 1
            except Exception as e:
                errors.append(str(e))
    print(f'{tr}: fixed {fixed}, errors {len(errors)}')
    for e in errors[:10]:
        print('  ERR', e)
    if not errors:
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False)
        print(f'{tr}: wrote {path}')