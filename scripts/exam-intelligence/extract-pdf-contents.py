# Reads the first 22 pages of every official Samacheer PDF (C:/edu4bharat/raw/samacheer) so the contents page can be
# parsed. The database passages lost many contents pages when the books were chunked. Read-only; writes .cache only.
import fitz, glob, os, json
root = 'C:/edu4bharat/raw/samacheer'
out = {}
for p in sorted(glob.glob(root + '/class-*/*/*/*.pdf')):
    rel = os.path.relpath(p, root).replace(os.sep, '/')
    try:
        d = fitz.open(p)
        out[rel] = {'pages': d.page_count, 'front': [d[i].get_text().replace('\n', ' ') for i in range(min(22, d.page_count))]}
    except Exception as e:
        out[rel] = {'error': str(e)}
here = os.path.dirname(os.path.abspath(__file__))
json.dump(out, open(os.path.join(here, '.cache', 'pdf-front-text.json'), 'w', encoding='utf-8'), ensure_ascii=False)
print(len(out), 'pdfs', sum(1 for v in out.values() if 'error' in v), 'errors')
