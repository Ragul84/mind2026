# English reader contents (2026-12-08): "1 / Prose / His First Flight / 02 / Poem* / Life / 17 ..." -> JSON
# {rel: [{unit, kind, title, page}]}. Read-only. Usage: python parse-reader-contents.py class-10/english/english.pdf-dir ...
import fitz, sys, re, json

KIND = re.compile(r'^(Prose|Poem|Poetry|Supplementary|Supplementary Reader|Play|Drama|Story)\s*\*?$', re.I)

def clean(s):
    s = ''.join(ch if ord(ch) >= 32 and ord(ch) != 127 else ' ' for ch in s)
    return re.sub(r'\s+', ' ', s).strip()

res = {}
for rel in sys.argv[1:]:
    path = rf'C:\edu4bharat\raw\samacheer\{rel}'
    d = fitz.open(path)
    L = []
    for i in range(min(20, len(d))):
        t = d[i].get_text()
        if re.search(r'(?i)\bcontents\b', t) or L:
            L += [clean(x) for x in t.split('\n') if clean(x)]
        if len(L) > 600:
            break
    items, unit, k = [], 0, 0
    while k < len(L):
        s = L[k]
        if re.fullmatch(r'\d{1,2}', s) and k + 1 < len(L) and KIND.match(L[k + 1]) and int(s) == unit + 1:
            unit = int(s); k += 1; continue
        m = KIND.match(s)
        if m and unit:
            title, j = [], k + 1
            while j < len(L) and not re.fullmatch(r'\d{1,3}', L[j]) and not KIND.match(L[j]) and len(title) < 4:
                title.append(L[j]); j += 1
            if title and j < len(L) and re.fullmatch(r'\d{1,3}', L[j]):
                items.append({'unit': unit, 'kind': m.group(1).title().replace('Poetry', 'Poem').replace('Supplementary Reader', 'Supplementary'),
                              'title': ' '.join(title).strip(' *'), 'page': int(L[j])})
                k = j + 1; continue
        k += 1
    res[rel] = items
print(json.dumps(res, ensure_ascii=False, indent=1))
