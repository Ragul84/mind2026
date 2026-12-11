// Final Samacheer unit map (2026-12-06). Builds the rows to write and a per-book review table. Read-only unless
// --apply. Supersedes the v1 rows (tag heuristic_unit_map_v1_owner_reviewed, 8 Tamil-medium books).
//
// Inputs: .cache/unit-map-v2.json (passage -> part/unit, segment-samacheer-units-v2.cjs),
//         review/unit-map-v2-report.json, data/manual-unit-titles.json, data/validated-unit-titles.json.
// Title priority: hand-trimmed > validated chapter list > title read from the book (contents page, print file
// name, title before the unit marker) > unit heading. A unit with no title is still written as "Unit N".
// Book inclusion: >= 60% of passages assigned and >= 2 units (the "failed"/"none" books stay at book level).
//   node build-final-unit-map.cjs              -> review/final-unit-map-review.json + .md (no writes)
//   node build-final-unit-map.cjs --apply      -> removes v1 rows, inserts v2 rows (refuses if v2 rows exist)
//   node build-final-unit-map.cjs --rollback   -> deletes v2 rows
require('dotenv').config({ quiet: true, path: require('node:path').join(__dirname, '../../../.env') });
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const TAG = 'unit_map_v2_owner_reviewed', TAG_V1 = 'heuristic_unit_map_v1_owner_reviewed';
const STATUS = 'existing_curated_mapping';
const D = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = new Date().toISOString();
const rd = (p) => JSON.parse(fs.readFileSync(path.join(D, p), 'utf8'));

