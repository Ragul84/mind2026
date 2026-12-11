# Place each restored passage in its book's PDF and give it the unit of its neighbours (read-only, 2026-12-08).
# Every passage of a book is located in the PDF word stream by its word 8-grams (median position of the hits).
# A restored passage gets a unit only when the nearest unit-linked passage before it and the nearest after it are in
# the SAME unit (no guess across a unit boundary); end-of-book passages with only one neighbour are skipped.
# Usage: python place-restored-passages.py <work.json from link-restored-passages.cjs --fetch> <links.json>
import json, re, sys, statistics
import fitz

def norm(t):
    return re.findall(r'[a-z0-9]+', t.lower().replace('’', "'"))

work = json.load(open(sys.argv[1], encoding='utf8'))
links, stats = [], {'restored': 0, 'placed': 0, 'linked': 0, 'boundary': 0, 'edge': 0}
for sid, w in work.items():
    if not w['pdf']:
        continue
    try:
        toks = norm(' '.join(p.get_text() for p in fitz.open(w['pdf'])))
    except Exception:
        continue
    first = {}
    for i in range(len(toks) - 7):
        first.setdefault(' '.join(toks[i:i + 8]), i)
    placed = []
    for c in w['chunks']:
        t = norm(c['content'])
        hits = [first[g] for g in (' '.join(t[i:i + 8]) for i in range(0, max(0, len(t) - 7), 3)) if g in first]
        if len(hits) >= 3:
            placed.append((statistics.median(hits), c))
    placed.sort(key=lambda x: x[0])
    stats['restored'] += sum(1 for c in w['chunks'] if c['restored'])
    for k, (pos, c) in enumerate(placed):
        if not c['restored']:
            continue
        stats['placed'] += 1
        before = next((x[1]['chapter_id'] for x in reversed(placed[:k]) if x[1]['chapter_id'] and not x[1]['restored']), None)
        after = next((x[1]['chapter_id'] for x in placed[k + 1:] if x[1]['chapter_id'] and not x[1]['restored']), None)
        if not before or not after:
            stats['edge'] += 1
        elif before != after:
            stats['boundary'] += 1
        else:
            stats['linked'] += 1
            links.append({'chunk_id': c['id'], 'chapter_id': before})
json.dump(links, open(sys.argv[2], 'w', encoding='utf8'), indent=1)
print(json.dumps(stats))
