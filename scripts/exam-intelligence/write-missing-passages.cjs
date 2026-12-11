// Insert NCERT chapter text that was never stored (proposal from build-missing-passages.py), 2026-12-08.
//   node write-missing-passages.cjs            dry run: counts, samples, id collisions
//   node write-missing-passages.cjs --apply    insert rows, then fill their keyword-search index
//   node write-missing-passages.cjs --rollback delete exactly the ids this script inserted (from the backup list)
// Ids: <source_id>:9NNN (9001+), past every existing chunk number, so nothing existing is touched.
// Rows copy board/class/subject/chapter/language from an existing row of the same source. No embeddings are written:
// keyword search finds them at once; the embedding backfill can fill them later.
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env'), quiet: true });
const fs = require('fs');
const path = require('path');

const U = process.env.EXPO_PUBLIC_SUPABASE_URL;
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
// --set=samacheer uses the Samacheer proposal and its own rollback list (default: NCERT).
const SET = (process.argv.find((a) => a.startsWith('--set=')) || '--set=ncert').slice(6);
const IN = path.join(__dirname, 'data', `${SET}-missing-passages.json`);
const BACKUP = path.join(__dirname, 'review', SET === 'ncert' ? 'inserted-missing-passages-2026-12-08.json' : `inserted-missing-passages-${SET}-2026-12-08.json`);
const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--rollback') ? 'rollback' : 'dry';

const get = async (q) => { const r = await fetch(`${U}/rest/v1/${q}`, { headers: H }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json(); };

(async () => {
  if (mode === 'rollback') {
    const ids = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100).map((x) => `"${x}"`).join(',');
      const r = await fetch(`${U}/rest/v1/textbook_chunks?id=in.(${encodeURIComponent(part)})`, { method: 'DELETE', headers: H });
      if (!r.ok) throw new Error(await r.text());
    }
    console.log('deleted', ids.length);
    return;
  }
  const rows = JSON.parse(fs.readFileSync(IN, 'utf8'));
  const sources = [...new Set(rows.map((r) => r.source_id))];
  const meta = new Map();
  for (const s of sources) {
    const [m] = await get(`textbook_chunks?source_id=eq.${encodeURIComponent(s)}&select=board,class_level,subject,chapter,language&limit=1`);
    if (m) meta.set(s, m);
  }
  const out = rows.filter((r) => meta.has(r.source_id)).map((r) => ({
    id: `${r.source_id}:${9000 + r.seq}`,
    source_id: r.source_id,
    ...meta.get(r.source_id),
    chunk_type: 'lesson_content',
    content: r.content,
    token_count: Math.round(r.content.split(/\s+/).length * 1.3),
  }));
  // Collision check: no existing id may be reused.
  let collisions = 0;
  for (let i = 0; i < out.length; i += 100) {
    const part = out.slice(i, i + 100).map((x) => `"${x.id}"`).join(',');
    collisions += (await get(`textbook_chunks?id=in.(${encodeURIComponent(part)})&select=id`)).length;
  }
  console.log(JSON.stringify({ mode, proposed: rows.length, writable: out.length, chapters: meta.size, collisions }));
  console.log('sample', out[0].id, out[0].content.slice(0, 120));
  if (mode === 'dry') return;
  if (collisions) throw new Error('id collisions, refusing to write');
  fs.mkdirSync(path.dirname(BACKUP), { recursive: true });
  fs.writeFileSync(BACKUP, JSON.stringify(out.map((x) => x.id)));
  for (let i = 0; i < out.length; i += 50) {
    const r = await fetch(`${U}/rest/v1/textbook_chunks`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(out.slice(i, i + 50)) });
    if (!r.ok) throw new Error(`insert ${i}: ${r.status} ${await r.text()}`);
  }
  console.log('inserted', out.length);
  for (;;) {
    const r = await fetch(`${U}/rest/v1/rpc/backfill_textbook_search_vector`, { method: 'POST', headers: H, body: JSON.stringify({ batch_size: 200 }) });
    const b = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`search index: ${JSON.stringify(b)}`);
    if (!b?.[0]?.remaining) break;
  }
  const n = (await get(`textbook_chunks?id=in.(${encodeURIComponent(out.slice(0, 50).map((x) => `"${x.id}"`).join(','))})&search_vector=not.is.null&select=id`)).length;
  console.log('search index filled on first 50:', n);
})().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
