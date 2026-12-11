// Checks candidate unit titles (data/external-unit-titles.json, from third-party guide sites) against the
// book's own text before they can be used. Read-only.
// A title is accepted for unit u only if its key words occur in a larger share of unit u's passages than in any
// other unit of the same book, and in at least 15% of them. That catches wrong titles and numbering that is off
// by one, e.g. a guide following a different edition.
// Output: data/validated-unit-titles.json ({source_id: {unit: title}}), review/external-titles-validation.json.
require('dotenv').config({ quiet: true, path: require('node:path').join(__dirname, '../../.env') });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY; const H = { apikey: K, Authorization: `Bearer ${K}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STOP = new Set('and the of its with from into for introduction applications application theory methods method basic two three dimensional analytical part around our world'.split(' '));
const keyWords = (t) => [...new Set((String(t).toLowerCase().match(/[a-z]{4,}|[஀-௿]{4,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, Math.max(4, Math.ceil(w.length * 0.7)))))];

const normT = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9஀-௿]+/g, '');
async function rowsOf(src) {
  const out = [];
  for (let f = 0; ; f += 500) {
    let j = null;
    for (let a = 0; a < 5 && !j; a++) { try { const r = await fetch(`${U}/rest/v1/textbook_chunks?select=id,content&source_id=eq.${encodeURIComponent(src)}&order=id`, { headers: { ...H, Range: `${f}-${f + 499}` } }); if (r.ok) j = await r.json(); } catch { /* retry */ } if (!j) await sleep(2000 * (a + 1)); }
    if (!j) throw new Error('fetch ' + src); out.push(...j); if (j.length < 500) break;
  }
  return out;
}
(async () => {
  const ext = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'external-unit-titles.json'), 'utf8'));
  const map = JSON.parse(fs.readFileSync(path.join(__dirname, '.cache', 'unit-map-v2.json'), 'utf8'));
  const outFile = path.join(__dirname, 'data', 'validated-unit-titles.json');
  const accepted = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
  const report = {};
  for (const [src, titles] of Object.entries(ext)) {
    if (src.startsWith('_')) continue;
    const m = map[src] || {};
    const rows = await rowsOf(src);
    const byUnit = new Map();
    // keys are 'unit' (part 0) or 'part:unit' for multi-part books
    for (const r of rows) { const v = m[r.id]; if (!v) continue; const key = v.part ? `${v.part}:${v.unit}` : String(v.unit); (byUnit.get(key) || byUnit.set(key, []).get(key)).push(String(r.content).toLowerCase()); }
    const bookNorm = normT(rows.map((r) => String(r.content).replace(/\S*\.indd\b/g, ' ')).join(' '));
    report[src] = {};
    for (const [u, title] of Object.entries(titles)) {
      const unit = u; const kw = keyWords(title);
      if (!byUnit.has(unit) || !kw.length) { report[src][u] = { title, verdict: byUnit.has(unit) ? 'no_keywords' : 'unit_not_found' }; continue; }
      const share = new Map([...byUnit].map(([uu, texts]) => [uu, texts.filter((t) => kw.some((k) => t.includes(k))).length / texts.length]));
      const mine = share.get(unit); const best = Math.max(...share.values());
      const bestUnit = [...share].find(([, s]) => s === best)[0];
      // Verbatim rule (owner, 2026-12-06: "exact correct chapters"): the title must also be printed in this book's
      // own text (contents page, title page or running header), compared without spaces/punctuation so OCR splits
      // like "En vironmental" still match. Guide sites only help find the title; the book is the authority.
      const printed = bookNorm.includes(normT(title));
      const ok = mine >= 0.15 && mine === best && printed;
      report[src][u] = { title, verdict: ok ? 'accepted' : !printed && mine >= 0.15 && mine === best ? 'not_printed_in_book' : 'rejected', share: +mine.toFixed(2), bestUnit, bestShare: +best.toFixed(2), printed };
      if (ok) (accepted[src] = accepted[src] || {})[u] = title;
    }
    const r = Object.values(report[src]);
    console.log(src.replace('samacheer-', '').padEnd(50), 'accepted', r.filter((x) => x.verdict === 'accepted').length, '/', r.length, r.filter((x) => x.verdict !== 'accepted').map((x) => `${x.title}:${x.verdict}${x.bestUnit ? '(best ' + x.bestUnit + ')' : ''}`).join('; '));
  }
  // Titles the mapper read from print FILE NAMES ("XII U4-D-Block-Jerald Folder.indd") are not printed text either:
  // keep one only if it also appears in the book's own text outside the .indd file names.
  const rep = JSON.parse(fs.readFileSync(path.join(__dirname, 'review', 'unit-map-v2-report.json'), 'utf8')).books;
  const fileOk = {};
  for (const b of rep) {
    const fileUnits = b.units_detail.filter((u) => u.kind === 'file' && u.title); if (!fileUnits.length) continue;
    const rows = await rowsOf(b.source_id);
    const bookNorm = normT(rows.map((r) => String(r.content).replace(/\S*\.indd\b/g, ' ')).join(' '));
    fileOk[b.source_id] = {};
    for (const u of fileUnits) fileOk[b.source_id][u.part ? `${u.part}:${u.unit}` : String(u.unit)] = bookNorm.includes(normT(u.title));
  }
  fs.writeFileSync(path.join(__dirname, 'data', 'file-titles-printed.json'), JSON.stringify(fileOk, null, 1));
  const fv = Object.values(fileOk).flatMap((o) => Object.values(o));
  console.log('file-name titles printed in the book:', fv.filter(Boolean).length, '/', fv.length);
  fs.writeFileSync(outFile, JSON.stringify(accepted, null, 1));
  fs.writeFileSync(path.join(__dirname, 'review', 'external-titles-validation.json'), JSON.stringify(report, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
