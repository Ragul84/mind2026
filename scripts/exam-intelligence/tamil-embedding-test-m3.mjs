// Same 25 Tamil queries + 1,531 passages, embedded with Cloudflare Workers AI @cf/baai/bge-m3.
import fs from 'node:fs';
const [chunksFile, prevFile, envFile, outFile] = process.argv.slice(2);
const env = Object.fromEntries(fs.readFileSync(envFile, 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const URL_ = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/baai/bge-m3`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let neurons = 0;
async function emb(texts) {
  for (let a = 0; a < 5; a++) {
    try { const r = await fetch(URL_, { method: 'POST', headers: { Authorization: `Bearer ${env.CLOUDFLARE_AI_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: texts }) });
      const j = await r.json(); if (j.success) { neurons += j.result.meta?.neurons || 0; return j.result.data; } console.log('err', JSON.stringify(j.errors).slice(0, 200)); } catch (e) { console.log('net', e.message); }
    await sleep(3000 * (a + 1));
  }
  throw new Error('bge-m3 failed');
}
const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };
const chunks = JSON.parse(fs.readFileSync(chunksFile, 'utf8')).filter((c) => c.embedding_gte);
const prev = JSON.parse(fs.readFileSync(prevFile, 'utf8'));
const pyq = JSON.parse(fs.readFileSync(chunksFile.replace('tamil-sample-chunks.json', 'pyqs.json'), 'utf8'));
const qtext = (id) => pyq.find((x) => x.id === id)?.question_text || prev.find((p) => p.id === id).q;
const extra = { 'bench-wwi': 'முதல் உலகப்போர் காரணங்கள்', 'bench-fr': 'இந்திய அரசியலமைப்பு அடிப்படை உரிமைகள்' };
const t0 = Date.now(); const P = [];
for (let i = 0; i < chunks.length; i += 20) { (await emb(chunks.slice(i, i + 20).map((c) => c.content.slice(0, 2000)))).forEach((v) => P.push(norm(v))); if (i % 300 === 0) console.log('passages', i, ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
const dot = (a, b) => { let d = 0; for (let k = 0; k < a.length; k++) d += a[k] * b[k]; return d; };
const res = [];
for (const p of prev) {
  const [v] = await emb([extra[p.id] || qtext(p.id)]); const q = norm(v);
  const top = P.map((x, i) => [dot(q, x), i]).sort((a, b) => b[0] - a[0]).slice(0, 3);
  res.push({ ...p, m3: top.map(([s, i]) => ({ s: +s.toFixed(3), src: chunks[i].source_id.replace('samacheer-', '').replace('-book-pdf', ''), text: chunks[i].content.replace(/\s+/g, ' ').slice(0, 220) })) });
}
fs.writeFileSync(outFile, JSON.stringify(res, null, 1));
console.log('done; dims', P[0].length, 'neurons used', neurons.toFixed(1), 'time', ((Date.now() - t0) / 1000).toFixed(0) + 's');
