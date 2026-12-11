# Parse "number line, title line(s), then N.01 sub-sections" contents layouts (Samacheer Commerce, many vocational
# books) into chapter lists (2026-12-08). Prints JSON {rel: [titles in order 1..N]}. Read-only.
# Usage: python parse-numbered-contents.py class-12/commerce/english [more...]
import fitz, sys, re, json

def clean(s):
    s = ''.join(ch if ord(ch) >= 32 and ord(ch) != 127 else ' ' for ch in s)
    return re.sub(r'\s+', ' ', s).strip()

def lines_of(rel):
    d = fitz.open(rf'C:\edu4bharat\raw\samacheer\{rel}\book.pdf')
    out, started = [], False
    for i in range(min(30, len(d))):
        t = d[i].get_text()
        if not started and re.search(r'(?i)\bcontents?\b', t) and re.search(r'^\s*1\s*$', t, re.M):
            started = True
        if started:
            out += [clean(l) for l in t.split('\n')]
            if len(out) > 1500:
                break
    return out

res = {}
for rel in sys.argv[1:]:
    L = [l for l in lines_of(rel) if l and not re.fullmatch(r'[IVXLC]{1,6}', l)]
    titles, exp, k = [], 1, 0
    while k < len(L):
        if L[k] == str(exp):
            parts, j = [], k + 1
            while j < len(L) and not re.match(r'^\d{1,2}\.\d', L[j]) and not re.fullmatch(r'\d{1,3}(\s*-\s*\d{1,3})?', L[j]) and len(parts) < 8:
                if re.match(r'^(Unit|UNIT)\b', L[j]):
                    break
                parts.append(L[j]); j += 1
            if parts and j < len(L) and re.match(r'^\d{1,2}\.\d', L[j]) and L[j].startswith(f'{exp}.'):
                titles.append(' '.join(parts)); exp += 1; k = j; continue
        k += 1
    res[rel] = titles
print(json.dumps(res, ensure_ascii=False, indent=1))
