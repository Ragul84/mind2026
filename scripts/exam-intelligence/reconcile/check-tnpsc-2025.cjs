// Usage: node check-tnpsc-2025.cjs <pyq-extra.json> <g4|g1>
// Compares the website's corrected TNPSC 2025 rows and the Supabase copy
// against the official final key. Read-only; prints a report.
const fs = require('node:fs'); const path = require('node:path');
const which = process.argv[3] || 'g4';
const off = JSON.parse(fs.readFileSync(path.join(__dirname, `tnpsc-${which}-2025-official-key.json`), 'utf8'));
const KEY = {}; for (const [range, s] of Object.entries(off.key)) { const [a] = range.split('-').map(Number); s.split(' ').forEach((k, i) => { KEY[a + i] = k; }); }
const toSet = (k, nOpts = 4) => k === 'ALL' ? [...Array(nOpts).keys()] : k.split('/').map((c) => 'ABCD'.indexOf(c));
const web = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).rows.filter((r) => r.year === 2025 && (which === 'g4' ? /^group-4(-english)?$/ : /^group-1$/).test(r.slug));
const sb = JSON.parse(fs.readFileSync(path.join(__dirname, '../.cache/pyqs.json'), 'utf8')).filter((r) => r.source_id === (which === 'g4' ? 'tnpsc-group4-prelims-2025' : 'tnpsc-group1-prelims-2025'));
let ok = 0; const bad = [];
for (const r of web) {
  const want = toSet(KEY[r.n], r.opts.length).sort().join(','); const got = (r.acc || [r.a]).slice().sort().join(',');
  if (want === got) ok++; else bad.push(`Q${r.n}: website ${got} vs key ${KEY[r.n]}`);
}
console.log(`official key entries: ${Object.keys(KEY).length}`);
console.log(`website rows: ${web.length} · agree with official key: ${ok} · disagree: ${bad.length}`); bad.slice(0, 20).forEach((b) => console.log('  ', b));
const missing = Object.keys(KEY).map(Number).filter((n) => !web.some((r) => r.n === n));
console.log(`questions on the official key missing from the website copy: ${missing.length}${missing.length ? ' → ' + missing.join(',') : ''}`);
// Supabase copy: does its answer text sit on the option the key names?
let sbOk = 0, sbBad = 0; const sbEx = [];
for (const r of sb) {
  const n = Number(String(r.id).match(/(?:q|V)(\d+)$/)?.[1]) || Number(r.question_number); const k = KEY[n]; if (!k || k === 'ALL') continue;
  const idx = (r.options || []).findIndex((o) => String(o).trim() === String(r.answer_text).trim());
  if (toSet(k).includes(idx)) sbOk++; else { sbBad++; if (sbEx.length < 5) sbEx.push(`Q${n}: supabase answer "${String(r.answer_text).slice(0, 40)}" at index ${idx}, key ${k}`); }
}
console.log(`supabase rows: ${sb.length} · answer on the keyed option: ${sbOk} · not: ${sbBad}`); sbEx.forEach((e) => console.log('  ', e));
