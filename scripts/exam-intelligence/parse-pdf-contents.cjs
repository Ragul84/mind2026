// Parses the contents page of each official Samacheer PDF (front pages extracted by extract-pdf-contents.py) into
// chapter lists, exactly as printed. Read-only. Output: data/pdf-contents.json {source_id: [[{n, title}], ...parts]}.
// The contents page is the book's own authority for lesson numbers and names (owner, 2026-12-06).
const fs = require('node:fs'); const path = require('node:path');
const front = JSON.parse(fs.readFileSync(path.join(__dirname, '.cache', 'pdf-front-text.json'), 'utf8'));
const MONTHS = /(?:January|February|March|April|May|June|July|August|September|October|November|December|ஜனவரி|பிப்ரவரி|மார்ச்|ஏப்ரல்|ஜூன்|ஜூலை|ஆகஸ்ட்|செப்டம்பர்|அக்டோபர்|நவம்பர்|டிசம்பர்)(?:\s*(?:&|-|–|and)\s*)?/g;
const sourceId = (rel) => {
  const [cls, subj, lang, file] = rel.split('/');
  const tail = file === 'book.pdf' ? 'book-pdf' : file.replace(/\.pdf$/i, '').toLowerCase().replace(/[_ .]+/g, '-') + '-pdf';
  return `samacheer-${cls}-${subj}-${lang}-${tail}`;
};
// PDF text-layer artefacts (2026-12-06): Tamil PDFs repeat glyphs around a replacement char or a doubled pulli
// ("பொ�ொருளடக்கம்" = பொருளடக்கம், "செம்புக்்ககால" = செம்புக்கால, "முததல்" = முதல்), English PDFs have "Chapter����1".
function cleanPdfText(t) {
  return String(t)
    .replace(/([ா-்])�\1/g, '$1')            // vowel sign, �, same vowel sign
    .replace(/�/g, ' ')
    .replace(/்்\s*([க-ஹ])\1/g, '்$1')  // doubled pulli + doubled consonant
    .replace(/்்/g, '்')
    .replace(/([ா-ௌ])\1/g, '$1')                       // doubled vowel sign ("இரண்டாாம்"), never valid Tamil
    // A doubled consonant can be real Tamil (பேரரசு), so it is NOT collapsed. Tamil titles are used only if they
    // match the clean OCR text of the same book (align-pdf-contents.cjs).
    .replace(/[\t ]+/g, ' ');
}
function parse(rawPages) {
  const pages = rawPages.map(cleanPdfText);
  // the contents page(s): from the first page that says contents, plus the next two pages
  const i0 = pages.findIndex((t) => /contents|பொருளடக்கம்|chapter title|unit no|பாடத் தலைப்பு|பாடப் பொருள்/i.test(t));
  if (i0 < 0) return [];
  const body = pages.slice(i0, i0 + 3).join(' ')
    .replace(/\S*\.indd\b[^A-Za-z஀-௿]*/g, ' ')                           // print file names + timestamps
    .replace(/(?:First|Second|Third|\bI{1,3})?\s*(?:Mid[- ]?Term|Quarterly|Half[- ]?Yearly|Annual|Revision)[^\d]{0,20}\d{1,2}\s*(?:to|-)\s*\d{1,2}\s*(?:Chapters?|Units?|Lessons?)?/gi, ' ')
    .replace(MONTHS, ' ').replace(/\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b\.?/g, ' ')
    .replace(/\b\d{1,2}\.\d{1,2}(?:\.\d{1,2})?\s+[^\d]{2,80}?\s+\d{1,3}(?=\s)/g, ' ')        // sub-sections "1.2 Ordered Pair 2"
    .replace(/\|/g, ' ').replace(/\.{2,}/g, ' ').replace(/\bUNIT\s+[IVX]+\s*:[^\d]{0,90}/g, ' ')
    .replace(/\s+/g, ' ');
  // "<n> <title> <page>" or "<n> <title> <page>-<page>", optionally "Chapter/Unit/அலகு/இயல் <n>"
  const re = /(?:^|\s)(?:Chapter|CHAPTER|Unit|UNIT|Lesson|LESSON|அலகு|இயல்|பாடம்)?\s*(\d{1,2})\.?\s+([A-Za-z஀-௿(‘'"](?:[^|\d]|\d+(?=[a-zA-Z஀-௿]))+?)\s+(\d{1,3})(?:\s*[-–]\s*\d{1,3})?(?=\s|$)/g;
  const parts = []; let cur = []; let prev = 0; let m;
  while ((m = re.exec(body))) {
    const n = +m[1]; const title = m[2].replace(/^([A-Z]) ([a-z])/, '$1$2').replace(/\s+/g, ' ').trim();
    if (/^(appendix|glossary|answers|references|e-book|assessment|page|month|contents|chapter title|unit|annexure)/i.test(title)) continue;
    if (n === prev + 1) { cur.push({ n, title }); prev = n; }
    else if (n === 1 && prev >= 1) { parts.push(cur); cur = [{ n, title }]; prev = 1; }
  }
  if (cur.length) parts.push(cur);
  return parts.filter((p) => p.length >= 2);
}
const out = {}; let found = 0;
for (const [rel, v] of Object.entries(front)) {
  if (!v.front) continue;
  const parts = parse(v.front);
  if (parts.length) { out[sourceId(rel)] = parts; found++; }
}
fs.writeFileSync(path.join(__dirname, 'data', 'pdf-contents.json'), JSON.stringify(out, null, 1));
console.log('books with a parsed contents page:', found, '/', Object.keys(front).length);
for (const s of ['samacheer-class-10-mathematics-english-book-pdf', 'samacheer-class-9-science-english-book-pdf', 'samacheer-class-12-history-english-book-pdf', 'samacheer-class-12-commerce-english-book-pdf', 'samacheer-class-11-political-science-english-book-pdf'])
  console.log('\n' + s, JSON.stringify(out[s] || null).slice(0, 700));
