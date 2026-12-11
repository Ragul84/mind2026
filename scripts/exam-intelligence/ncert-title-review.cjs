// NCERT chapter-title repair proposal (2026-12-08). Read-only: writes review/ncert-title-fixes.json.
// A title is replaced only when the CURRENT title is clearly junk and the title printed in the chapter PDF
// (ncert-title-from-pdf.py) is clean after fixing drop-cap splits ("A REAS R ELATED" -> "AREAS RELATED").
const fs = require('fs'), path = require('path');
const rows = require('./.cache/ncert-chapters.json');
const pdf = require('./data/ncert-pdf-titles.json');
const SMALL = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'to', 'for', 'with', 'by', 'at', 'from', 'as']);
function fixPdf(t) {
  if (!t) return null;
  let s = t.replace(/\b([A-Z]) ([A-Za-z]{2,})/g, (m, a, b) => (/^[A-Z]/.test(b) || /^[a-z]/.test(b) ? a + b : m)) // drop caps
    .replace(/\b([A-Za-z]) ([a-z]{2,})/g, (m, a, b) => (/^[AI]$/.test(a) ? m : a + b))
    .replace(/\s+([,:;?])/g, '$1').replace(/\s+/g, ' ').trim();
  // "Coordination Compounds Coordination Compounds" -> once
  const w = s.split(' '); for (let n = 1; n <= w.length / 2; n++) if (w.slice(0, n).join(' ') === w.slice(n, 2 * n).join(' ')) { s = w.slice(n).join(' '); break; }
  if (s === s.toUpperCase()) s = s.toLowerCase().split(' ').map((x, i) => (i && SMALL.has(x) ? x : x.charAt(0).toUpperCase() + x.slice(1))).join(' ');
  return s;
}
const junkCurrent = (t) => !t || t.trim().length < 4 || /^[\s:;,.“"'(v]/.test(t) && !/^v[A-Z]/.test(t) || /^[a-z]/.test(t) ||
  /^(unit|introduction$|section [ivx]+|chapter|credit:)/i.test(t.trim()) || t.length > 70 || /[a-z] [a-z]{1,2} [a-z]/.test(t) && /\b\w{2,5} \w{1,3}\b/.test(t) && /\b(r ee|alr|thr|Measur)\b/.test(t) || /:$/.test(t.trim()) || /\bOF$/.test(t.trim());
const badPdf = (t) => !t || t.length < 4 || t.length > 80 || /^[a-z]/.test(t) || /\b[A-Z]{2}[a-z]/.test(t) || /\b(?:Orld|Limate)\b/.test(t) || /: [A-Z][a-z]+$/.test(t) && t.split(' ').length <= 2 || /\b(and|of|the|to|in)$/i.test(t) || /(\b\w+\b)(?: \1\b){1,}/i.test(t) || /^(unit|section|chapter|contents)\b/i.test(t) || /[^\x20-\x7E’–—]/.test(t);
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const out = { replace: [], review: [], keep: 0 };
for (const r of rows) {
  const cur = r.chapter_title, p = fixPdf(pdf[r.source_id]);
  const curJunk = junkCurrent(cur);
  if (!curJunk) { out.keep++; continue; }
  // ": The Living World" -> strip the leading colon when that already equals the PDF title or the PDF is unusable.
  const stripped = String(cur || '').replace(/^[\s:;,.]+/, '').trim();
  if (stripped !== cur && stripped.length >= 4 && !junkCurrent(stripped)) { out.replace.push({ chapter_id: r.chapter_id, source_id: r.source_id, from: cur, to: stripped, why: 'leading punctuation' }); continue; }
  // A fragment title ('and Heating Effects', 'with the Skies') is the tail of the real title: if the PDF title stops short of it, join them.
  if (p && /^(and|of|with|in|the|to|for|on)\s/.test(String(cur||'').trim()) && !norm(p).endsWith(norm(cur))) { const j = p + ' ' + String(cur).trim(); if (!badPdf(j)) { out.replace.push({ chapter_id: r.chapter_id, source_id: r.source_id, from: cur, to: j, why: 'PDF title + fragment' }); continue; } }
  // Hand-read from the chapter PDF's first page where the automatic reading is garbled (2026-12-08).
  const HAND = { 'class-7-science-curiosity-en-chapter-06': 'Adolescence: A Stage of Growth and Change',
    'class-11-geography-fundamental-of-physical-geography': 'World Climate and Climate Change',
    'class-12-political-science-politics-in-india-since-ind': 'Era of One-party Dominance' };
  const hk = Object.keys(HAND).find((k) => r.source_id.includes(k) && (k !== 'class-11-geography-fundamental-of-physical-geography' || /LIMATE/.test(cur)));
  if (hk) { out.replace.push({ chapter_id: r.chapter_id, source_id: r.source_id, from: cur, to: HAND[hk], why: 'hand-read from chapter PDF' }); continue; }
  if (/^NATURAL H AZARDS AND D ISASTERS/.test(cur)) { out.replace.push({ chapter_id: r.chapter_id, source_id: r.source_id, from: cur, to: 'Natural Hazards and Disasters', why: 'drop-cap split fixed' }); continue; }
  if (p && !badPdf(p)) out.replace.push({ chapter_id: r.chapter_id, source_id: r.source_id, from: cur, to: p, why: 'printed title in chapter PDF' });
  else out.review.push({ chapter_id: r.chapter_id, source_id: r.source_id, current: cur, pdf: pdf[r.source_id] || null });
}
fs.writeFileSync(path.join(__dirname, 'review', 'ncert-title-fixes.json'), JSON.stringify(out, null, 1));
console.log('keep', out.keep, 'replace', out.replace.length, 'review', out.review.length);
for (const x of out.replace) console.log('  R', JSON.stringify(x.from).slice(0, 48).padEnd(50), '->', x.to);
for (const x of out.review) console.log('  ?', x.source_id.slice(6, 60), '|', JSON.stringify(x.current).slice(0, 50), '| pdf:', JSON.stringify(x.pdf).slice(0, 60));
