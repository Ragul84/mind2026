// Proposes subject/topic tags for the corrected TNPSC 2025 rows that have none. STAGED ONLY (writes a JSON file).
//  1. Group 1 subject: carried from the replaced row via the old->new id map (old rows carried a subject).
//  2. Otherwise nearest neighbours (gte-small) among already-tagged TNPSC PYQs: a subject/topic is proposed only
//     when at least 7 of the 10 nearest tagged questions agree (subject) / 6 of 10 (topic), else 'needs_review'.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL;
const T = process.env.PYQ_EMBED_TOKEN || fs.readFileSync(process.env.PYQ_EMBED_TOKEN_FILE, 'utf8').trim();
const CACHE = path.join(__dirname, '..', '.cache');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function embed(t) { for (let a = 0; a < 5; a++) { try { const r = await fetch(`${U}/functions/v1/pyq-embed`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [t.slice(0, 2000)] }) }); if (r.ok) { const v = (await r.json()).embeddings[0]; if (v) return v; } } catch { /* retry */ } await sleep(1500 * (a + 1)); } return null; }
(async () => {
  const pyqs = JSON.parse(fs.readFileSync(path.join(CACHE, 'pyqs.json'), 'utf8'));
  const target = pyqs.filter((p) => /^tnpsc-group(1|4)-prelims-2025$/.test(p.source_id) && !p.subject);
  const idmap = JSON.parse(fs.readFileSync(path.join(__dirname, 'g1-2025-id-map.json'), 'utf8')).map;
  const oldRows = JSON.parse(fs.readFileSync(path.join(__dirname, 'backup/tnpsc-group1-prelims-2025.pyq_questions.json'), 'utf8'));
  const carried = {}; for (const o of oldRows) { const m = idmap[o.id]; if (m && o.subject) carried[m.newId] = o.subject; }
  // tagged pool: TNPSC rows (other papers) with subject; topic where present
  const poolFile = path.join(CACHE, 'tnpsc-tag-pool.json');
  let pool = fs.existsSync(poolFile) ? JSON.parse(fs.readFileSync(poolFile, 'utf8')) : null;
  if (!pool) {
    const cand = pyqs.filter((p) => p.exam === 'TNPSC' && p.subject && !/2025/.test(p.source_id) && !/tamil/.test(p.source_id));
    // stratified sample: up to 60 per subject, 25 per topic
    const bySub = {}; const picked = [];
    for (const p of cand) { const k = p.topic ? `t:${p.topic}` : `s:${p.subject}`; bySub[k] = (bySub[k] || 0) + 1; if (bySub[k] <= (p.topic ? 25 : 60)) picked.push(p); }
    pool = [];
    for (const [i, p] of picked.entries()) { const v = await embed(p.question_text); if (v) pool.push({ id: p.id, subject: p.subject, topic: p.topic, v: v.map((x) => +x.toFixed(5)) }); if (i % 200 === 0) console.log('pool', i, '/', picked.length); }
    fs.writeFileSync(poolFile, JSON.stringify(pool));
  }
  const out = [];
  for (const p of target) {
    const v = await embed(p.question_text); if (!v) { out.push({ id: p.id, status: 'needs_review', reason: 'embed_failed' }); continue; }
    const nn = pool.map((q) => { let d = 0; for (let i = 0; i < 384; i++) d += q.v[i] * v[i]; return [d, q]; }).sort((a, b) => b[0] - a[0]).slice(0, 10);
    const vote = (f) => { const c = {}; nn.forEach(([, q]) => { const k = f(q); if (k) c[k] = (c[k] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1])[0] || [null, 0]; };
    const [sub, sn] = vote((q) => q.subject); const [top, tn] = vote((q) => q.topic);
    const subject = carried[p.id] || (sn >= 7 ? sub : null);
    out.push({ id: p.id, question: p.question_text.slice(0, 120), subject, subjectSource: carried[p.id] ? 'carried_from_replaced_row' : subject ? `neighbours_${sn}/10` : null, topic: tn >= 6 ? top : null, topicSource: tn >= 6 ? `neighbours_${tn}/10` : null, status: subject ? 'proposed' : 'needs_review' });
  }
  fs.writeFileSync(path.join(__dirname, 'staging-tnpsc-2025-tags.json'), JSON.stringify({ note: 'STAGED ONLY - proposed tags, not written to pyq_questions.', rows: out }, null, 1));
  const n = (f) => out.filter(f).length;
  console.log({ untagged: target.length, subjectProposed: n((r) => r.subject), carried: n((r) => r.subjectSource === 'carried_from_replaced_row'), topicProposed: n((r) => r.topic), needsReview: n((r) => r.status === 'needs_review') });
})().catch((e) => { console.error(e); process.exit(1); });
