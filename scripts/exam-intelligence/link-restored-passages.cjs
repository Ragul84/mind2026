// Link restored Samacheer passages (ids :9001+, write-missing-passages.cjs) to their unit, 2026-12-08.
//   node link-restored-passages.cjs --fetch <work.json>    read-only: passages + unit links for the books involved
//   node link-restored-passages.cjs <links.json>           dry run of the links place-restored-passages.py proposed
//   node link-restored-passages.cjs <links.json> --apply   write them (own tag, so the unit-map rebuild never touches them)
//   node link-restored-passages.cjs --rollback             delete every link with this tag
// NOTE: a rebuild of the unit map (build-final-unit-map.cjs) recreates unit rows with new ids; rerun this afterwards.
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env'), quiet: true });
const fs = require('fs');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const TAG = 'restored_passage_unit_link_2026_12_08';
const UNIT_TAG = 'unit_map_v2_owner_reviewed';
const STATUS = 'existing_curated_mapping';
const args = process.argv.slice(2);
const getAll = async (q) => {
  const out = []; let from = 0;
  for (;;) {
    let r; for (let a = 0; ; a++) { try { r = await fetch(`${U}/rest/v1/${q}`, { headers: { ...H, Range: `${from}-${from + 999}` } }); break; } catch (e) { if (a > 4) throw new Error(`${e.message}: ${q.slice(0, 120)}`); await new Promise((s) => setTimeout(s, 2000 * (a + 1))); } }
    const d = await r.json(); if (!Array.isArray(d)) throw new Error(JSON.stringify(d));
    out.push(...d); from += d.length; if (d.length < 1000) return out;
  }
};
const count = async (q) => (await fetch(`${U}/rest/v1/${q}`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } })).headers.get('content-range');

(async () => {
  if (args[0] === '--rollback') {
    const r = await fetch(`${U}/rest/v1/textbook_chunk_provenance?metadata_source->>kind=eq.${TAG}`, { method: 'DELETE', headers: H });
    if (!r.ok) throw new Error(await r.text());
    console.log('left', await count(`textbook_chunk_provenance?metadata_source->>kind=eq.${TAG}&select=chunk_id`));
    return;
  }
  if (args[0] === '--fetch') {
    const restored = JSON.parse(fs.readFileSync(require('path').join(__dirname, 'review', 'inserted-missing-passages-samacheer-2026-12-08.json'), 'utf8'));
    const sources = [...new Set(restored.map((id) => id.replace(/:\d+$/, '')))];
    const work = {};
    for (const s of sources) {
      const chapters = await getAll(`textbook_source_chapters?source_id=eq.${encodeURIComponent(s)}&metadata_source->>kind=eq.${UNIT_TAG}&select=chapter_id,chapter_title`);
      if (!chapters.length) continue;
      const chunks = await getAll(`textbook_chunks?source_id=eq.${encodeURIComponent(s)}&select=id,content&order=id`);
      const prov = [];
      const ids = chunks.map((c) => c.id);
      for (let i = 0; i < ids.length; i += 60) {
        const part = ids.slice(i, i + 60).map((x) => `"${x}"`).join(',');
        prov.push(...await getAll(`textbook_chunk_provenance?chunk_id=in.(${encodeURIComponent(part)})&metadata_source->>kind=eq.${UNIT_TAG}&select=chunk_id,chapter_id`));
      }
      const unitOf = Object.fromEntries(prov.map((p) => [p.chunk_id, p.chapter_id]));
      work[s] = { pdf: null, chunks: chunks.map((c) => ({ id: c.id, content: c.content, chapter_id: unitOf[c.id] || null, restored: /:9\d{3}$/.test(c.id) })) };
    }
    const map = JSON.parse(fs.readFileSync(args[2], 'utf8'));
    for (const s of Object.keys(work)) work[s].pdf = map[s] || null;
    fs.writeFileSync(args[1], JSON.stringify(work));
    console.log('books with units', Object.keys(work).length, 'of', sources.length);
    return;
  }
  const links = JSON.parse(fs.readFileSync(args[0], 'utf8'));
  console.log('links proposed', links.length);
  if (!args.includes('--apply')) return;
  const now = new Date().toISOString();
  const rows = links.map((l) => ({ chunk_id: l.chunk_id, chapter_id: l.chapter_id, verification_status: STATUS, field_provenance: { chapter_id: STATUS }, metadata_source: { kind: TAG, method: args.includes('--reviewed') ? 'read and judged by Claude between the two neighbouring units (2026-12-09)' : 'pdf position between two passages of the same unit' }, created_at: now, updated_at: now }));
  for (let i = 0; i < rows.length; i += 200) {
    const r = await fetch(`${U}/rest/v1/textbook_chunk_provenance`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200)) });
    if (!r.ok) throw new Error(`${i}: ${await r.text()}`);
  }
  console.log('written', await count(`textbook_chunk_provenance?metadata_source->>kind=eq.${TAG}&select=chunk_id`));
})().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
