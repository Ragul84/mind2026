// Exercises MIGA's textbook retrieval path through miga_retrieval_diag (same RPCs, thresholds and merge as
// miga_stream) and records whether semantic candidates contribute, or retrieval is lexical-only.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const P = [
  ['Explain the Directive Principles of State Policy and why they are non-justiciable', 'ncert'],
  ['How does the Indian monsoon work?', 'ncert'],
  ['What is biological oxygen demand?', 'ncert'],
  ['What evidence supports continental drift?', 'ncert'],
  ['Why did the Non-Cooperation Movement start?', 'ncert'],
  ['Explain the causes of the First World War', 'samacheer'],
  ['What are the functions of the Election Commission?', 'samacheer'],
  ['முதல் உலகப்போருக்கான காரணங்கள் யாவை?', 'samacheer'],
];
(async () => {
  const label = process.argv[2] || 'run'; const runs = [];
  for (const [prompt, board] of P) {
    const t0 = Date.now();
    const r = await fetch(`${U}/functions/v1/miga_retrieval_diag`, { method: 'POST', headers: { Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, board }) });
    const d = await r.json().catch(() => ({}));
    const m = d.merged || {};
    runs.push({ prompt, board, status: r.status, ms: Date.now() - t0, semanticRpc: d.semantic?.rpcCandidateCount ?? null, semanticPassing: d.semantic?.passingThresholdCount ?? null, lexical: d.lexical?.candidateCount ?? null,
      merged: m.totalCandidateCount ?? null, semanticOnly: m.semanticOnlyCount ?? null, both: m.bothCount ?? m.semanticLexicalCount ?? null, lexicalOnly: m.lexicalOnlyCount ?? null,
      top: (Array.isArray(d.ranked) ? d.ranked : (d.ranked?.top || d.ranked?.top10 || [])).slice(0, 3).map((x) => `${x.source_id || x.id} (${x.sourcePath || ''})`), stoppedAt: d.stoppedAt || null, error: d.error || null });
    console.log(label, JSON.stringify(runs.at(-1)).slice(0, 320));
  }
  const f = path.join(__dirname, 'review', 'miga-path-bench.json');
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  all[label] = { at: new Date().toISOString(), lexicalOnly: runs.filter((x) => !x.semanticPassing).length, runs };
  fs.writeFileSync(f, JSON.stringify(all, null, 1));
  console.log(label, 'prompts with no passing semantic candidates:', all[label].lexicalOnly, 'of', runs.length);
})();
