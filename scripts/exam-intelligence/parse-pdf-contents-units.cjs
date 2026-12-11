// Add-on contents parser (2026-12-08) for the "UNIT 2 Biomolecules 53 UNIT 3 Proteins 75" / "Chapter 1 Title 01"
// layout that parse-pdf-contents.cjs misses. Fills ONLY books with no entry in data/pdf-contents.json (never
// overwrites hand-checked entries). Reads .cache/pdf-front-text.json (PyMuPDF text of the first 22 pages).
const fs = require('fs'), path = require('path');
const P = path.join(__dirname, 'data', 'pdf-contents.json');
const pc = JSON.parse(fs.readFileSync(P, 'utf8'));
const front = require('./.cache/pdf-front-text.json');
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15 };
const num = (s) => (/^\d+$/.test(s) ? +s : ROMAN[s.toUpperCase()] || null);
const sidOf = (key) => 'samacheer-' + key.replace(/\.pdf$/, '').replace(/\//g, '-') + '-pdf';
let added = 0;
for (const [key, v] of Object.entries(front)) {
  const sid = sidOf(key);
  if (pc[sid]) continue;
  const pages = Array.isArray(v) ? v : v.front || [];
  const text = pages.join(' ').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ');
  const at = text.search(/\bCONTENTS\b|\bContents\b/);
  if (at < 0) continue;
  const seg = text.slice(at, at + 4000);
  // "UNIT 2 Biomolecules 53" / "Chapter 3 Proteins 75" / "Unit I Basic Concepts ... 01"
  const re = /\b(?:UNIT|Unit|CHAPTER|Chapter|LESSON|Lesson)\s+([0-9]{1,2}|[IVX]{1,4})\b[\s.:–-]*([A-Z][^0-9]{2,90}?)\s+(\d{1,3})(?:\s*[-–]\s*\d{1,3})?(?=\s|$)/g;
  const items = []; let m;
  while ((m = re.exec(seg))) {
    const n = num(m[1]); const title = m[2].replace(/\s*\.{2,}.*$/, '').replace(/\s+/g, ' ').trim();
    if (!n || title.length < 3 || /^(page|no|title|month)\b/i.test(title)) continue;
    if (items.length && n !== items[items.length - 1].n + 1) { if (n === 1 && items.length >= 2) break; continue; }
    if (!items.length && n !== 1) continue;
    items.push({ n, title });
  }
  if (items.length >= 3) { pc[sid] = [items]; added++; console.log(sid.replace('samacheer-', ''), items.length, '|', items.map((x) => x.title).join(' | ').slice(0, 220)); }
}
fs.writeFileSync(P, JSON.stringify(pc, null, 1));
console.log('added', added);
