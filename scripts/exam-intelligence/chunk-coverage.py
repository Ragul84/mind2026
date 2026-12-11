# Read-only (2026-12-08): how much of each NCERT chapter PDF's text is missing from textbook_chunks?
# Found live: NCERT Class 12 Physics ch.3 has no passage for "3.4 Ohm's Law" (chunk numbers 0005-0008 absent).
# Splits the PDF text into ~60-word windows and checks whether each window's word 8-grams appear in the stored
# passages of the same source. A window with no 8-gram found is "missing".
# Usage: python chunk-coverage.py <chunks json from fetch> <out json>
#   chunks json: {source_id: [content, ...]}
import json, os, re, sys
import fitz

ROOT = r'C:\edu4bharat\raw\ncert'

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

def words(t):
    return re.findall(r'[a-z0-9]+', t.lower().replace('\u2019', "'"))

def grams(w, n=8):
    return {' '.join(w[i:i + n]) for i in range(0, max(0, len(w) - n + 1))}

chunks = json.load(open(sys.argv[1], encoding='utf8'))
out = []
for sid, contents in chunks.items():
    p = pdf_path(sid)
    if not p:
        out.append({'source_id': sid, 'pdf': None})
        continue
    try:
        text = ' '.join(page.get_text() for page in fitz.open(p))
    except Exception as e:
        out.append({'source_id': sid, 'pdf': p, 'error': str(e)})
        continue
    have = set()
    for c in contents:
        have |= grams(words(c))
    w = words(text)
    windows = [w[i:i + 60] for i in range(0, len(w), 60)]
    missing = []
    for i, win in enumerate(windows):
        g = grams(win)
        if g and not (g & have):
            missing.append(i)
    out.append({'source_id': sid, 'pdf': p, 'windows': len(windows), 'missing': len(missing),
                'sample': ' '.join(windows[missing[0]])[:200] if missing else ''})
json.dump(out, open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False, indent=1)
ok = [r for r in out if r.get('windows')]
tw = sum(r['windows'] for r in ok); tm = sum(r['missing'] for r in ok)
print(f'sources {len(out)} with pdf {len(ok)}; windows {tw}; missing {tm} ({100 * tm / max(1, tw):.1f}%)')
for r in sorted(ok, key=lambda r: -r['missing'] / r['windows'])[:10]:
    print(f"  {r['missing']}/{r['windows']}  {r['source_id']}  | {r['sample'][:90]}")
