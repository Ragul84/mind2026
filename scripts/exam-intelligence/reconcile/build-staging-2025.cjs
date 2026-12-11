// Builds a STAGING file (not applied anywhere) with the TNPSC 2025 Group 1 and Group 4 (English + GS)
// papers in pyq_verified_clean's shape, taken from the website's corrected copy and validated
// question-by-question against the official final keys in this folder. Rows that disagree with the
// key are refused. Applying it to production needs explicit approval and a reviewed migration.
const fs = require('node:fs'); const path = require('node:path');
const extra = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const keyOf = (w) => { const K = {}; for (const [r, s] of Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, `tnpsc-${w}-2025-official-key.json`), 'utf8')).key)) { const a = +r.split('-')[0]; s.split(' ').forEach((k, i) => { K[a + i] = k; }); } return K; };
const papers = [
  { w: 'g1', slugs: ['group-1'], source_id: 'tnpsc-group1-prelims-2025', subject: null },
  { w: 'g4', slugs: ['group-4-english', 'group-4'], source_id: 'tnpsc-group4-prelims-2025', subject: null },
];
const out = []; const refused = [];
for (const p of papers) {
  const K = keyOf(p.w);
  for (const r of extra.rows.filter((x) => x.year === 2025 && p.slugs.includes(x.slug)).sort((a, b) => a.n - b.n)) {
    const k = K[r.n];
    const accepted = k === 'ALL' ? r.opts.map((_, i) => i) : k.split('/').map((c) => 'ABCD'.indexOf(c));
    const have = (r.acc || [r.a]).slice().sort().join(',');
    if (have !== accepted.slice().sort().join(',')) { refused.push(`${p.source_id} Q${r.n}`); continue; }
    out.push({
      id: `${p.source_id}-q${r.n}`, source_id: p.source_id, exam: 'TNPSC', year: 2025, question_number: r.n,
      question_text: r.q, options: r.opts, answer_text: r.opts[accepted[0]],
      nullified: accepted.length > 1, accepted_answers: accepted.length > 1 ? accepted.map((i) => r.opts[i]) : null,
      answer_source: 'official-key', official_key_entry: k, images: r.img ? [r.img] : [],
    });
  }
}
const file = path.join(__dirname, 'staging-tnpsc-2025.json');
fs.writeFileSync(file, JSON.stringify({ note: 'STAGING ONLY - not applied. Validated against official final keys.', rows: out, refused }, null, 1));
console.log(`staged ${out.length} rows (${papers.map((p) => `${p.source_id}: ${out.filter((r) => r.source_id === p.source_id).length}`).join(', ')}); refused ${refused.length}`);
