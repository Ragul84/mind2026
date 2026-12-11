// Old (garbled Supabase) -> new (official-key) TNPSC Group 1 2025 question ids, matched on question text.
// A pair is accepted only when token overlap is high and unambiguous; the rest are listed as unmapped.
const fs = require('node:fs'); const path = require('node:path');
const old = JSON.parse(fs.readFileSync(path.join(__dirname, 'backup/tnpsc-group1-prelims-2025.pyq_questions.json'), 'utf8'));
const neu = JSON.parse(fs.readFileSync(path.join(__dirname, 'staging-tnpsc-2025.json'), 'utf8')).rows.filter((r) => r.source_id === 'tnpsc-group1-prelims-2025');
const toks = (t) => new Set((String(t).toLowerCase().match(/[a-z]{3,}|\d+/g) || []));
const sim = (a, b) => { const A = toks(a), B = toks(b); let i = 0; A.forEach((x) => { if (B.has(x)) i++; }); return A.size && B.size ? i / Math.min(A.size, B.size) : 0; };
const map = {}; const unmapped = [];
for (const o of old) {
  const scored = neu.map((n) => [sim(`${o.question_text} ${(o.options || []).join(' ')}`, `${n.question_text} ${n.options.join(' ')}`), n]).sort((a, b) => b[0] - a[0]);
  const [best, second] = scored;
  if (best[0] >= 0.6 && (!second || best[0] - second[0] >= 0.15)) map[o.id] = { newId: best[1].id, score: +best[0].toFixed(2) };
  else unmapped.push({ oldId: o.id, best: best[1].id, score: +best[0].toFixed(2) });
}
const targets = Object.values(map).map((m) => m.newId); const dup = targets.filter((t, i) => targets.indexOf(t) !== i);
fs.writeFileSync(path.join(__dirname, 'g1-2025-id-map.json'), JSON.stringify({ note: 'Old -> new pyq ids for TNPSC Group 1 2025 (replaced 2026-12-03). No server learner rows used the old ids; this is for device-local notebooks.', map, unmapped, duplicateTargets: [...new Set(dup)] }, null, 1));
console.log(`old ${old.length} · mapped ${Object.keys(map).length} · unmapped ${unmapped.length} · duplicate targets ${new Set(dup).size}`);
