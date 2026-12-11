// Drop proposed passages that repeat text another proposed passage of the same class already carries (2026-12-08).
// Samacheer stores some books twice (book.pdf and a "full-...-text" copy; Botany and Bio-Botany share chapters), so
// the same missing text was proposed for both. Keeps the copy from a main book.pdf source.
// Usage: node dedupe-missing-passages.cjs <proposal json>   (rewrites it in place; prints counts)
const fs = require('fs');
const file = process.argv[2];
const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
const words = (t) => (t.toLowerCase().match(/[a-z0-9]+/g) || []);
const grams = (w) => { const s = new Set(); for (let i = 0; i + 8 <= w.length; i++) s.add(w.slice(i, i + 8).join(' ')); return s; };
const cls = (s) => (s.match(/-class-(\d+)-/) || [])[1];
const rank = (s) => (/-full-/.test(s) ? 2 : 0) + (/bio-botany|bio-zoology/.test(s) ? 1 : 0);
const order = rows.map((r, i) => i).sort((a, b) => rank(rows[a].source_id) - rank(rows[b].source_id) || a - b);
const seen = new Map();
const keep = new Set();
for (const i of order) {
  const r = rows[i]; const c = cls(r.source_id); const g = grams(words(r.content));
  const s = seen.get(c) || seen.set(c, new Set()).get(c);
  let hit = 0; for (const x of g) if (s.has(x)) hit++;
  if (g.size && hit / g.size > 0.3) continue;
  for (const x of g) s.add(x);
  keep.add(i);
}
const out = rows.filter((_, i) => keep.has(i));
const seq = {};
for (const r of out) r.seq = (seq[r.source_id] = (seq[r.source_id] || 0) + 1);
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log('kept', out.length, 'of', rows.length, 'words', out.reduce((a, r) => a + r.content.split(' ').length, 0));
