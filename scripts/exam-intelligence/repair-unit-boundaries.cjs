// Repair pass (2026-12-08) for units whose passages carry another unit's section numbers ("unitBad" in the final
// build: >= 5 numbered passages, < 80% agree). Read-only on the database. For every book with such a unit:
//  - a numbered passage in a bad unit whose own section numbers point to another unit of the same part moves there;
//  - a numbered passage elsewhere whose section numbers point to a bad unit moves to it;
//  - an unnumbered passage in a bad unit keeps / takes a unit only if the nearest numbered passages on both sides
//    (after the moves) name the same unit; otherwise it falls back to book level.
// Writes .cache/unit-map-repair.json {source_id: {chunks: {id: {part, unit}|null}, units: {"p:u": {secChecked, secAgree, count}}}}
// and review/unit-map-repair-report.json. The final build applies it.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env'), quiet: true });
const fs = require('fs'), path = require('path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}` };
const map = require('./.cache/unit-map-v2.json');
const rep = require('./review/unit-map-v2-report.json').books;
const SEC = /(?:^|\s)(\d{1,2})\.(\d{1,2})(?:\.(\d{1,2}))?(?![.\d])\s+(?!AM\b|PM\b)(?:[A-Z][a-z]{2,})/g;
const domOf = (text) => {
  const nums = [...String(text).matchAll(SEC)].filter((m) => +m[2] <= 40).map((m) => +m[1]);
  if (!nums.length) return null;
  const cnt = new Map(); for (const x of nums) cnt.set(x, (cnt.get(x) || 0) + 1);
  const [dom, c] = [...cnt].sort((a, b) => b[1] - a[1])[0];
  return c >= nums.length * 0.6 ? dom : null;
};
(async () => {
  const out = {}, report = [];
  for (const b of rep) {
    const bad = b.units_detail.filter((u) => u.secChecked >= 5 && u.secAgree < 0.8);
    if (!bad.length || b.language === 'tamil') continue;
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const j = await (await fetch(`${U}/rest/v1/textbook_chunks?source_id=eq.${b.source_id}&select=id,content&order=id`, { headers: { ...H, Range: `${from}-${from + 999}` } })).json();
      rows.push(...j); if (j.length < 1000) break;
    }
    const m = map[b.source_id] || {};
    const badKeys = new Set(bad.map((u) => `${u.part}:${u.unit}`));
    const unitsByPart = new Map(); for (const u of b.units_detail) (unitsByPart.get(u.part) || unitsByPart.set(u.part, new Set()).get(u.part)).add(u.unit);
    const lab = rows.map((r) => (m[r.id] ? { part: m[r.id].part, unit: m[r.id].unit } : null));
    const dom = rows.map((r) => domOf(r.content));
    let moved = 0, dropped = 0;
    // A printed running header "Chapter N" outranks section numbers; practical-section pages (numbered by exercise,
    // "5.6 Pyjama") are never moved into a theory unit (spot-check of 12th Textiles, 2026-12-08).
    const chap = rows.map((r) => { const x = String(r.content).match(/\bChapter\s+(\d{1,2})\b/); return x ? +x[1] : null; });
    const practical = rows.map((r) => /^\s*(\d{1,3}\s+)?(Practical|Activity Title)\b|\bPractical\s+\d{1,3}\b/.test(String(r.content).slice(0, 80)));
    for (let i = 0; i < rows.length; i++) {
      const l = lab[i]; if (!l) continue;
      if (practical[i] && badKeys.has(`${l.part}:${l.unit}`)) { lab[i] = null; dropped++; dom[i] = null; continue; }
      if (practical[i]) dom[i] = null;
      if (chap[i] != null && unitsByPart.get(l.part)?.has(chap[i])) dom[i] = chap[i];
    }
    // End matter absorbed into the last unit (glossary, practicals, model papers, author lists): in a flagged unit,
    // everything from the first such page on goes to book level.
    const END = /\b(Glossary|GLOSSARY|List of Authors|Model Question Paper|MODEL QUESTION PAPER|Exercise\s*:\s*\d+|PRACTICALS?\b|Practical\s+\d{1,3}\b|^\s*\d{1,3}\s+Practical\b)/;
    const ended = new Set();
    for (let i = 0; i < rows.length; i++) {
      const l = lab[i]; if (!l) continue; const key = `${l.part}:${l.unit}`;
      if (!badKeys.has(key)) continue;
      const txt = String(rows[i].content);
      // Bilingual glossary pages in English books: many Tamil-script characters ("Eukaryote உண்மை உட்கரு உயிரி").
      const tamilGloss = ((txt.match(/[஀-௿]/g) || []).length) > 40;
      if (!ended.has(key) && (END.test(txt.slice(0, 400)) || /Exercise No\.?\s+Chapter Title/.test(txt) || /Model Question Paper/i.test(txt.slice(0, 400)) || tamilGloss)) ended.add(key);
      if (ended.has(key)) { lab[i] = null; dropped++; }
    }
    // 1) numbered passages
    for (let i = 0; i < rows.length; i++) {
      const l = lab[i], d = dom[i]; if (!l || d == null || d === l.unit) continue;
      if (!unitsByPart.get(l.part)?.has(d)) continue;
      // Drop-only (2026-12-08): moving passages to the unit their numbers name put practical exercises, statistics
      // ("9.7 Billion") and formula scraps in wrong units. A disagreeing passage in a flagged unit goes to book level.
      if (badKeys.has(`${l.part}:${l.unit}`)) { lab[i] = null; dropped++; }
    }
    // 2) unnumbered passages inside bad units
    const numberedUnit = (i, step) => { for (let k = i + step; k >= 0 && k < rows.length; k += step) if (dom[k] != null && lab[k]) return `${lab[k].part}:${lab[k].unit}`; return null; };
    const orig = rows.map((r) => (m[r.id] ? `${m[r.id].part}:${m[r.id].unit}` : null));
    for (let i = 0; i < rows.length; i++) {
      if (dom[i] != null || !orig[i] || !badKeys.has(orig[i])) continue;
      const a = numberedUnit(i, -1), c = numberedUnit(i, 1);
      if (a === orig[i] || c === orig[i]) continue; // a neighbour confirms its unit: keep it
      lab[i] = null; dropped++;
    }
    // 3) recheck agreement for every unit of the book
    const units = {};
    for (let i = 0; i < rows.length; i++) {
      const l = lab[i]; if (!l) continue; const key = `${l.part}:${l.unit}`;
      const s = units[key] || (units[key] = { secChecked: 0, ok: 0, count: 0 }); s.count++;
      if (dom[i] != null) { s.secChecked++; if (dom[i] === l.unit) s.ok++; }
    }
    for (const s of Object.values(units)) { s.secAgree = s.secChecked ? +(s.ok / s.secChecked).toFixed(2) : null; delete s.ok; }
    const chunks = {}; rows.forEach((r, i) => { const before = m[r.id] ? `${m[r.id].part}:${m[r.id].unit}` : null, after = lab[i] ? `${lab[i].part}:${lab[i].unit}` : null; if (before !== after) chunks[r.id] = lab[i]; });
    out[b.source_id] = { chunks, units };
    const line = { source_id: b.source_id, moved, dropped, bad: bad.map((u) => `${u.part}:${u.unit} ${Math.round(u.secAgree * 100)}% -> ${units[`${u.part}:${u.unit}`]?.secAgree == null ? '-' : Math.round(units[`${u.part}:${u.unit}`].secAgree * 100) + '%'} (${units[`${u.part}:${u.unit}`]?.count || 0} passages)`) };
    report.push(line); console.log(b.source_id.replace('samacheer-', '').padEnd(55), 'moved', moved, 'dropped', dropped, '|', line.bad.join('; '));
  }
  fs.writeFileSync(path.join(__dirname, '.cache', 'unit-map-repair.json'), JSON.stringify(out));
  fs.writeFileSync(path.join(__dirname, 'review', 'unit-map-repair-report.json'), JSON.stringify(report, null, 1));
})();
