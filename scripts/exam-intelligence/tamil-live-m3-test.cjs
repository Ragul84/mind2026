// Live check of the Tamil bge-m3 search (2026-12-06): the 25 Tamil test questions, embedded with Cloudflare
// @cf/baai/bge-m3 and searched through match_textbook_chunks_m3 (5,420 Tamil passages, HNSW index).
// Writes review/tamil-live-m3.json for manual review. Run from the repo root.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const A = process.env.CLOUDFLARE_ACCOUNT_ID, T = process.env.CLOUDFLARE_AI_TOKEN;
const qs = require('./review/tamil-embedding-test.json');
(async () => {
  const out = [];
  for (const t of qs) {
    const t0 = Date.now();
    const e = await (await fetch(`https://api.cloudflare.com/client/v4/accounts/${A}/ai/run/@cf/baai/bge-m3`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: [t.q] }) })).json();
    let v = e.result.data[0]; const n = Math.hypot(...v); v = v.map((x) => x / n);
    const t1 = Date.now();
    const r = await fetch(`${U}/rest/v1/rpc/match_textbook_chunks_m3`, { method: 'POST', headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query_embedding: v, match_count: 5 }) });
    const rows = r.ok ? await r.json() : [];
    const t2 = Date.now();
    out.push({ id: t.id, q: t.q, status: r.status, embedMs: t1 - t0, searchMs: t2 - t1, top: rows.map((x) => ({ s: +x.similarity.toFixed(3), src: x.source_id, text: x.content.slice(0, 160) })) });
    console.log(r.status, `${t1 - t0}+${t2 - t1}ms`, rows[0] ? rows[0].similarity.toFixed(3) : '-', t.q.slice(0, 40));
  }
  fs.writeFileSync(path.join(__dirname, 'review', 'tamil-live-m3.json'), JSON.stringify(out, null, 1));
  const ms = out.map((x) => x.searchMs).sort((a, b) => a - b);
  console.log('ok', out.filter((x) => x.status === 200).length, '/', out.length, 'median search ms', ms[ms.length >> 1], 'top>=0.50:', out.filter((x) => x.top[0]?.s >= 0.5).length);
})().catch((e) => { console.error(e); process.exit(1); });
