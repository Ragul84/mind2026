// bge-m3 (Cloudflare Workers AI) vectors for every Tamil-medium textbook passage -> public.textbook_chunk_m3.
// Requires migration 20261205120000_textbook_chunk_m3_tamil.sql to be applied first.
// Resumable: passages + vectors are cached locally; already-uploaded ids are skipped. Throttled like backfill-gte:
// --batch rows then --pause s, single attempt per write, stops at the first failed write. Free tier guard:
// stops for the day at --max-neurons (default 9000 of Cloudflare's 10,000/day).
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const CF = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/@cf/baai/bge-m3`;
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BATCH = +arg('--batch', 200), PAUSE = +arg('--pause', 300), MAX_NEURONS = +arg('--max-neurons', 9000);
const CACHE = path.join(__dirname, '.cache'); const LIST = path.join(CACHE, 'm3-tamil-passages.json'); const VEC = path.join(CACHE, 'm3-tamil-vectors.jsonl');
const DONE = path.join(CACHE, 'm3-tamil-uploaded.txt');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const f60 = (url, o = {}) => fetch(url, { ...o, signal: AbortSignal.timeout(60000) });
let neurons = 0;
async function embed(texts) {
  for (let a = 0; a < 4; a++) {
    try { const r = await f60(CF, { method: 'POST', headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_AI_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: texts }) });
      const j = await r.json(); if (j.success) { neurons += j.result.meta?.neurons || 0; return j.result.data.map((v) => { const n = Math.hypot(...v); return v.map((x) => +(x / n).toFixed(6)); }); }
      if (JSON.stringify(j.errors || '').match(/limit|quota|neuron/i)) { console.log('Cloudflare daily limit reached - rerun tomorrow'); process.exit(4); }
    } catch { /* retry */ }
    await sleep(3000 * (a + 1));
  }
  throw new Error('bge-m3 embedding failed');
}
(async () => {
  let list = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : null;
  if (!list) {
    list = [];
    for (let from = 0; ; from += 500) {
      const r = await f60(`${U}/rest/v1/textbook_chunks?select=id,content&language=eq.tamil&order=id`, { headers: { ...H, Range: `${from}-${from + 499}` } });
      if (!r.ok) throw new Error('listing ' + r.status); const rows = await r.json();
      list.push(...rows.filter((x) => x.content)); await sleep(1000); if (rows.length < 500) break;
    }
    fs.writeFileSync(LIST, JSON.stringify(list));
  }
  if (process.argv.includes('--list-only')) { console.log('tamil passages', list.length); return; }
  const vec = new Map(); if (fs.existsSync(VEC)) fs.readFileSync(VEC, 'utf8').split('\n').filter(Boolean).forEach((l) => { const x = JSON.parse(l); vec.set(x.id, x.v); });
  const done = new Set(fs.existsSync(DONE) ? fs.readFileSync(DONE, 'utf8').split('\n').filter(Boolean) : []);
  const todo = list.filter((x) => !done.has(x.id));
  console.log(`tamil passages ${list.length}, uploaded ${done.size}, to do ${todo.length}`);
  let sinceBreak = 0;
  for (let i = 0; i < todo.length; i += 50) {
    const part = todo.slice(i, i + 50);
    const need = part.filter((x) => !vec.has(x.id));
    for (let j = 0; j < need.length; j += 20) {
      if (neurons >= MAX_NEURONS) { console.log(`neuron budget ${neurons.toFixed(0)} reached - rerun tomorrow`); process.exit(4); }
      const vs = await embed(need.slice(j, j + 20).map((x) => x.content.slice(0, 2000)));
      need.slice(j, j + 20).forEach((x, k) => { vec.set(x.id, vs[k]); fs.appendFileSync(VEC, JSON.stringify({ id: x.id, v: vs[k] }) + '\n'); });
    }
    const rows = part.map((x) => ({ id: x.id, embedding: JSON.stringify(vec.get(x.id)) }));
    const t0 = Date.now();
    let ok = false; try { const r = await f60(`${U}/rest/v1/textbook_chunk_m3?on_conflict=id`, { method: 'POST', headers: { ...H, Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(rows) }); ok = r.ok; if (!ok) console.log('write', r.status, (await r.text()).slice(0, 200)); } catch (e) { console.log('write error', e.message); }
    if (!ok) { console.log('write failed - stopping to protect the database; rerun later'); process.exit(3); }
    fs.appendFileSync(DONE, part.map((x) => x.id).join('\n') + '\n');
    const ws = (Date.now() - t0) / 1000; if (ws > 15) { console.log(`write took ${ws.toFixed(1)}s - extra pause 10 min`); await sleep(600000); }
    sinceBreak += part.length;
    if (sinceBreak >= BATCH) { sinceBreak = 0; console.log(`uploaded ${done.size + i + part.length}/${list.length}, neurons ${neurons.toFixed(0)}, pause ${PAUSE}s`, new Date().toISOString()); await sleep(PAUSE * 1000); }
  }
  console.log('done; neurons used this run', neurons.toFixed(0));
})().catch((e) => { console.error(e); process.exit(1); });
