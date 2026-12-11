// Matches the official contents pages (data/pdf-contents.json, parsed from the PDFs) to the mapped units/chapters
// (review/unit-map-v2-report.json) and writes data/pdf-unit-titles.json {source_id: {key: title}}. Read-only.
// - A part is used only if its contents numbering lines up with the units the mapper found in that part (the
//   mapped unit numbers are all present in the contents list, and the list is not much longer).
// - English titles come from the PDF text layer as printed. Tamil PDF text has glyph artefacts, so a Tamil title is
//   used only if it also appears in the book's clean OCR text (compared without spaces/punctuation).
require('dotenv').config({ quiet: true, path: require('node:path').join(__dirname, '../../.env') });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY; const H = { apikey: K, Authorization: `Bearer ${K}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const normT = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9஀-௿]+/g, '');
async function bookText(src) {
  const out = [];
  for (let f = 0; ; f += 500) {
    let j = null;
    for (let a = 0; a < 5 && !j; a++) { try { const r = await fetch(`${U}/rest/v1/textbook_chunks?select=content&source_id=eq.${encodeURIComponent(src)}&order=id`, { headers: { ...H, Range: `${f}-${f + 499}` } }); if (r.ok) j = await r.json(); } catch { /* retry */ } if (!j) await sleep(2000 * (a + 1)); }
    if (!j) throw new Error('fetch ' + src); out.push(...j.map((x) => x.content)); if (j.length < 500) break;
  }
  return normT(out.join(' '));
}
(async () => {
  const pc = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'pdf-contents.json'), 'utf8'));
  const rep = JSON.parse(fs.readFileSync(path.join(__dirname, 'review', 'unit-map-v2-report.json'), 'utf8')).books;
  const out = {}; const summary = [];
  for (const b of rep) {
    const parts = pc[b.source_id]; if (!parts) continue;
    const tamil = b.language === 'tamil' || /tamil-book|tamil-tamil/.test(b.source_id);
    const text = tamil ? await bookText(b.source_id) : null;
    const byPart = new Map(); for (const u of b.units_detail) (byPart.get(u.part) || byPart.set(u.part, []).get(u.part)).push(u.unit);
    let used = 0, rejected = 0, partsUsed = 0;
    for (const [p, units] of byPart) {
      // End-of-book entries ("Case Study", "Model Question Paper", "Practicals", "Glossary") are not units (2026-12-08).
      const list = (parts[p] || []).filter((e) => !/^(case stud|model question|practicals?$|practical (work|part)|appendix|glossary|answers?$|references?$|bibliography|annexure)/i.test(e.title)); if (!list.length) continue;
      const nums = new Set(list.map((e) => e.n));
      if (!units.every((u) => nums.has(u)) || list.length > Math.max(...units) + 2) continue; // numbering does not line up
      partsUsed++;
      for (const e of list) {
        if (!units.includes(e.n)) continue;
        if (tamil && !text.includes(normT(e.title))) { rejected++; continue; }
        (out[b.source_id] = out[b.source_id] || {})[p ? `${p}:${e.n}` : String(e.n)] = e.title; used++;
      }
    }
    summary.push(`${b.source_id.replace('samacheer-', '').padEnd(60)} parts ${partsUsed}/${byPart.size} titles ${used}${rejected ? ' (tamil not matched: ' + rejected + ')' : ''}`);
  }
  fs.writeFileSync(path.join(__dirname, 'data', 'pdf-unit-titles.json'), JSON.stringify(out, null, 1));
  console.log(summary.join('\n'));
  console.log('books with official titles:', Object.keys(out).length, '| titles:', Object.values(out).reduce((a, o) => a + Object.keys(o).length, 0));
})().catch((e) => { console.error(e); process.exit(1); });
