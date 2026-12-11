// Writes chapter (unit) provenance for the 8 Tamil-medium Samacheer books whose chapter map was spot-checked
// clean (owner approved "k write", 2026-12-06). Source: .cache/chapter-map.json (segment-samacheer-chapters.cjs).
// Adds rows only: textbook_source_chapters (one per unit) + textbook_chunk_provenance (chunk -> unit).
// Every row is tagged metadata_source.kind = 'heuristic_unit_map_v1_owner_reviewed' so it can be removed with
// one delete. Books with garbled/wrong titles (10 maths/science, 11/12 political science, 9 maths, economics,
// 11 history, Tamil-language books) are NOT written; they keep the book-level source card.
//   node apply-tamil-chapter-map.cjs            -> dry run: writes review/tamil-chapter-map-staging.json
//   node apply-tamil-chapter-map.cjs --apply    -> inserts (refuses if rows with this tag already exist)
//   node apply-tamil-chapter-map.cjs --rollback -> deletes every row with this tag
require('dotenv').config({ quiet: true, path: require('node:path').join(__dirname, '../../../.env') });
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const TAG = 'heuristic_unit_map_v1_owner_reviewed';
const STATUS = 'existing_curated_mapping'; // student-facing; provenance kind records that it is a reviewed heuristic map
const BOOKS = ['class-10-social-science', 'class-11-geography', 'class-12-geography', 'class-12-history', 'class-8-science', 'class-8-social-science', 'class-9-science', 'class-9-social-science'].map((b) => `samacheer-${b}-tamil-book-pdf`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = new Date().toISOString();
const clean = (t) => String(t || '').replace(/\s+/g, ' ').replace(/(\s+(\d{1,3}|&|-|–))+\s*$/, '').replace(/ - \| /g, ' - I ').trim();
const fp = { chapter_title: STATUS, chapter_number: STATUS, canonical_unit_title: STATUS, canonical_unit_number: STATUS, canonical_unit_type: STATUS };
const meta = (extra) => ({ kind: TAG, generator: 'scripts/exam-intelligence/segment-samacheer-chapters.cjs', applied_by: 'scripts/exam-intelligence/reconcile/apply-tamil-chapter-map.cjs', reviewed: '2026-12-06 spot-check', ...extra });

function build() {
  const map = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.cache', 'chapter-map.json'), 'utf8'));
  const chapters = []; const prov = [];
  for (const src of BOOKS) {
    const b = map[src]; if (!b || !b.chunks) throw new Error('missing ' + src);
    const byKey = new Map();
    for (const [chunkId, v] of Object.entries(b.chunks)) {
      if (!v || !v.unit || !clean(v.title)) continue;
      const key = `${v.part || 0}:${v.unit}`;
      if (!byKey.has(key)) {
        const row = { chapter_id: crypto.randomUUID(), source_id: src, chapter_key: `${TAG}:part${v.part || 0}:unit${v.unit}`, chapter_number: String(v.unit), chapter_title: clean(v.title),
          canonical_unit_type: 'unit', canonical_unit_number: String(v.unit), canonical_unit_title: clean(v.title), document_ordinal: (v.part || 0) * 100 + v.unit,
          verification_status: STATUS, field_provenance: fp, metadata_source: meta({ part: v.part || 0 }), created_at: now, updated_at: now };
        byKey.set(key, row); chapters.push(row);
      }
      prov.push({ chunk_id: chunkId, chapter_id: byKey.get(key).chapter_id, verification_status: STATUS, field_provenance: { chapter_id: STATUS }, metadata_source: meta({ conf: v.conf }), created_at: now, updated_at: now });
    }
  }
  return { chapters, prov };
}
async function req(method, url, body) {
  for (let a = 0; a < 4; a++) {
    try { const r = await fetch(url, { method, headers: { ...H, Prefer: 'return=minimal' }, body: body ? JSON.stringify(body) : undefined }); if (r.ok) return true; const t = await r.text(); if (r.status < 500) throw new Error(`${r.status} ${t.slice(0, 300)}`); } catch (e) { if (/^\d{3} /.test(e.message)) throw e; }
    await sleep(2000 * (a + 1));
  }
  throw new Error('request failed ' + url);
}
const count = async (t) => { const r = await fetch(`${U}/rest/v1/${t}?select=*&metadata_source->>kind=eq.${TAG}`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } }); return r.headers.get('content-range'); };
(async () => {
  if (process.argv.includes('--rollback')) {
    await req('DELETE', `${U}/rest/v1/textbook_chunk_provenance?metadata_source->>kind=eq.${TAG}`);
    await req('DELETE', `${U}/rest/v1/textbook_source_chapters?metadata_source->>kind=eq.${TAG}`);
    console.log('rolled back; remaining', await count('textbook_source_chapters'), await count('textbook_chunk_provenance')); return;
  }
  const { chapters, prov } = build();
  const perBook = {}; for (const c of chapters) perBook[c.source_id] = (perBook[c.source_id] || 0) + 1;
  const staging = path.join(__dirname, '..', 'review', 'tamil-chapter-map-staging.json');
  fs.writeFileSync(staging, JSON.stringify({ tag: TAG, units: chapters.length, chunks: prov.length, perBook, chapters: chapters.map((c) => ({ source_id: c.source_id, unit: c.chapter_number, title: c.chapter_title })) }, null, 1));
  console.log('units', chapters.length, 'chunks', prov.length, perBook);
  if (!process.argv.includes('--apply')) { console.log('dry run; staging at', staging); return; }
  const existing = await count('textbook_source_chapters');
  if (!/\/0$/.test(existing || '')) throw new Error('rows with this tag already exist: ' + existing + ' (run --rollback first)');
  for (let i = 0; i < chapters.length; i += 100) await req('POST', `${U}/rest/v1/textbook_source_chapters`, chapters.slice(i, i + 100));
  for (let i = 0; i < prov.length; i += 250) { await req('POST', `${U}/rest/v1/textbook_chunk_provenance`, prov.slice(i, i + 250)); await sleep(1000); }
  console.log('written; now', await count('textbook_source_chapters'), await count('textbook_chunk_provenance'));
})().catch((e) => { console.error(e.message); process.exit(1); });
