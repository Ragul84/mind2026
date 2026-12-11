// gte-small backfill for textbook_chunks.embedding_gte (owner-approved upload, 2026-12-03).
//
// Each worker: lists chunks with no embedding_gte (pages assigned by shard), embeds them with pyq-embed
// (same model/settings as existing vectors: gte-small, mean_pool, normalize, 384-d, 2000-char input), caches the
// vectors locally (resumable), and uploads them through pyq-embed write_gte, which only fills NULL embedding_gte,
// never touches content, rejects anything that is not 384 finite numbers with unit norm, and returns the ids it
// actually wrote. A sample of every upload is read back and compared (cosine > 0.9999).
//
// Usage: node backfill-gte.cjs --shard k --of n      (run n workers with k = 0..n-1)
//        node backfill-gte.cjs --upload-cache          (upload vectors already in the local cache first)
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const T = (process.env.PYQ_EMBED_TOKEN_FILE && fs.readFileSync(process.env.PYQ_EMBED_TOKEN_FILE, 'utf8').trim()) || process.env.PYQ_EMBED_TOKEN || fs.readFileSync(process.env.PYQ_EMBED_TOKEN_FILE, 'utf8').trim();
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHARD = +arg('--shard', 0), OF = +arg('--of', 1);
const OUT = path.join(__dirname, '.cache', OF > 1 ? `gte-backfill-${SHARD}.jsonl` : 'gte-backfill.jsonl');
const LOG = path.join(__dirname, '.cache', 'gte-upload-log.jsonl');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Every request aborts after 60 s: a dead socket otherwise blocks a worker forever (seen 2026-12-03 12:49).
const nativeFetch = globalThis.fetch;
const fetch = (url, opts = {}) => nativeFetch(url, { ...opts, signal: AbortSignal.timeout(60000) });
const fn = async (body) => {
  for (let a = 0; a < 5; a++) {
    try { const r = await fetch(`${U}/functions/v1/pyq-embed`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (r.ok) return r.json(); } catch { /* retry */ }
    await sleep(2000 * (a + 1));
  }
  return null;
};
// Throttle (2026-12-04, after the Disk IO budget incident): after every BATCH written rows, pause PAUSE s, then
// check a 1-row read. Above MAX_LAT s the worker keeps waiting (10 min steps); unhealthy for 60 min -> exit.
const BATCH = +arg('--batch', 0), PAUSE = +arg('--pause', 300), MAX_LAT = +arg('--max-lat', 2), MAX_WRITE = +arg('--max-write', 15);
let sinceBreak = 0;
async function latency() {
  const t = Date.now();
  try { const r = await fetch(`${U}/rest/v1/textbook_chunks?select=id&limit=1`, { headers: H }); if (!r.ok) return 99; await r.json(); } catch { return 99; }
  return (Date.now() - t) / 1000;
}
async function throttle(n) {
  if (!BATCH) return;
  sinceBreak += n; if (sinceBreak < BATCH) return;
  sinceBreak = 0;
  console.log(`pause ${PAUSE}s`, new Date().toISOString()); await sleep(PAUSE * 1000);
  for (let waited = 0; ; waited += 10) {
    const l = Math.min(await latency(), await latency());
    if (l <= MAX_LAT) { console.log(`health ok ${l.toFixed(2)}s`); return; }
    if (waited >= 60) { console.log(`unhealthy for 60 min (${l}s) - stopping; rerun to resume`); process.exit(2); }
    console.log(`health slow ${l}s - waiting 10 min`); await sleep(600000);
  }
}
async function upload(rows) {
  let res = null;
  const t0 = Date.now();
  if (BATCH) {
    // Throttled mode (2026-12-05): one attempt only. A failed write means the Disk IO budget is draining; retrying
    // piles up blocked UPDATEs (seen 23:16-03:52 UTC). Stop instead; rerun later resumes from the local cache.
    try { const r = await fetch(`${U}/functions/v1/pyq-embed`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'write_gte', rows }) }); res = r.ok ? await r.json() : null; } catch { res = null; }
    if (!res || !Array.isArray(res.written)) { fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), sent: rows.length, failed: true }) + '\n'); console.log('upload failed - stopping to protect the database; rerun with --upload-cache later'); process.exit(3); }
    const ws = (Date.now() - t0) / 1000;
    if (ws > MAX_WRITE) { console.log(`write took ${ws.toFixed(1)}s (> ${MAX_WRITE}s) - extra pause 10 min`); await sleep(600000); }
  }
  for (let a = 0; a < 10 && !(res && Array.isArray(res.written)); a++) { res = await fn({ action: 'write_gte', rows }); if (!(res && Array.isArray(res.written))) await sleep(30000); }
  // Still failing: vectors stay in the local cache; `--upload-cache` sweeps them up later (it only fills NULLs).
  if (!res || !Array.isArray(res.written)) { fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), sent: rows.length, failed: true }) + '\n'); return 0; }
  fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), sent: rows.length, written: res.written.length, rejected: res.rejected }) + '\n');
  // read-back: compare a sample of what was written
  const sample = rows.filter((r) => res.written.includes(r.id)).slice(0, 3);
  for (const s of sample) {
    let row = null;
    for (let a = 0; a < 5 && !row; a++) { try { [row] = await (await fetch(`${U}/rest/v1/textbook_chunks?select=embedding_gte&id=eq.${encodeURIComponent(s.id)}`, { headers: H })).json(); } catch { await sleep(2000 * (a + 1)); } }
    if (!row) throw new Error(`read-back failed ${s.id}`);
    const v = JSON.parse(row.embedding_gte); let d = 0; for (let i = 0; i < 384; i++) d += v[i] * s.v[i];
    if (!(d > 0.9999)) throw new Error(`read-back mismatch ${s.id} cos=${d}`);
  }
  await throttle(res.written.length);
  return res.written.length;
}
(async () => {
  if (process.argv.includes('--upload-cache')) {
    // Streams the cache line by line (the single-shard file is too big to load under --max-old-space-size=256,
    // OOM 2026-12-05). With .cache/gte-missing.json (ids still NULL in the DB) only those rows are sent.
    const files = fs.readdirSync(path.join(__dirname, '.cache')).filter((f) => /^gte-backfill.*\.jsonl$/.test(f));
    const MISSING = path.join(__dirname, '.cache', 'gte-missing.json');
    const need = fs.existsSync(MISSING) ? new Set(JSON.parse(fs.readFileSync(MISSING, 'utf8'))) : null;
    const readline = require('node:readline');
    let n = 0;
    for (const f of files) {
      let batch = [];
      for await (const l of readline.createInterface({ input: fs.createReadStream(path.join(__dirname, '.cache', f)) })) {
        if (!l) continue;
        if (need) { const m = /^\{"id":"((?:[^"\\]|\\.)*)"/.exec(l); if (!m || !need.has(JSON.parse(`"${m[1]}"`))) continue; }
        const r = JSON.parse(l); if (!r.v) continue;
        if (need) need.delete(r.id);
        batch.push(r);
        if (batch.length === 100) { n += await upload(batch); batch = []; if (BATCH) await sleep(3000); }
      }
      if (batch.length) n += await upload(batch);
      console.log(f, 'uploaded', n);
    }
    return;
  }
  const done = new Set();
  for (const f of fs.readdirSync(path.join(__dirname, '.cache')).filter((x) => /^gte-backfill.*\.jsonl$/.test(x))) fs.readFileSync(path.join(__dirname, '.cache', f), 'utf8').split('\n').filter(Boolean).forEach((l) => { const r = JSON.parse(l); if (r.v) done.add(r.id); });
  // Snapshot the work list once (ids with no vector), then shard it, so uploads do not shift pages under us.
  // The work list is built once (shared by all shards) - four concurrent deep-offset listings time out.
  const TODO = path.join(__dirname, '.cache', 'gte-todo.json');
  let ids = fs.existsSync(TODO) ? JSON.parse(fs.readFileSync(TODO, 'utf8')) : null;
  if (!ids) { ids = [];
  for (let from = 0; ; from += 1000) {
    let page = null;
    for (let a = 0; a < 5 && !page; a++) { try { page = await (await fetch(`${U}/rest/v1/textbook_chunks?select=id&embedding_gte=is.null&order=id`, { headers: { ...H, Range: `${from}-${from + 999}` } })).json(); } catch { await sleep(2000 * (a + 1)); } } if (!Array.isArray(page)) throw new Error('listing failed at ' + from); ids.push(...page.map((x) => x.id)); if (page.length < 1000) break;
  }
  fs.writeFileSync(TODO, JSON.stringify(ids)); }
  if (process.argv.includes('--list-only')) { console.log('todo', ids.length); return; }
  const mine = ids.filter((id, i) => i % OF === SHARD && !done.has(id));
  console.log(`shard ${SHARD}/${OF}: ${mine.length} to embed (${ids.length} without vectors in total)`);
  let pending = []; let embedded = 0, written = 0;
  for (let i = 0; i < mine.length; i += 20) {
    const ids20 = mine.slice(i, i + 20);
    let rows = null;
    for (let a = 0; a < 5 && !rows; a++) { try { rows = await (await fetch(`${U}/rest/v1/textbook_chunks?select=id,content&id=in.(${ids20.map((x) => `"${encodeURIComponent(x)}"`).join(',')})`, { headers: H })).json(); } catch { await sleep(2000 * (a + 1)); } }
    if (!Array.isArray(rows)) continue;
    for (let j = 0; j < rows.length; j += 2) {
      const pair = rows.slice(j, j + 2).filter((x) => x.content);
      if (!pair.length) continue;
      const res = await fn({ texts: pair.map((x) => x.content) });
      pair.forEach((x, k) => { const v = res?.embeddings?.[k]; const rec = { id: x.id, v: v ? v.map((n) => +n.toFixed(6)) : null }; fs.appendFileSync(OUT, JSON.stringify(rec) + '\n'); if (rec.v) pending.push(rec); embedded++; });
    }
    if (pending.length >= 100) { written += await upload(pending); pending = []; }
    if (i % 500 === 0) console.log(`shard ${SHARD}: embedded ${embedded}/${mine.length}, written ${written}`, new Date().toISOString());
  }
  if (pending.length) written += await upload(pending);
  console.log(`shard ${SHARD} done: embedded ${embedded}, written ${written}`);
})().catch((e) => { console.error(e); process.exit(1); });
