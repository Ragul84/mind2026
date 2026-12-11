# Clean + verify titles for NCERT chapter PDFs that have no chapter record (2026-12-08). Read-only.
# In: data/ncert-missing-titles.json (largest-font text). Out: data/ncert-missing-titles-final.json
# {source_id: {title, method, verified}}. A title is used only if its words are printed on the chapter's first 3 pages.
import json, os, re, fitz
fitz.TOOLS.mupdf_display_errors(False)
HERE = os.path.dirname(os.path.abspath(__file__))
raw = json.load(open(os.path.join(HERE, 'data', 'ncert-missing-titles.json'), encoding='utf8'))
ROOT = r'C:\edu4bharat\raw\ncert'

# Titles where the PDF's largest text is only "Chapter N": checked against the PDF text below, never used unverified.
HAND = {
 'ncert-class-9-mathematics-mathematics-en-chapter-%02d-pdf' % i: t for i, t in enumerate(['Number Systems', 'Polynomials', 'Coordinate Geometry',
   'Linear Equations in Two Variables', "Introduction to Euclid's Geometry", 'Lines and Angles', 'Triangles', 'Quadrilaterals', 'Circles',
   "Heron's Formula", 'Surface Areas and Volumes', 'Statistics'], 1)}
HAND.update({'ncert-class-9-science-science-en-chapter-%02d-pdf' % i: t for i, t in enumerate(['Matter in Our Surroundings', 'Is Matter Around Us Pure?',
   'Atoms and Molecules', 'Structure of the Atom', 'The Fundamental Unit of Life', 'Tissues', 'Motion', 'Force and Laws of Motion', 'Gravitation',
   'Work and Energy', 'Sound', 'Improvement in Food Resources'], 1)})

E = 'ncert-class-12-economics-introductory-'
HAND.update({E + 'macroeconomics-en-chapter-04-pdf': 'Determination of Income and Employment', E + 'macroeconomics-en-chapter-05-pdf': 'Government Budget and the Economy',
  E + 'macroeconomics-en-chapter-06-pdf': 'Open Economy Macroeconomics', E + 'microeconomics-en-chapter-02-pdf': 'Theory of Consumer Behaviour',
  E + 'microeconomics-en-chapter-03-pdf': 'Production and Costs', E + 'microeconomics-en-chapter-04-pdf': 'The Theory of the Firm under Perfect Competition',
  E + 'microeconomics-en-chapter-05-pdf': 'Market Equilibrium'})
W = 'ncert-class-9-social-science-india-and-the-contemporary-world-i-en-chapter-0%d-pdf'
HAND.update({W % 1: 'The French Revolution', W % 2: 'Socialism in Europe and the Russian Revolution', W % 3: 'Nazism and the Rise of Hitler',
  W % 4: 'Forest Society and Colonialism', W % 5: 'Pastoralists in the Modern World'})

def junk(t):
    w = t.lower().split()
    return any(w.count(x) >= 3 for x in set(w)) or re.search(r'(?i)\b(and|of|the|in)$', t) or t.lower() in ('introduction',)

def pdf_path(sid):
    m = re.match(r'^ncert-class-(\d+)-([a-z-]+?)-(.+)-chapter-(\d+)-pdf$', sid)
    cls, subject, book, ch = m.groups()
    rest = f'{subject}-{book}'.split('-')
    for i in range(1, len(rest)):
        p = os.path.join(ROOT, f'class-{cls}', '-'.join(rest[:i]), '-'.join(rest[i:]), f'chapter-{ch}.pdf')
        if os.path.exists(p): return p

def clean(t):
    if not t: return None
    t = re.sub(r'\b([A-Z]) (?=[A-Z]{2,})', r'\1', t)            # drop caps: "I MPORTANCE" -> "IMPORTANCE"
    t = re.sub(r'^(THEME \w+|SECTION \w+)\s+', '', t)             # "THEME TWO Thinkers..." -> "Thinkers..."
    words = t.split()
    for n in range(1, len(words) // 2 + 1):                       # shadow text: a phrase repeated back to back
        if words[:n] * (len(words) // n) == words[:n * (len(words) // n)] and len(words) // n >= 2:
            t = ' '.join(words[:n]); break
    t = re.sub(r'\s+', ' ', t).strip(' :?')
    if t.isupper(): t = t.title().replace("'S", "'s").replace('’S', '’s').replace(' And ', ' and ').replace(' Of ', ' of ').replace(' The ', ' the ').replace(' In ', ' in ').replace(' A ', ' a ')
    return t

def norm(s): return re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()

out = {}
for sid, t in raw.items():
    method = 'hand' if sid in HAND else 'pdf_largest_font'
    title = HAND.get(sid) or clean(t)
    bad = (not title or junk(title) or len(title) < 3 or re.fullmatch(r'(?i)(chapter|unit)\s*\d*', title) or re.search(r'(?i)^(unit|section|events and processes|health|science|materials only)$', title))
    d = fitz.open(pdf_path(sid)); text = norm(' '.join(d[i].get_text() for i in range(min(3, len(d)))))
    text_ns = text.replace(' ', '')
    verified = bool(title) and not bad and (norm(title) in text or norm(title).replace(' ', '') in text_ns)
    out[sid] = {'title': title if verified else None, 'candidate': title, 'method': method, 'verified': verified}
json.dump(out, open(os.path.join(HERE, 'data', 'ncert-missing-titles-final.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
ok = [k for k, v in out.items() if v['verified']]
print('verified', len(ok), 'of', len(out))
for k, v in out.items():
    if not v['verified']: print('NOT VERIFIED', k.replace('ncert-class-', ''), '|', v['candidate'])
