// Applies the owner-approved (2026-12-05 "apply go") Group 4 2025 re-tag. Overwrites subject/topic only.
// Backs up all 199 rows first, PATCHes only rows whose live subject/topic differ, 300 ms apart, then verifies.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, 'staging-tnpsc-g4-2025-retag.json'), 'utf8')).rows;
  const live = await (await fetch(`${U}/rest/v1/pyq_questions?select=id,subject,topic&source_id=eq.tnpsc-group4-prelims-2025`, { headers: H })).json();
  if (!Array.isArray(live) || live.length !== rows.length) throw new Error(`live ${live.length} vs staged ${rows.length}`);
  const bk = path.join(__dirname, 'backup', `g4-2025-tags-before-retag-${Date.now()}.json`); fs.writeFileSync(bk, JSON.stringify(live, null, 1));
  let changed = 0, same = 0;
  for (const r of rows) {
    const l = live.find((x) => x.id === r.id); if (!l) throw new Error('missing ' + r.id);
    if (l.subject === r.subject && l.topic === r.topic) { same++; continue; }
    const res = await fetch(`${U}/rest/v1/pyq_questions?id=eq.${encodeURIComponent(r.id)}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ subject: r.subject, topic: r.topic }) });
    if (!res.ok) throw new Error(`${r.id}: ${res.status} ${await res.text()}`);
    changed++; await sleep(300);
  }
  const after = await (await fetch(`${U}/rest/v1/pyq_questions?select=id,subject,topic&source_id=eq.tnpsc-group4-prelims-2025`, { headers: H })).json();
  const bad = rows.filter((r) => { const a = after.find((x) => x.id === r.id); return !a || a.subject !== r.subject || a.topic !== r.topic; }).map((r) => r.id);
  console.log({ backup: path.basename(bk), changed, alreadyCorrect: same, verifyMismatch: bad });
})().catch((e) => { console.error(e); process.exit(1); });
