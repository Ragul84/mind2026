# Read the printed chapter title from each NCERT chapter PDF (2026-12-08). Read-only: writes data/ncert-pdf-titles.json.
# The title is the largest-font text on the first pages (after skipping the "Chapter N" / "Unit N" label line).
import json, os, re, sys
import fitz  # PyMuPDF

ROOT = r'C:\edu4bharat\raw\ncert'
HERE = os.path.dirname(os.path.abspath(__file__))
# Optional: python ncert-title-from-pdf.py <input rows json> <output json> (default: existing chapter rows -> data/ncert-pdf-titles.json)
IN = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '.cache', 'ncert-chapters.json')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, 'data', 'ncert-pdf-titles.json')
rows = json.load(open(IN, encoding='utf8'))

def pdf_path(source_id):
    m = re.match(r'^ncert-class-(\d+)-([a-z-]+?)-(.+)-chapter-(\d+)-pdf$', source_id)
    if not m:
        return None
    cls, subject, book, ch = m.groups()
    base = os.path.join(ROOT, f'class-{cls}')
    # subject folder names can be multi-word: try every split of "subject-book"
    rest = f'{subject}-{book}'.split('-')
    for i in range(1, len(rest)):
        p = os.path.join(base, '-'.join(rest[:i]), '-'.join(rest[i:]), f'chapter-{ch}.pdf')
        if os.path.exists(p):
            return p
    return None

LABEL = re.compile(r'^(chapter|unit|lesson|part)\s*[-:]?\s*\w{0,6}$', re.I)
def title_of(path):
    doc = fitz.open(path)
    spans = []
    for pno in range(min(2, len(doc))):
        for b in doc[pno].get_text('dict')['blocks']:
            for l in b.get('lines', []):
                txt = ' '.join(s['text'] for s in l['spans']).strip()
                size = max((s['size'] for s in l['spans']), default=0)
                if txt:
                    spans.append((pno, size, txt))
    if not spans:
        return None
    # Largest font on page 1 (or 2), skipping number-only and "Chapter 3" labels; join consecutive lines of that size.
    cand = [s for s in spans if not re.fullmatch(r'[\dIVXivx.\s]+', s[2]) and not LABEL.match(s[2]) and len(s[2]) >= 3]
    if not cand:
        return None
    top = max(s[1] for s in cand)
    parts = [s[2] for s in cand if abs(s[1] - top) < 0.6 and s[0] == [c for c in cand if abs(c[1] - top) < 0.6][0][0]]
    t = re.sub(r'\s+', ' ', ' '.join(parts)).strip()
    return t[:120]

out = {}
missing = 0
for r in rows:
    p = pdf_path(r['source_id'])
    if not p:
        missing += 1
        continue
    try:
        out[r['source_id']] = title_of(p)
    except Exception as e:
        out[r['source_id']] = None
json.dump(out, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('read', len(out), 'no pdf', missing)
