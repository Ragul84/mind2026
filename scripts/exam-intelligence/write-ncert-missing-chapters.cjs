// Chapter records for NCERT chapter PDFs that have none (2026-12-08). One row per chapter PDF, like the existing
// official rows (NCERT sources are one chapter each, so no passage links are needed). Number from the file name
// (chapter-NN), title from data/ncert-missing-titles-final.json: only titles whose words are printed on the PDF's
// first pages; otherwise the title stays empty (cards show "Chapter N").
// Modes: (none) dry run | --apply | --rollback. Every row is tagged metadata_source.kind = TAG for an exact rollback.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env'), quiet: true });
const crypto = require('crypto');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const TAG = 'ncert_chapter_pdf_title_2026_12_08';
const titles = require('./data/ncert-missing-titles-final.json');
(async () => {
  const count = async () => (await fetch(`${U}/rest/v1/textbook_source_chapters?metadata_source->>kind=eq.${TAG}&select=chapter_id`, { headers: { ...H, Range: '0-0', Prefer: 'count=exact' } })).headers.get('content-range');
  if (process.argv.includes('--rollback')) {
    const r = await fetch(`${U}/rest/v1/textbook_source_chapters?metadata_source->>kind=eq.${TAG}`, { method: 'DELETE', headers: H });
    console.log('rollback', r.status, 'left', await count()); return;
  }
  // Never add a second row to a source that has one by now.
  const ids = Object.keys(titles);
  const have = new Set();
  for (let i = 0; i < ids.length; i += 50) {
    const j = await (await fetch(`${U}/rest/v1/textbook_source_chapters?source_id=in.(${ids.slice(i, i + 50).join(',')})&select=source_id`, { headers: H })).json();
    j.forEach((x) => have.add(x.source_id));
  }
  const now = new Date().toISOString();
  const rows = ids.filter((sid) => !have.has(sid)).map((sid) => {
    const n = String(+sid.match(/-chapter-(\d+)-pdf$/)[1]); const t = titles[sid];
    const lvl = t.title ? 'existing_curated_mapping' : 'unverified';
    return { chapter_id: crypto.randomUUID(), source_id: sid, chapter_key: 'ncert-chapter-pdf', chapter_number: n, chapter_title: t.title || `Chapter ${n}`,
      canonical_unit_type: 'chapter', canonical_unit_number: n, canonical_unit_title: t.title || null, document_ordinal: +n,
      pdf_printed_unit_type: 'chapter', pdf_printed_unit_number: n, verification_status: 'existing_curated_mapping',
      field_provenance: { chapter_number: 'existing_curated_mapping', canonical_unit_number: 'existing_curated_mapping', chapter_title: lvl, canonical_unit_title: lvl },
      metadata_source: { kind: TAG, number_source: 'chapter PDF file name (chapter-NN)', title_source: t.title ? (t.method === 'hand' ? 'hand, checked against PDF text' : 'PDF largest-font text, checked against PDF text') : 'none', generator: 'write-ncert-missing-chapters.cjs' },
      created_at: now, updated_at: now };
  });
  console.log('to write', rows.length, '| titled', rows.filter((r) => r.canonical_unit_title).length, '| already had a row', have.size);
  if (!process.argv.includes('--apply')) { rows.slice(0, 5).forEach((r) => console.log(' ', r.source_id, r.chapter_number, r.chapter_title)); return; }
  for (let i = 0; i < rows.length; i += 50) {
    const r = await fetch(`${U}/rest/v1/textbook_source_chapters`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(rows.slice(i, i + 50)) });
    if (!r.ok) { console.log('insert failed', r.status, (await r.text()).slice(0, 300)); return; }
  }
  console.log('written', await count());
})();
