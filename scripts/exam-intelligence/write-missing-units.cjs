// Chapters missing from the Samacheer unit map (2026-12-11): Class 11 Mechanical ch 6-8 + practicals, Class 12
// Economics ch 4 and 12, Class 8 Civics, Class 12 Home Science practicals, Class 12 Communicative English appendix,
// Class 6 Term 1 (Measurements, Health, Computer + the social science half). Spec: data/missing-units-2026-12-11.json;
// passages placed by place-missing-units.py (only passages with no unit). Own tag; rebuilds of the v2 map leave it alone.
//   node write-missing-units.cjs <links.json> [--apply]   |   node write-missing-units.cjs --rollback
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env'), quiet: true });
const fs = require('fs'), crypto = require('crypto');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const TAG = 'missing_units_2026_12_11', STATUS = 'existing_curated_mapping';
const S = require('./data/missing-units-2026-12-11.json');
const count = async (t) => (await fetch(`${U}/rest/v1/${t}?metadata_source->>kind=eq.${TAG}&select=*`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } })).headers.get('content-range');
const del = async (t) => { const r = await fetch(`${U}/rest/v1/${t}?metadata_source->>kind=eq.${TAG}`, { method: 'DELETE', headers: H }); if (!r.ok) throw new Error(t + ' ' + await r.text()); };
(async () => {
  const args = process.argv.slice(2);
  if (args[0] === '--rollback') { await del('textbook_chunk_provenance'); await del('textbook_source_chapters'); console.log('left', await count('textbook_chunk_provenance'), await count('textbook_source_chapters')); return; }
  const links = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  const have = new Set();
  for (let i = 0; i < links.length; i += 80) (await (await fetch(`${U}/rest/v1/textbook_chunk_provenance?chunk_id=in.(${encodeURIComponent(links.slice(i, i + 80).map((l) => `"${l.chunk_id}"`).join(','))})&select=chunk_id`, { headers: H })).json()).forEach((e) => have.add(e.chunk_id));
  const todo = links.filter((l) => !have.has(l.chunk_id));
  const now = new Date().toISOString(), chapters = [], chId = {};
  for (const [s, units] of Object.entries(S)) units.forEach(([num, title], k) => {
    const id = crypto.randomUUID(); chId[`${s}|${k}`] = id;
    chapters.push({ chapter_id: id, source_id: s, chapter_key: `${TAG}:${num}`, chapter_number: String(num), chapter_title: title,
      verification_status: STATUS, field_provenance: { chapter_title: STATUS, chapter_number: STATUS, canonical_unit_title: STATUS, canonical_unit_number: STATUS },
      metadata_source: { kind: TAG, title_source: 'official_contents', generator: 'place-missing-units.py' }, document_ordinal: 900 + k,
      canonical_unit_type: 'unit', canonical_unit_number: String(num), canonical_unit_title: title, created_at: now, updated_at: now });
  });
  const rows = todo.map((l) => ({ chunk_id: l.chunk_id, chapter_id: chId[`${l.source_id}|${l.unit}`], verification_status: STATUS, field_provenance: { chapter_id: STATUS },
    metadata_source: { kind: TAG, method: 'pdf page inside the chapter page range of the official contents' }, created_at: now, updated_at: now }));
  console.log(`units ${chapters.length}, passage links ${rows.length} (restored ${rows.filter((r) => /:9\d{3}$/.test(r.chunk_id)).length}), already linked ${links.length - todo.length}`);
  if (!args.includes('--apply')) return;
  { const r = await fetch(`${U}/rest/v1/textbook_source_chapters`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(chapters) }); if (!r.ok) throw new Error('chapters ' + await r.text()); }
  for (let i = 0; i < rows.length; i += 200) { const r = await fetch(`${U}/rest/v1/textbook_chunk_provenance`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200)) }); if (!r.ok) throw new Error('links ' + await r.text()); }
  console.log('written', await count('textbook_source_chapters'), await count('textbook_chunk_provenance'));
})().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
