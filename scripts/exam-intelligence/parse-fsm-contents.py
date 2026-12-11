# Theory unit titles from the Food Service Management contents pages (2026-12-08). Prints JSON {source_id: [titles]}.
# Layout: "1  Food Service Operation" followed by "1.1 Introduction ....1"; stops at "PRACTICAL".
import fitz, re, json, sys
out = {}
for cls in ('11', '12'):
    p = rf'C:\edu4bharat\raw\samacheer\class-{cls}\food-service-management\english\book.pdf'
    d = fitz.open(p)
    lines = []
    for i in range(min(16, len(d))):
        lines += d[i].get_text().split('\n')
    start = next((k for k, l in enumerate(lines) if l.strip() == 'THEORY'), None)
    if start is None:
        continue
    titles = {}
    for l in lines[start + 1:]:
        s = l.replace('\xad', '').replace('\u00ad', '').strip()
        if s.upper().startswith('PRACTICAL'):
            break
        m = re.match(r'^(\d{1,2})\s{1,}([A-Z][^.\d]{2,80})$', s)
        if m and int(m.group(1)) == len(titles) + 1:
            titles[int(m.group(1))] = re.sub(r'\s+', ' ', m.group(2)).strip()
    out[f'samacheer-class-{cls}-food-service-management-english-book-pdf'] = [titles[k] for k in sorted(titles)]
print(json.dumps(out, ensure_ascii=False))
