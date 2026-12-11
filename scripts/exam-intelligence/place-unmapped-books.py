# Units for the 8 Samacheer books with no unit map (2026-12-11; read-only).
# Lessons + printed start pages come from each book's own contents page (data/unmapped-book-lessons.json + PAGES).
# Printed->PDF page offset = most common (pdf index - leading page number) over the book's pages.
# Each passage is placed in the PDF by its word 8-grams (median page of the hits) and takes the last lesson starting on
# or before that page. Passages before the first lesson (front matter, the Tamil half of term books) or after the end
# marker (listening texts, glossary) get no unit.
# Usage: python place-unmapped-books.py <work.json: {source: [{id, content}]}> <out.json>
import json, re, sys, statistics, collections, fitz
PAGES = {
 'samacheer-class-6-english-english-term-1-pdf': [85,99,101,105,120,122,128,142,145],
 'samacheer-class-6-english-english-term-2-pdf': [81,98,101,112,128,132],
 'samacheer-class-6-english-english-term-3-pdf': [71,81,84,91,106,109,116],
 'samacheer-class-7-english-english-term-1-pdf': [85,100,102,109,126,129,138,154,159],
 'samacheer-class-7-english-english-term-2-pdf': [82,101,106,113,126,130],
 'samacheer-class-7-english-english-term-3-pdf': [79,93,97,105,121,125,136],
 'samacheer-class-8-english-english-book-pdf': [1,22,26,35,53,58,63,79,83,92,108,112,120,139,143,151,171,175,180,199,204,215],
 'samacheer-class-8-science-english-book-pdf': [1,12,22,35,46,60,72,83,94,104,114,124,139,155,166,180,192,205,218,232,244,260,276],
}
SCI_END_PRINTED = 282
def norm(t): return re.findall(r'[a-z0-9]+', t.lower().replace('\u2019', "'"))
L = json.load(open(__file__.replace('place-unmapped-books.py', 'data/unmapped-book-lessons.json'), encoding='utf8'))
W = json.load(open(sys.argv[1], encoding='utf8'))
out, report = [], {}
for s, book in L.items():
    d = fitz.open(r'C:/edu4bharat/raw/samacheer/' + book['pdf'])
    texts = [p.get_text() for p in d]
    offs = collections.Counter()
    for i, t in enumerate(texts):
        m = re.match(r'\s*(\d{1,3})\s', t)
        if m and 0 <= i - int(m.group(1)) < 120: offs[i - int(m.group(1))] += 1
    off = offs.most_common(1)[0][0]
    starts = [p + off for p in PAGES[s]]
    # A unit's warm-up page sits just before its printed prose start and names the unit's opening lesson.
    for k, (u, kind, title) in enumerate(book['lessons']):
        key = ' '.join(norm(title)[:3])
        if k and kind in ('Prose', 'Play') and starts[k] - 1 > starts[k - 1] and key in ' '.join(norm(texts[starts[k] - 1])):
            starts[k] -= 1
    end = len(d)
    if 'science' in s: end = SCI_END_PRINTED + off
    else:
        for i in range(starts[-1], len(d)):
            if any(e.lower() in texts[i].lower() for e in book['end']): end = i; break
    first, pos = {}, []
    for i, t in enumerate(texts):
        for w in norm(t): pos.append(i); first.setdefault(None, None)
    toks = [w for t in texts for w in norm(t)]
    for k in range(len(toks) - 7): first.setdefault(' '.join(toks[k:k + 8]), pos[k])
    st = collections.Counter()
    for c in W.get(s, []):
        t = norm(c['content'])
        hits = [first[g] for g in (' '.join(t[k:k + 8]) for k in range(0, max(0, len(t) - 7), 3)) if g in first]
        if len(hits) < 3: st['unplaced'] += 1; continue
        pg = statistics.median(hits)
        if pg < starts[0]: st['before_first_lesson'] += 1; continue
        if pg >= end: st['end_matter'] += 1; continue
        li = max(k for k, p in enumerate(starts) if p <= pg)
        st['linked'] += 1
        out.append({'source_id': s, 'chunk_id': c['id'], 'lesson': li})
    report[s] = {'offset': off, 'english_pdf_pages': [starts[0], end], **st}
json.dump(out, open(sys.argv[2], 'w'), indent=0)
print(json.dumps(report, indent=1))
