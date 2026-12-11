// Applies the approved TNPSC 2025 staging rows (validated against official final keys) to pyq_questions.
// Approved by the owner on 2026-12-03. Backups of the replaced rows are in ./backup/.
// Order: upsert the corrected rows, then delete only rows of the same two sources that are not in the new set.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const DRY = process.argv.includes('--dry');
const staged = JSON.parse(fs.readFileSync(path.join(__dirname, 'staging-tnpsc-2025.json'), 'utf8'));
if (staged.refused.length) throw new Error('staging has refused rows');
const backup = Object.fromEntries(['tnpsc-group1-prelims-2025', 'tnpsc-group4-prelims-2025'].map((s) => [s, JSON.parse(fs.readFileSync(path.join(__dirname, 'backup', `${s}.pyq_questions.json`), 'utf8'))]));
const old = new Map(Object.values(backup).flat().map((r) => [r.id, r]));
const rows = staged.rows.map((r) => {
  const prev = old.get(r.id); // Group 4 ids are unchanged, so its subject/topic tags carry over
  return {
    id: r.id, source_id: r.source_id, exam: 'TNPSC', year: 2025,
    subject: prev?.subject ?? null, topic: prev?.topic ?? null, subtopic: prev?.subtopic ?? null,
    question_number: String(r.question_number), question_text: r.question_text, options: r.options,
    answer_text: r.answer_text, nullified: r.nullified, accepted_answers: r.accepted_answers,
    question_type: 'objective', answer_source: 'official-key', confidence: 1, answer_confidence: 1,
    images: (r.images || []).map((f) => ({ url: `https://mindgains.ai/pyq/img/${f}` })), needs_figure: (r.images || []).length > 0,
  };
});
(async () => {
  const keep = new Set(rows.map((r) => r.id));
  const remove = Object.values(backup).flat().filter((r) => !keep.has(r.id)).map((r) => r.id);
  console.log(`upsert ${rows.length} rows (${rows.filter((r) => old.has(r.id)).length} replace existing ids, ${rows.filter((r) => r.subject).length} keep subject tags); delete ${remove.length} stale rows`);
  if (DRY) return;
  for (let i = 0; i < rows.length; i += 100) {
    const r = await fetch(`${U}/rest/v1/pyq_questions?on_conflict=id`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.slice(i, i + 100)) });
    if (!r.ok) throw new Error(`upsert ${r.status} ${await r.text()}`);
  }
  for (let i = 0; i < remove.length; i += 50) {
    const ids = remove.slice(i, i + 50).map((x) => `"${x}"`).join(',');
    const r = await fetch(`${U}/rest/v1/pyq_questions?id=in.(${encodeURIComponent(ids)})`, { method: 'DELETE', headers: { ...H, Prefer: 'return=minimal' } });
    if (!r.ok) throw new Error(`delete ${r.status} ${await r.text()}`);
  }
  console.log('applied');
})().catch((e) => { console.error(e.message); process.exit(1); });