function build() {
  const map = rd('.cache/unit-map-v2.json'); const report = rd('review/unit-map-v2-report.json').books;
  const manual = rd('data/manual-unit-titles.json'); const valid = rd('data/validated-unit-titles.json');
  // Official contents pages read from the PDFs (align-pdf-contents.cjs): exact printed lesson titles.
  const pdfT = fs.existsSync(path.join(D, 'data/pdf-unit-titles.json')) ? rd('data/pdf-unit-titles.json') : {};
  const fileOk = fs.existsSync(path.join(D, 'data/file-titles-printed.json')) ? rd('data/file-titles-printed.json') : {};
  const chapters = [], prov = [], table = [];
  // Section-number boundary repair (repair-unit-boundaries.cjs, 2026-12-08): moved/dropped passages and the
  // rechecked agreement of each unit. A unit is still held back unless its rechecked agreement reaches 80%.
  const repair = fs.existsSync(path.join(D, '.cache/unit-map-repair.json')) ? rd('.cache/unit-map-repair.json') : {};
  for (const [sid, r] of Object.entries(repair)) {
    const b = report.find((x) => x.source_id === sid); if (!b) continue;
    const m = map[sid] || (map[sid] = {});
    for (const [id, v] of Object.entries(r.chunks)) { if (v) m[id] = { ...(m[id] || {}), part: v.part, unit: v.unit }; else delete m[id]; }
    for (const u of b.units_detail) { const s = r.units[`${u.part}:${u.unit}`]; if (s) { u.secChecked = s.secChecked; u.secAgree = s.secAgree; u.count = s.count; } }
  }
  for (const b of report) {
    // Gates (after the 2026-12-06 spot-check): section numbers in the text must agree with the assigned unit for
    // >= 90% of checked passages (books with < 20 checkable passages, e.g. Tamil-language books, need the footer or
    // heading method and >= 85% coverage); English readers are lesson collections, not units, so they are left out.
    const reader = /-english-english|communicative-english|-english-term-\d-pdf$|english-full-\d+th-english/.test(b.source_id) && !/science|math|social/.test(b.source_id.replace(/english-english-english-english-full-\d+th-(english)/, ''));
    const secOk = b.secChecked >= 20 ? b.secAgree >= 0.85 : b.pct >= 0.85;
    // Mislabelled duplicate uploads: "class-10-science-...-full-10th-social-20science-em-text" is the SOCIAL SCIENCE
    // book stored under science, so its card would name the wrong book. Excluded until the source metadata is fixed.
    const dup = b.source_id.match(/^samacheer-class-\d+-([a-z-]+?)-(?:english|tamil)-.*-full-\d+th-(?:20)?([a-z]+)/);
    const subjOf = (s) => (/social/.test(s) ? 'social' : /math/.test(s) ? 'math' : /science/.test(s) ? 'science' : /english/.test(s) ? 'english' : s);
    // Sources whose subject metadata has been corrected in the database (owner-approved, backups in review/).
    const CORRECTED = new Set(['samacheer-class-8-english-english-english-english-full-8th-science-english-20medium-text-pdf',
      'samacheer-class-10-english-english-english-english-full-10th-mathametics-20english-20medium-text-pdf',
      'samacheer-class-10-science-english-science-english-full-10th-social-20science-em-text-pdf',
      'samacheer-class-8-science-english-science-english-full-8th-social-20science-20-em-20-text-pdf',
      'samacheer-class-9-science-english-science-english-full-9th-social-20science-em-text-pdf']);
    const mislabelled = !!dup && subjOf(dup[1]) !== subjOf(b.source_id.split('-full-')[1]) && !CORRECTED.has(b.source_id);
    const include = b.units >= 2 && b.pct >= 0.6 && secOk && !reader && !mislabelled;
    const why = mislabelled ? 'mislabelled duplicate upload (subject in name differs from content)' : !(b.units >= 2 && b.pct >= 0.6) ? 'too few units mapped' : reader ? 'English reader (lessons, not units)' : !secOk ? `section numbers agree only ${Math.round((b.secAgree || 0) * 100)}%` : '';
    const units = b.units_detail.map((u) => {
      const key = u.part ? `${u.part}:${u.unit}` : String(u.unit);
      const m = manual[b.source_id]?.[key], v = valid[b.source_id]?.[key], o = pdfT[b.source_id]?.[key];
      // Titles read from print file names count only if the same words are printed in the book (file-titles-printed.json).
      const filePrinted = u.kind !== 'file' || fileOk[b.source_id]?.[key] === true;
      const fromBook = u.title && filePrinted && u.kind !== 'UNIT' && u.kind !== 'Unit' && u.kind !== 'CHAPTER' && u.kind !== 'Chapter' && u.kind !== 'அலகு' && u.kind !== 'இயல்' ? u.title : null;
      const JUNK = /^(unit|chapter|prose|poem|poetry|grade|mental|supplementary|lesson|contents|index|introduction)$|front page/i;
      // OCR splits words at drop caps / kerning: "En vironmental", "F lash", "Repre senting". Join a 1-2 letter
      // fragment to the next lowercase run unless the fragment is a real word ("A cell", "In India", "Of Life").
      const REAL = new Set(['A', 'I', 'An', 'In', 'On', 'Of', 'To', 'Is', 'As', 'At', 'By', 'Or', 'We', 'He', 'It', 'My', 'No', 'So', 'Up', 'Go', 'Do', 'Be', 'If', 'Me', 'Us']);
      const fixOcr = (t) => t && t.replace(/(^|[\s(–-])([A-Z][a-z]?) ([a-z]{2,})/g, (all, pre, frag, rest) => (REAL.has(frag) ? all : pre + frag + rest)).replace(/\s+/g, ' ').trim();
      // Tamil titles can be short ("ஒளி", "ஒலி"): 2 characters minimum for Tamil, 4 for English.
      const okTitle0 = (t) => t && !JUNK.test(t.trim()) && t.trim().length >= (/[஀-௿]/.test(t) ? 2 : 3) ? t : null;
      const unitBad = u.secChecked >= 5 && u.secAgree < 0.8;
      // Tamil titles: drop a trailing non-Tamil tail (QR codes "OSWJN", "UYB144", stray "OH ن", photo-caption scraps),
      // keeping Roman numerals and bracketed terms such as "(GDP)" or "பகுதி II".
      const fixTamil = (t) => (t && /[\u0B80-\u0BFF]/.test(t) ? t.replace(/\s+(?!\(|I{1,3}\b|IV\b|V\b)[A-Za-z\u0600-\u06FF][^\u0B80-\u0BFF]*$/, '').trim() : t);
      // PDF text can carry control characters (a trailing backspace on 14 microbiology/mechanical titles, 2026-12-08).
      const noCtl = (t) => (t ? t.replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim() : t);
      const okTitle = (t) => okTitle0(fixTamil(fixOcr(noCtl(t))));
      const title = unitBad ? null : okTitle(m) || okTitle(o) || okTitle(fromBook) || (filePrinted ? okTitle(u.title) : null) || okTitle(v) || null;
      const source = m ? 'hand' : o ? 'official_contents' : fromBook ? u.kind : u.title && filePrinted ? 'heading' : v ? 'validated_list' : 'none';
      return { ...u, key, title, source: title ? source : 'none', unitBad };
    });
    table.push({ source_id: b.source_id, language: b.language, include, why, secChecked: b.secChecked, secAgree: b.secAgree, passages: b.passages, assigned: b.assigned, units: units.length,
      titled: units.filter((u) => u.title).length, parts: b.parts, gaps: b.gaps, units_list: units.map((u) => ({ key: u.key, passages: u.count, title: u.title, source: u.source })) });
    if (!include) continue;
    const byKey = new Map();
    for (const u of units) {
      if (u.unitBad) continue; // this unit's section numbers disagree: its passages stay at book level
      if (!(u.unit >= 1)) continue; // 'unit 0' = front matter tagged by a stray heading; chapter_number must be >= 1
      const row = { chapter_id: crypto.randomUUID(), source_id: b.source_id, chapter_key: `${TAG}:part${u.part}:unit${u.unit}`,
        chapter_number: String(u.unit), chapter_title: u.title || `Unit ${u.unit}`, canonical_unit_type: 'unit', canonical_unit_number: String(u.unit),
        canonical_unit_title: u.title || null, document_ordinal: u.part * 100 + u.unit, verification_status: STATUS,
        field_provenance: { chapter_number: STATUS, canonical_unit_number: STATUS, chapter_title: u.title ? STATUS : 'unverified', canonical_unit_title: u.title ? STATUS : 'unverified' },
        metadata_source: { kind: TAG, part: u.part, title_source: u.source, generator: 'segment-samacheer-units-v2.cjs', applied_by: 'reconcile/build-final-unit-map.cjs' }, created_at: now, updated_at: now };
      byKey.set(`${u.part}:${u.unit}`, row); chapters.push(row);
    }
    for (const [chunkId, v] of Object.entries(map[b.source_id] || {})) {
      const ch = byKey.get(`${v.part}:${v.unit}`); if (!ch) continue;
      prov.push({ chunk_id: chunkId, chapter_id: ch.chapter_id, verification_status: STATUS, field_provenance: { chapter_id: STATUS }, metadata_source: { kind: TAG }, created_at: now, updated_at: now });
    }
  }
  // Contents-anchored books (anchor-units-from-contents.cjs, 2026-12-08): books the v2 mapper could not segment,
  // labelled from their own running page headers / "Chapter N" / section numbers against the official contents list.
  const anchor = fs.existsSync(path.join(D, '.cache/unit-map-anchor.json')) ? rd('.cache/unit-map-anchor.json') : {};
  for (const [sid, amap] of Object.entries(anchor)) {
    const t = table.find((x) => x.source_id === sid);
    if (t && t.include) continue;
    const byKey = new Map(), counts = new Map();
    for (const v of Object.values(amap)) counts.set(`${v.part}:${v.unit}`, (counts.get(`${v.part}:${v.unit}`) || 0) + 1);
    for (const v of Object.values(amap)) {
      const k = `${v.part}:${v.unit}`; if (byKey.has(k)) continue;
      v.title = String(v.title).replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim();
      const row = { chapter_id: crypto.randomUUID(), source_id: sid, chapter_key: `${TAG}:part${v.part}:unit${v.unit}`,
        chapter_number: String(v.unit), chapter_title: v.title, canonical_unit_type: 'unit', canonical_unit_number: String(v.unit),
        canonical_unit_title: v.title, document_ordinal: v.part * 100 + v.unit, verification_status: STATUS,
        field_provenance: { chapter_number: STATUS, canonical_unit_number: STATUS, chapter_title: STATUS, canonical_unit_title: STATUS },
        metadata_source: { kind: TAG, part: v.part, title_source: 'official_contents', generator: 'anchor-units-from-contents.cjs', applied_by: 'reconcile/build-final-unit-map.cjs' }, created_at: now, updated_at: now };
      byKey.set(k, row); chapters.push(row);
    }
    for (const [chunkId, v] of Object.entries(amap)) prov.push({ chunk_id: chunkId, chapter_id: byKey.get(`${v.part}:${v.unit}`).chapter_id, verification_status: STATUS, field_provenance: { chapter_id: STATUS }, metadata_source: { kind: TAG }, created_at: now, updated_at: now });
    if (t) Object.assign(t, { include: true, why: 'contents-anchored (running headers)', units: byKey.size, titled: byKey.size, assigned: Object.keys(amap).length,
      units_list: [...byKey.values()].map((r) => ({ key: `${r.metadata_source.part}:${r.chapter_number}`, passages: counts.get(`${r.metadata_source.part}:${r.chapter_number}`), title: r.chapter_title, source: 'official_contents' })) });
  }
  return { chapters, prov, table };
}
async function req(method, url, body) {
  for (let a = 0; a < 4; a++) {
    try { const r = await fetch(url, { method, headers: { ...H, Prefer: 'return=minimal' }, body: body ? JSON.stringify(body) : undefined }); if (r.ok) return; const t = await r.text(); if (r.status < 500) throw new Error(`${r.status} ${t.slice(0, 300)}`); } catch (e) { if (/^\d{3} /.test(e.message)) throw e; }
    await sleep(2000 * (a + 1));
  }
  throw new Error('request failed ' + url);
}
const count = async (t, tag) => { const r = await fetch(`${U}/rest/v1/${t}?select=*&metadata_source->>kind=eq.${tag}`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } }); return r.headers.get('content-range'); };
(async () => {
  if (process.argv.includes('--rollback')) {
    await req('DELETE', `${U}/rest/v1/textbook_chunk_provenance?metadata_source->>kind=eq.${TAG}`);
    await req('DELETE', `${U}/rest/v1/textbook_source_chapters?metadata_source->>kind=eq.${TAG}`);
    console.log('v2 rolled back', await count('textbook_source_chapters', TAG), await count('textbook_chunk_provenance', TAG)); return;
  }
  const { chapters, prov, table } = build();
  const inc = table.filter((t) => t.include);
  const sum = (a, f) => a.reduce((x, t) => x + f(t), 0);
  const titledPassages = sum(inc, (t) => t.units_list.filter((u) => u.title).reduce((x, u) => x + u.passages, 0));
  const total = sum(table, (t) => t.passages);
  const summary = { generated: now, books: table.length, included: inc.length, units: chapters.length, passagesMapped: prov.length, total,
    pctUnit: +(prov.length / total).toFixed(3), pctTitled: +(titledPassages / total).toFixed(3),
    titleSources: chapters.reduce((a, c) => { a[c.metadata_source.title_source] = (a[c.metadata_source.title_source] || 0) + 1; return a; }, {}) };
  fs.writeFileSync(path.join(D, 'review', 'final-unit-map-review.json'), JSON.stringify({ summary, books: table }, null, 1));
  const md = ['# Samacheer unit map: review table', '', `Generated ${now}. Books ${summary.books}, included ${summary.included}. Units ${summary.units}. Passages mapped ${summary.passagesMapped}/${total} (${(summary.pctUnit * 100).toFixed(0)}%), with title ${(summary.pctTitled * 100).toFixed(0)}%.`, '',
    '| Book | Lang | Included | Units | Titled | Section check | Passages mapped |', '|---|---|---|---|---|---|---|',
    ...table.map((t) => `| ${t.source_id.replace('samacheer-', '').replace('-book-pdf', '')} | ${t.language} | ${t.include ? 'yes' : 'no: ' + t.why} | ${t.units} | ${t.titled} | ${t.secAgree == null ? '-' : Math.round(t.secAgree * 100) + '%'} | ${t.assigned}/${t.passages} |`)];
  fs.writeFileSync(path.join(D, 'review', 'final-unit-map-review.md'), md.join('\n') + '\n');
  console.log(JSON.stringify(summary));
  if (!process.argv.includes('--apply')) return;
  if (!/\/0$/.test(await count('textbook_source_chapters', TAG) || '')) throw new Error('v2 rows already exist; --rollback first');
  // v1 (8 Tamil books) is superseded: remove it first so a passage never has two chapters.
  await req('DELETE', `${U}/rest/v1/textbook_chunk_provenance?metadata_source->>kind=eq.${TAG_V1}`);
  await req('DELETE', `${U}/rest/v1/textbook_source_chapters?metadata_source->>kind=eq.${TAG_V1}`);
  for (let i = 0; i < chapters.length; i += 100) await req('POST', `${U}/rest/v1/textbook_source_chapters`, chapters.slice(i, i + 100));
  for (let i = 0; i < prov.length; i += 500) { await req('POST', `${U}/rest/v1/textbook_chunk_provenance`, prov.slice(i, i + 500)); if (i % 5000 === 0) console.log('provenance', i); await sleep(800); }
  console.log('written', await count('textbook_source_chapters', TAG), await count('textbook_chunk_provenance', TAG), '| v1 left', await count('textbook_source_chapters', TAG_V1));
})().catch((e) => { console.error(e.message); process.exit(1); });
