// Units for the 8 Samacheer books that had no unit map (2026-12-11): 6th/7th English term readers, 8th English, 8th Science.
// Lessons from each book's own contents page (data/unmapped-book-lessons.json); passages placed by place-unmapped-books.py.
// Own tag, so build-final-unit-map.cjs (which rolls back only unit_map_v2_owner_reviewed) never touches these rows.
//   node write-unmapped-book-units.cjs <links.json>            dry run
//   node write-unmapped-book-units.cjs <links.json> --apply    write units + passage links
//   node write-unmapped-book-units.cjs --rollback              delete every row with this tag
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env'), quiet: true });
const fs = require('fs'), crypto = require('crypto');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const TAG = 'unmapped_book_units_2026_12_11', STATUS = 'existing_curated_mapping';
const L = require('./data/unmapped-book-lessons.json');
const count = async (t) => (await fetch(`${U}/rest/v1/${t}?metadata_source->>kind=eq.${TAG}&select=*`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } })).headers.get('content-range');
const del = async (t) => { const r = await fetch(`${U}/rest/v1/${t}?metadata_source->>kind=eq.${TAG}`, { method: 'DELETE', headers: H }); if (!r.ok) throw new Error(t + ' ' + await r.text()); };
(async () => {
  const args = process.argv.slice(2);
  if (args[0] === '--rollback') { await del('textbook_chunk_provenance'); await del('textbook_source_chapters'); console.log('left', await count('textbook_chunk_provenance'), await count('textbook_source_chapters')); return; }
  const links = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  const ids = links.map((l) => `"${l.chunk_id}"`);
  const existing = [];
  for (let i = 0; i < ids.length; i += 80) existing.push(...await (await fetch(`${U}/rest/v1/textbook_chunk_provenance?chunk_id=in.(${encodeURIComponent(ids.slice(i, i + 80).join(','))})&select=chunk_id`, { headers: H })).json());
  const have = new Set(existing.map((e) => e.chunk_id));
  const todo = links.filter((l) => !have.has(l.chunk_id));
  const now = new Date().toISOString();
  const chapters = [], chId = {};
  for (const [s, book] of Object.entries(L)) book.lessons.forEach(([unit, kind, title], k) => {
    const id = crypto.randomUUID(); chId[`${s}|${k}`] = id;
    const name = kind ? `${kind}: ${title}` : title;
    chapters.push({ chapter_id: id, source_id: s, chapter_key: `${TAG}:unit${unit}:${k}`, chapter_number: String(unit), chapter_title: name,
      verification_status: STATUS, field_provenance: { chapter_title: STATUS, chapter_number: STATUS, canonical_unit_title: STATUS, canonical_unit_number: STATUS },
      metadata_source: { kind: TAG, title_source: 'official_contents', generator: 'place-unmapped-books.py' }, document_ordinal: k + 1,
      canonical_unit_type: 'unit', canonical_unit_number: String(unit), canonical_unit_title: name, created_at: now, updated_at: now });
  });
  const rows = todo.map((l) => ({ chunk_id: l.chunk_id, chapter_id: chId[`${l.source_id}|${l.lesson}`], verification_status: STATUS, field_provenance: { chapter_id: STATUS },
    metadata_source: { kind: TAG, method: 'pdf page against the official contents page numbers' }, created_at: now, updated_at: now }));
  const restored = rows.filter((r) => /:9\d{3}$/.test(r.chunk_id)).length;
  console.log(`units ${chapters.length}, passage links ${rows.length} (restored ${restored}), skipped (already linked) ${links.length - todo.length}`);
  if (!args.includes('--apply')) return;
  for (let i = 0; i < chapters.length; i += 100) { const r = await fetch(`${U}/rest/v1/textbook_source_chapters`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(chapters.slice(i, i + 100)) }); if (!r.ok) throw new Error('chapters ' + await r.text()); }
  for (let i = 0; i < rows.length; i += 200) { const r = await fetch(`${U}/rest/v1/textbook_chunk_provenance`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200)) }); if (!r.ok) throw new Error('links ' + await r.text()); }
  console.log('written', await count('textbook_source_chapters'), await count('textbook_chunk_provenance'));
})().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
