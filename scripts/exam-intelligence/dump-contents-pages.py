# Print the contents page(s) of given Samacheer PDFs (2026-12-08), for building exact unit lists by hand.
# Usage: python dump-contents-pages.py class-12/commerce/english [more...]
import fitz, sys, re
for rel in sys.argv[1:]:
    p = rf'C:\edu4bharat\raw\samacheer\{rel}\book.pdf'
    d = fitz.open(p)
    hits = 0
    for i in range(min(25, len(d))):
        t = d[i].get_text()
        if re.search(r'(?i)\bcontents?\b', t) and len(re.findall(r'\b\d{1,3}\b', t)) >= 8:
            print(f'===== {rel} page {i}')
            print(re.sub(r'[ \t]+', ' ', t)[:2600])
            hits += 1
            if hits >= 3:
                break
    if not hits:
        print(f'===== {rel}: no contents page found in first 25 pages')
