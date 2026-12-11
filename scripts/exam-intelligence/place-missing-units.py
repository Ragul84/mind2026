# Chapters missing from the unit map (2026-12-11; read-only). data/missing-units-2026-12-11.json gives, per book, the
# missing chapters with printed page ranges [start, end) from the book's own contents page (end null = to the last page;
# start {"pdf": n} = a PDF page index). Each passage of the book that has NO unit yet is placed in the PDF by its word
# 8-grams (median page) and linked when it falls inside one of these ranges. Mapped passages are never touched.
# Usage: python place-missing-units.py <work.json {source: [{id, content, linked}]}> <out.json>
import json, re, sys, statistics, collections, fitz
def norm(t): return re.findall(r'[a-z0-9]+', t.lower().replace('\u2019', "'"))
SPEC = json.load(open(__file__.replace('place-missing-units.py', 'data/missing-units-2026-12-11.json'), encoding='utf8'))
PDF = json.load(open(sys.argv[3], encoding='utf8'))
W = json.load(open(sys.argv[1], encoding='utf8'))
out, rep = [], {}
for s, units in SPEC.items():
    d = fitz.open(PDF[s]); texts = [p.get_text() for p in d]
    offs = collections.Counter()
    for i, t in enumerate(texts):
        m = re.match(r'\s*(\d{1,3})\s', t)
        if m and 0 <= i - int(m.group(1)) < 40: offs[i - int(m.group(1))] += 1
    off = offs.most_common(1)[0][0] if offs else 0
    # A chapter running to the end of the book stops at the end matter (glossary, model paper, credits).
    END = re.compile(r'(?i)(?:glossary|terminology|model question paper|list of authors|art and design team|reviewers|textbook preparation)')
    def stop(a):
        return next((i for i in range(a + 1, len(d)) if END.search(texts[i][:400])), len(d))
    rng = []
    for k, (_, _, a, b) in enumerate(units):
        a = a['pdf'] if isinstance(a, dict) else a + off
        rng.append((k, a, stop(a) if b is None else (b['pdf'] if isinstance(b, dict) else b + off)))
    toks, pos = [], []
    for i, t in enumerate(texts):
        w = norm(t); toks += w; pos += [i] * len(w)
    first = {}
    for k in range(len(toks) - 7): first.setdefault(' '.join(toks[k:k + 8]), pos[k])
    st = collections.Counter()
    for c in W.get(s, []):
        if c['linked']: continue
        if re.search(r'(?i)(?:ar\s?t and design team|list of authors|reviewers?|typist|co-?ordinat\w+|textbook preparation|untouchability is|printing & publishing|model question paper|terminology)', c['content'][:600]) or re.search(r'(?i)glossary', c['content'][:120]): st['end_matter'] += 1; continue
        t = norm(c['content'])
        hits = [first[g] for g in (' '.join(t[k:k + 8]) for k in range(0, max(0, len(t) - 7), 3)) if g in first]
        if len(hits) < 3: st['unplaced'] += 1; continue
        pg = statistics.median(hits)
        u = next((k for k, a, b in rng if a <= pg < b), None)
        if u is None: st['outside'] += 1; continue
        st['linked'] += 1; out.append({'source_id': s, 'chunk_id': c['id'], 'unit': u})
    rep[s[10:50]] = {'offset': off, **st}
json.dump(out, open(sys.argv[2], 'w'), indent=0)
print(json.dumps(rep, indent=0))
