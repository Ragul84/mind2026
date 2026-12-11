// Applies owner-approved (2026-12-05) reviewed tags from staging-tnpsc-2025-tags.json to pyq_questions.
// Only rows with status reviewed_pending_owner_approval; only subject/topic; only where subject is still NULL
// (never overwrites). Backs up the current rows first. Paced (one PATCH per row, 300 ms apart).
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const status = process.argv[2] || 'reviewed_pending_owner_approval';
(async () => {
  const f = path.join(__dirname, 'staging-tnpsc-2025-tags.json');
  const doc = JSON.parse(fs.readFileSync(f, 'utf8'));
  const rows = doc.rows.filter((r) => r.status === status && r.subject);
  const ids = rows.map((r) => `"${r.id}"`).join(',');
  const before = await (await fetch(`${U}/rest/v1/pyq_questions?select=id,subject,topic&id=in.(${ids})`, { headers: H })).json();
  if (!Array.isArray(before) || before.length !== rows.length) throw new Error(`backup read mismatch ${before.length}/${rows.length}`);
  const bk = path.join(__dirname, 'backup', `tags-before-${status}-${Date.now()}.json`); fs.writeFileSync(bk, JSON.stringify(before, null, 1));
  let ok = 0, skipped = 0;
  for (const r of rows) {
    const res = await fetch(`${U}/rest/v1/pyq_questions?id=eq.${encodeURIComponent(r.id)}&subject=is.null`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify({ subject: r.subject, topic: r.topic }) });
    const out = await res.json(); if (!res.ok) throw new Error(`${r.id}: ${JSON.stringify(out)}`);
    if (out.length) { ok++; r.status = 'applied'; } else skipped++;
    await sleep(300);
  }
  fs.writeFileSync(f, JSON.stringify(doc, null, 1));
  const after = await (await fetch(`${U}/rest/v1/pyq_questions?select=id,subject,topic&id=in.(${ids})`, { headers: H })).json();
  const bad = after.filter((a) => { const r = rows.find((x) => x.id === a.id); return a.subject !== r.subject; });
  console.log({ backup: path.basename(bk), applied: ok, skippedAlreadyTagged: skipped, verifyMismatch: bad.map((b) => b.id) });
})().catch((e) => { console.error(e); process.exit(1); });
