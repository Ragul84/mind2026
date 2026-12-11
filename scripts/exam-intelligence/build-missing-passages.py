# Read-only proposal (2026-12-08): rebuild NCERT chapter text that is missing from textbook_chunks.
# Found live: "What is Ohm's law?" got no card because NCERT Class 12 Physics ch.3 section 3.4 ("discovered by
# G S Ohm in 1828") was never stored; 5.6% of NCERT chapter text is missing the same way (chunk-coverage.py).
# Method: split the PDF text into 60-word windows; a window none of whose word 8-grams occurs in the stored passages
# is missing; consecutive missing windows are merged (with 20 words of context each side) into passages of at most
# ~300 words. Output only; writing is a separate, owner-approved step (write-missing-passages.cjs).
# Usage: python build-missing-passages.py <chunks json {source_id: [content]}> <out json>
import json, os, re, sys
import fitz

ROOT = r'C:\edu4bharat\raw\ncert'
BOILER = re.compile(r'\b(?:reprint\s+20\d\d[-\s]*\d\d|rationalised\s+20\d\d[-\s]*\d\d|not to be republished)\b', re.I)

def pdf_path(source_id):
    m = re.match(r'^ncert-class-(\d+)-([a-z-]+?)-(.+)-chapter-(\d+)-pdf$', source_id)
    if not m:
        return None
    cls, subject, book, ch = m.groups()
    rest = f'{subject}-{book}'.split('-')
    for i in range(1, len(rest)):
        p = os.path.join(ROOT, f'class-{cls}', '-'.join(rest[:i]), '-'.join(rest[i:]), f'chapter-{ch}.pdf')
        if os.path.exists(p):
            return p
    return None

def norm(t):
    return re.findall(r'[a-z0-9]+', t.lower().replace('\u2019', "'"))

def grams(w, n=8):
    return {' '.join(w[i:i + n]) for i in range(0, max(0, len(w) - n + 1))}

chunks = json.load(open(sys.argv[1], encoding='utf8'))
# Optional 3rd argument: {source_id: pdf path} (Samacheer books, from samacheer-pdf-map.cjs).
PDF_MAP = json.load(open(sys.argv[3], encoding='utf8')) if len(sys.argv) > 3 else {}
out = []
for sid, contents in chunks.items():
    p = PDF_MAP.get(sid) or pdf_path(sid)
    if not p:
        continue
    try:
        raw = ' '.join(page.get_text() for page in fitz.open(p))
    except Exception:
        continue
    raw = re.sub(r'([A-Za-z])-\s*\n\s*([a-z])', r'\1\2', raw)
    raw = BOILER.sub(' ', raw)
    toks = raw.split()  # original-cased tokens; the 60-word windows are over these
    have = set()
    # Samacheer: some books are stored twice (book.pdf and a "full-...-text" copy), so text counts as present if any
    # book of the same class already has it; never restore a copy of text another source holds.
    pool = [sid] if not PDF_MAP else [s for s in chunks if re.match(r'^samacheer-class-(\d+)-', s) and re.match(r'^samacheer-class-(\d+)-', s).group(1) == re.match(r'^samacheer-class-(\d+)-', sid).group(1)]
    for s in pool:
        for c in chunks[s]:
            have |= grams(norm(c))
    W = 60
    miss = []
    for i in range(0, len(toks), W):
        g = grams(norm(' '.join(toks[i:i + W])))
        if len(g) >= 5 and not (g & have):
            miss.append(i // W)
    runs = []
    for k in miss:
        if runs and k == runs[-1][1] + 1:
            runs[-1][1] = k
        else:
            runs.append([k, k])
    n = 0
    for a, b in runs:
        start, end = max(0, a * W - 20), min(len(toks), (b + 1) * W + 20)
        for s in range(start, end, 300):
            piece = ' '.join(toks[s:min(end, s + 300)]).strip()
            # Print footers ("11th Std Chemistry 100-124.indd 124 ... 23-12-2021 15:14:30") are not book text.
            piece = re.sub(r'\S*\.indd\s+\d+|\d{1,2}-\d{1,2}-\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?', ' ', piece)
            piece = re.sub(r'\s+', ' ', piece).strip()
            pw = piece.split()
            if len(pw) < 25:
                continue
            # Formula-heavy extraction ("x x x 3 2 2 + - +") reads as noise: need mostly real words.
            if sum(1 for w in pw if re.fullmatch(r'[A-Za-z][a-z]{2,}[.,;:]?', w)) / len(pw) < 0.55:
                continue
            n += 1
            out.append({'source_id': sid, 'seq': n, 'content': piece, 'pdf': p})
json.dump(out, open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False, indent=1)
srcs = {r['source_id'] for r in out}
print(f'proposed passages {len(out)} across {len(srcs)} chapters; words {sum(len(r["content"].split()) for r in out)}')
for r in out:
    if 'Ohm in 1828' in r['content'] or 'OHM' in r['content'][:40]:
        print('OHM SAMPLE:', r['source_id'], r['content'][:300]); break
