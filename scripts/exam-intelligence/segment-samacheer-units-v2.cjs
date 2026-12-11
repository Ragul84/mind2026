// Samacheer unit map v2 (2026-12-06). Read-only: writes .cache/unit-map-v2.json and review/unit-map-v2-report.json.
//
// v1 (segment-samacheer-chapters.cjs) guessed units from table-of-contents text and section numbers. That gave
// garbled or wrong titles for several books. v2 uses the two signals printed in the books themselves:
//   1. InDesign page footers, "Unit-6.indd 123", which name each page's unit. A passage takes the unit of the
//      next footer at or after it, because a footer closes the page its text belongs to.
//   2. Unit headings, "அலகு 6 <title>" / "UNIT 6 <title>" / "Chapter 6 <title>" / "இயல் 6 <section> <lesson>".
//      The first heading of a unit gives its title.
// A drop back to unit 1 starts a new part (e.g. History -> Geography in Social Science books).
// Per book it reports coverage, unit order, how many units have a title, and an example passage per unit, so the
// owner can review before anything is written. Usage: node segment-samacheer-units-v2.cjs [source_id_substring]
require('dotenv').config({ quiet: true, path: require('node:path').join(__dirname, '../../.env') });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY; const H = { apikey: K, Authorization: `Bearer ${K}` };
const CACHE = path.join(__dirname, '.cache');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, range) {
  for (let a = 0; a < 5; a++) {
    try { const r = await fetch(url, { headers: range ? { ...H, Range: range } : H }); if (r.ok) return r.json(); } catch { /* retry */ }
    await sleep(2000 * (a + 1));
  }
  throw new Error('fetch failed ' + url);
}
// Footer file names carry prefixes: '10th_Science_Unit-1.indd', 'Tamil_Unit-3_Introduction.indd'.
// More forms (2026-12-06): 'XII U4-Carbonyl Compounds.indd', 'UNIT-6(XI-Physics_Vol-2).indd', 'Chapter 3_12-13.indd'.
// + 'CH 4 Inverse Trigonometry.indd', 'Chapter-8 Vol-2 EM.indd', 'XII U5 Coordination jagan.indd' (2026-12-06)
const FOOTER_RE = /(?:(?:^|[^A-Za-z])(?:Unit|UNIT|Chapter|CHAPTER|chapter|Lesson|LESSON|Iyal|IYAL|U)|_CH|_Ch)[\s_-]*0?(\d{1,2})(?!\d)(?:[A-Za-z_ -]{0,16}|[-_ (][^.\s]{0,30}|-[A-Za-z][^.]{0,40}|[ _][A-Za-z](?:(?!Unit|indd)[^.]){0,45})\.indd\b/g;
// Number-first file names carry the chapter title: '2-Real Numbers.indd', '5 Algebra_Term1_12-13.indd'.
const FOOTER_NUMFIRST_RE = /(?:^|\s)0?(\d{1,2})[- ]([A-Za-z][A-Za-z ,&]{2,40}?)(?:_[^.\s]*)?\.indd\b/g;
// Title carried in the file name after the unit number: 'XII U4-Carbonyl Compounds.indd'.
const FOOTER_TITLE_RE = /(?:(?:^|[^A-Za-z])(?:Unit|UNIT|Chapter|CHAPTER|U)|_CH)[\s_-]*0?(\d{1,2})[- _]([A-Za-z][A-Za-z ,&-]{2,40}?)(?:[_ ]-?\s*(?:Jerald|jagan|Folder|new|final|\d)[^.]*)?(?:_[^.\s]*)?\.indd\b/g;
const ROMAN_N = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15 };
const toNum = (x) => (/^\d+$/.test(x) ? +x : ROMAN_N[x] || 0);
const HEADING_RE = /(?:^|[\s.:])(அலகு|இயல்|பாடம்|UNIT|Unit|CHAPTER|Chapter|LESSON|Lesson)\s*[-–:]?\s*(\d{1,2}|(?:XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)(?![A-Za-z]))(?![\d.]|\s*\.indd|[-_]?\w*\.indd)\s*[-–:]?\s+(\S[^]{3,160})/g;
const TITLE_STOP = /\s(?:கற்றலின் நோக்கங்கள்|கற்றல் நோக்கங்கள்|நுழையும்முன்|அன்பு மாணவர்களே|Learning Objectives|LEARNING OBJECTIVES|Learning Outcomes|Introduction\s|INTRODUCTION|After studying|Unit-\d|\d{1,2}\.\d|[A-Z]\s\d|\(?[a-z]\)|•)/;
// Tamil-language books: "இயல் N <section label> <lesson title> ..." - the section label is not the lesson title.
const TAMIL_SECTIONS = /^(?:உரைநடை உலகம்|கவிதைப் ?பேழை|விரிவானம்|கற்கண்டு|வாழ்வியல் இலக்கியம்|மொழியை ஆள்வோம்|கலைச்சொல் அறிவோம்|இலக்கணம்[^ ]*|நுழையும்முன்)\s*/;
function cleanTitle(raw, kind) {
  let t = String(raw || '').replace(/\s+/g, ' ').trim();
  if (kind === 'இயல்') { for (let i = 0; i < 3; i++) t = t.replace(TAMIL_SECTIONS, ''); }
  const stop = t.search(TITLE_STOP); if (stop > 0) t = t.slice(0, stop);
  t = t.split(/[“"‘]| '/)[0];
  // Junk seen in the Tamil spot-check: QR codes ("UQ9J5"), "அலகு கண்ணோட்டம்" (unit overview) and what follows,
  // trailing stray syllables ("… கு") and asterisks.
  t = t.replace(/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5}\b/g, ' ').replace(/\s*அலகு கண்ணோட்டம்.*$/, '').replace(/\s*கற்றல்.*$/, '')
    .replace(/\*/g, '').replace(/(\s+[\u0B80-\u0BFF]{1,2})+\s*$/, '').replace(/\s+/g, ' ').trim();
  if (kind !== 'toc' && /[A-Za-z]/.test(t)) {
    // English headings run straight into the first sentence: keep the ALL-CAPS title words only.
    const caps = t.match(/^((?:[A-Z][A-Z,&'’-]*\s+){0,10}[A-Z][A-Z,&'’-]*)(?=\s+[A-Z]?[a-z]|\s*$)/);
    if (caps && caps[1].length >= 4) t = caps[1].toLowerCase().replace(/(^|\s)([a-z])/g, (x, a, b) => a + b.toUpperCase());
    else if (!/^[஀-௿]/.test(t)) return ''; // mixed-case English heading: cannot tell title from text
  }
  if (/^(learning objectives|chapter outline|the learner|unit [ivx]+|after studying|\d)/i.test(t)) return '';
  if (kind !== 'toc' && /^introduction\b/i.test(t)) return ''; // "Introduction to Macro Economics" is a real contents title
  t = t.replace(/\s+\d{1,3}(\s+\d{1,3})*\s*$/, '').replace(/[\s\-–:|,&]+$/, '').trim();
  if (t.length > 90) t = t.slice(0, 90).replace(/\s+\S*$/, '');
  // Reject things that are clearly not titles: mostly digits/symbols, or too short.
  const letters = (t.match(/[A-Za-z஀-௿]/g) || []).length;
  return letters >= 4 && letters / Math.max(1, t.length) > 0.6 ? t : '';
}

// Contents page -> parts of [{n, title}]. Entries look like "<n> <title> <page> [month]", sometimes "Chapter <n> ...".
// Numbering restarts at 1 for a new part (History, Geography...). Drop caps split the first word ("N ature").
function parseToc2(rows) {
  const front = rows.slice(0, 20).map((r) => String(r.content)).join(' ').replace(/\s+/g, ' ');
  const at = front.search(/contents|பொருளடக்கம்|chapter title|unit no|பாடத் தலைப்பு/i); if (at < 0) return [];
  // Remove what sits between entries: exam-schedule lines ("First Mid-Term 1 to 5 Chapters"), months (also glued
  // to page numbers, "June2"; Tamil contents put "ஜூன் 01" mid-entry), scan pipes, and unit-group headers.
  const MONTHS = /(?:January|February|March|April|May|June|July|August|September|October|November|December|ஜனவரி|பிப்ரவரி|மார்ச்|ஏப்ரல்|ஜூன்|ஜூலை|ஆகஸ்ட்|செப்டம்பர்|அக்டோபர்|நவம்பர்|டிசம்பர்)(?:\s*(?:&|-|–|and)\s*)?/g;
  const body = front.slice(at, at + 9000)
    .replace(/(?:First|Second|Third|\bI{1,3})?\s*(?:Mid[- ]?Term|Quarterly|Half[- ]?Yearly|Annual|Revision)[^\d]{0,20}\d{1,2}\s*(?:to|-)\s*\d{1,2}\s*(?:Chapters?|Units?|Lessons?)?/gi, ' ')
    .replace(/\d{1,2}\s+to\s+\d{1,2}\s+(?:Chapters?|Units?|Lessons?)/gi, ' ')
    .replace(MONTHS, ' ').replace(/\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b\.?/g, ' ')
    .replace(/\|/g, ' ').replace(/\.{2,}\s*/g, ' ')
    .replace(/\bUNIT\s+[IVX]+\s*:[^\d]{0,90}/g, ' ')
    .replace(/\s+/g, ' ');
  // Titles may hold digits that are part of a word ("19th Century", "19ஆம்"), not a bare page number.
  const re = /(?:^|\s)(?:Chapter|CHAPTER|Unit|UNIT|அலகு|இயல்)?\s*(\d{1,2})\.?\s+([A-Za-z஀-௿(](?:[^|\d]|\d+(?=[a-zA-Z஀-௿]))+?)\s+(\d{1,3})(?=\s|$)/g;
  const parts = []; let cur = []; let prev = 0; let m;
  while ((m = re.exec(body))) {
    const n = +m[1]; let title = m[2].replace(/^([A-Z]) ([a-z])/, '$1$2').replace(/\s+/g, ' ').trim();
    if (/^(appendix|glossary|answers|references|e-book|assessment|page|month|june|july)/i.test(title)) continue;
    if (n === prev + 1) { cur.push({ n, title }); prev = n; }
    else if (n === 1 && prev >= 1) { parts.push(cur); cur = [{ n, title }]; prev = 1; }
  }
  if (cur.length) parts.push(cur);
  return parts.filter((p) => p.length >= 2);
}

async function mapBook(src) {
  const rows = [];
  for (let f = 0; ; f += 500) { const j = await get(`${U}/rest/v1/textbook_chunks?select=id,content&source_id=eq.${encodeURIComponent(src)}&order=id`, `${f}-${f + 499}`); rows.push(...j); if (j.length < 500) break; await sleep(300); }
  const n = rows.length;
  const fileTitle = new Map(); // unit -> title read from the print file name
  const footer = rows.map((r) => {
    const text = String(r.content);
    let m = [...text.matchAll(FOOTER_RE)].map((x) => +x[1]);
    // 'XII Std Tamil Chap_01.indd' = இயல் 1. Not 'Chap_001-026.indd' (a page range, Class 11 Tamil).
    if (!m.length) m = [...text.matchAll(/Chap_0?(\d{1,2})\.indd\b/g)].map((x) => +x[1]);
    if (!m.length) m = [...text.matchAll(FOOTER_NUMFIRST_RE)].filter((x) => !/^(unit|chapter|page|term|std|class)/i.test(x[2])).map((x) => { fileTitle.set(+x[1], fileTitle.get(+x[1]) || x[2].trim()); return +x[1]; });
    for (const x of text.matchAll(FOOTER_TITLE_RE)) if (!fileTitle.has(+x[1])) fileTitle.set(+x[1], x[2].trim());
    return m.length ? m[m.length - 1] : null;
  });
  // Next footer at or after each passage.
  const unit = new Array(n).fill(null); let next = null;
  let method = 'footer';
  if (footer.filter((x) => x != null).length >= n * 0.3) {
    for (let i = n - 1; i >= 0; i--) { if (footer[i] != null) next = footer[i]; unit[i] = next; }
  } else {
    // No print footers (e.g. Tamil-language books): a unit heading ("இயல் 3 ...") starts the unit and runs until
    // the next heading. Running headers repeat the current number, which only confirms it.
    method = 'heading';
    let cur = null;
    for (let i = 0; i < n; i++) {
      const nums = [...String(rows[i].content).replace(/\s+/g, ' ').matchAll(HEADING_RE)].map((m) => toNum(m[2]));
      const nx = nums.find((x) => cur == null ? x <= 2 : x === cur || x === cur + 1);
      if (nx != null) cur = nx;
      unit[i] = cur;
    }
  }
  // Section mode (2026-12-06): some books number footers by UNIT (several chapters each) or have broken footers,
  // while their section numbers ("4.7.8") are the book's chapter numbers (12th Botany: footer "unit 2" for most of
  // the book, sections run 1..10 matching the contents' Chapter 1..10). If the footer/heading units agree with the
  // section numbers for < 85% of passages that have them, map by the section numbers instead: a passage takes its
  // dominant section prefix; passages without sections take the previous chapter (text continues until the next
  // section heading). Only steps of +0/+1/+2 or a reset to 1 (new part) are accepted, so stray numbers are ignored.
  {
    const secDom = rows.map((r) => {
      // English section headings only: in Tamil text "9.7 பில்லியனை" (9.7 billion) is a statistic, not a heading.
      const nums = [...String(r.content).matchAll(/(?:^|\s)(\d{1,2})\.(\d{1,2})(?:\.(\d{1,2}))?(?![.\d])\s+(?!AM\b|PM\b)(?:[A-Z][a-z]{2,})/g)].filter((m) => +m[2] <= 40).map((m) => +m[1]);
      if (!nums.length) return null;
      const cnt = new Map(); for (const x of nums) cnt.set(x, (cnt.get(x) || 0) + 1);
      const [dom, c] = [...cnt].sort((x, y) => y[1] - x[1])[0]; return c >= nums.length * 0.6 ? dom : null;
    });
    let both = 0, agree = 0; for (let i = 0; i < n; i++) if (secDom[i] != null && unit[i] != null) { both++; if (secDom[i] === unit[i]) agree++; }
    const withSec = secDom.filter((x) => x != null).length;
    if (withSec >= n * 0.2 && (both < 20 || agree / both < 0.85)) {
      const su = new Array(n).fill(null); let cur = null;
      for (let i = 0; i < n; i++) {
        const d = secDom[i];
        if (d != null && (cur == null ? d <= 2 : d === cur || d === cur + 1 || d === cur + 2 || d === 1)) cur = d;
        su[i] = cur;
      }
      for (let i = 0; i < n; i++) unit[i] = su[i];
      method = 'section';
    }
  }
  // Passages after the last footer: carry the last footer forward only if close (back matter otherwise).
  // Parts: a drop in unit number starts a new part. Ignore single-passage blips (out-of-order footer).
  const part = new Array(n).fill(0); let p = 0, prev = null;
  for (let i = 0; i < n; i++) {
    const u = unit[i]; if (u == null) { part[i] = p; continue; }
    if (prev != null && u < prev) {
      const ahead = unit.slice(i, i + 4).filter((x) => x === u).length;
      if (ahead >= 3 && u <= 2) { p++; prev = u; } else { unit[i] = null; part[i] = p; continue; }
    }
    if (prev != null && u > prev + 3) { unit[i] = null; part[i] = p; continue; } // implausible jump
    part[i] = p; prev = u;
  }
  // Drop tiny parts (front/back matter tagged with a stray footer, e.g. preface pages read as "unit 3" before the
  // real unit 1): a part with <= 2 units and < 5% of the book is noise. Renumber the remaining parts 0..k.
  {
    const size = new Map(), uset = new Map();
    for (let i = 0; i < n; i++) if (unit[i] != null) { size.set(part[i], (size.get(part[i]) || 0) + 1); (uset.get(part[i]) || uset.set(part[i], new Set()).get(part[i])).add(unit[i]); }
    const keep = [...size.keys()].filter((q) => !(uset.get(q).size <= 2 && size.get(q) < n * 0.05)).sort((a, b) => a - b);
    const renum = new Map(keep.map((q, k) => [q, k]));
    for (let i = 0; i < n; i++) { if (unit[i] != null && !renum.has(part[i])) unit[i] = null; part[i] = renum.get(part[i]) ?? 0; }
    p = Math.max(0, keep.length - 1);
  }
  // Titles from headings: first heading matching (part, unit) in or just before the unit's first passages.
  const titles = new Map(); const titleKind = new Map();
  for (let i = 0; i < n; i++) {
    const text = String(rows[i].content).replace(/\s+/g, ' ');
    for (const m of text.matchAll(HEADING_RE)) {
      const kind = m[1], num = toNum(m[2]);
      // the heading must agree with this passage's unit (or the next one: heading pages sometimes precede footer)
      const owner = [unit[i], unit[i + 1]].includes(num) ? num : null; if (owner == null) continue;
      const key = `${part[i]}:${num}`; if (titles.has(key)) continue;
      const t = cleanTitle(m[3], kind); if (t) { titles.set(key, t); titleKind.set(key, kind); }
    }
  }
  // Title printed BEFORE the unit marker: "Europe in Turmoil 12 UNIT Learning Objectives" (12th History EM and
  // other English books whose opening page reads title, number, then "UNIT"/"CHAPTER").
  for (let i = 0; i < n; i++) {
    const text = String(rows[i].content).replace(/\s+/g, ' ');
    for (const m of text.matchAll(/(?:^|\s)((?:[A-Za-z,:'’&()–-]+\s){0,14}?[A-Z][A-Za-z ,:'’&()–-]{3,90}?)\s*(\d{1,2})\s*(?:UNIT|CHAPTER|Unit|Chapter)\s+(?:Learning Objectives|LEARNING OBJECTIVES|Learning Outcomes|Introduction|INTRODUCTION)/g)) {
      const num = +m[2]; if (![unit[i], unit[i + 1], unit[i + 2]].includes(num)) continue;
      const pi = unit[i] === num ? part[i] : unit[i + 1] === num ? part[i + 1] : part[i + 2];
      const key = `${pi}:${num}`; if (titles.has(key)) continue;
      // The match can start inside the previous page's last sentence ("...in cash Rise of Nationalism in India"):
      // keep only the trailing Title-Case run (capitalised words joined by short connectors).
      const words = m[1].trim().split(/\s+/); const CONN = /^(of|in|and|the|on|its|a|an|to|for|from|with|during|after|between|&|–|-)$/;
      let k = words.length; while (k > 0 && (/^[A-Z(]/.test(words[k - 1]) || CONN.test(words[k - 1]))) k--;
      while (k < words.length && CONN.test(words[k])) k++;
      const t = cleanTitle(words.slice(k).join(' '), 'toc'); if (t) { titles.set(key, t); titleKind.set(key, 'before_unit'); }
    }
  }
  // (A running-page-header fallback was tried 2026-12-06 and removed: it produced junk titles such as
  //  'To Equity share capital A/c' and 'File Edit View Favorites'.)
  // Fill missing titles from the contents page when its numbering matches the units found in that part.
  const toc = parseToc2(rows); let tocUsed = 0;
  const maxByPart = new Map(); for (let i = 0; i < n; i++) if (unit[i] != null) maxByPart.set(part[i], Math.max(maxByPart.get(part[i]) || 0, unit[i]));
  for (const [pp, mx] of maxByPart) {
    const tp = toc[pp]; if (!tp || Math.abs(tp.length - mx) > 1) continue; // contents part must line up with the units seen
    for (const e of tp) { const key = `${pp}:${e.n}`; const t = cleanTitle(e.title, 'toc'); if (t) { titles.set(key, t); titleKind.set(key, 'toc'); tocUsed++; } }
  }
  // Last resort for single-part books: the title in the print file name ('2-Real Numbers.indd').
  if (maxByPart.size === 1) for (const [u, t0] of fileTitle) { const key = `0:${u}`; const t = cleanTitle(t0.replace(/\s+(new|final|updated|corrected|term\s*\d*)$/i, ''), 'toc'); if (!titles.has(key) && t) { titles.set(key, t); titleKind.set(key, 'file'); } }
  const units = new Map();
  for (let i = 0; i < n; i++) { if (unit[i] == null) continue; const key = `${part[i]}:${unit[i]}`; if (!units.has(key)) units.set(key, { part: part[i], unit: unit[i], first: i, count: 0 }); units.get(key).count++; }
  const chunks = {};
  for (let i = 0; i < n; i++) if (unit[i] != null) { const key = `${part[i]}:${unit[i]}`; chunks[rows[i].id] = { part: part[i], unit: unit[i], title: titles.get(key) || null }; }
  const list = [...units.values()].map((u) => ({ ...u, title: titles.get(`${u.part}:${u.unit}`) || null, kind: titleKind.get(`${u.part}:${u.unit}`) || null,
    sample: String(rows[u.first + Math.min(2, u.count - 1)]?.content || '').replace(/\s+/g, ' ').slice(0, 140) }));
  // Order check: within each part units should increase by 1 (gaps allowed, flagged).
  const gaps = []; for (let i = 1; i < list.length; i++) if (list[i].part === list[i - 1].part && list[i].unit !== list[i - 1].unit + 1) gaps.push(`${list[i - 1].unit}->${list[i].unit}`);
  // Section-number check (2026-12-06): most books number sections "4.7.8 Polylactic acid" (= unit 4). For every
  // assigned passage whose own section numbers agree on one unit, compare with the assigned unit. The final build
  // excludes books/units that disagree too often (spot-check found wrong units in 12th Botany, 11th Pol Sci...).
  const secCheck = new Map(); let secN = 0, secOk = 0;
  for (let i = 0; i < n; i++) {
    if (unit[i] == null) continue;
    // Real section headings only: not print timestamps ("11.05.23 AM"), not data values ("2.5 Å", "1.96 D"):
    // the number must be followed by a capitalised English word (>= 3 letters), not by AM/PM. Tamil text is not used:
    // "9.7 \u0BAA\u0BBF\u0BB2\u0BCD\u0BB2\u0BBF\u0BAF\u0BA9\u0BC8" is a statistic, so Tamil books are checked by coverage instead (spot-checked by hand).
    const nums = [...String(rows[i].content).matchAll(/(?:^|\s)(\d{1,2})\.(\d{1,2})(?:\.(\d{1,2}))?(?![.\d])\s+(?!AM\b|PM\b)(?:[A-Z][a-z]{2,})/g)].filter((m) => +m[2] <= 40).map((m) => +m[1]);
    if (nums.length < 1) continue;
    const cnt = new Map(); for (const x of nums) cnt.set(x, (cnt.get(x) || 0) + 1);
    const [dom, c] = [...cnt].sort((x, y) => y[1] - x[1])[0]; if (c < nums.length * 0.6) continue;
    const key = `${part[i]}:${unit[i]}`; const sc = secCheck.get(key) || { n: 0, ok: 0 }; sc.n++; secN++;
    if (dom === unit[i]) { sc.ok++; secOk++; } secCheck.set(key, sc);
  }
  for (const u of list) { const sc = secCheck.get(`${u.part}:${u.unit}`); u.secChecked = sc?.n || 0; u.secAgree = sc ? +(sc.ok / sc.n).toFixed(2) : null; }
  const assigned = unit.filter((x) => x != null).length;
  const titled = list.filter((u) => u.title).length;
  return { report: { source_id: src, method, tocParts: toc.map((x) => x.length), tocUsed, passages: n, assigned, pct: +(assigned / Math.max(1, n)).toFixed(3), parts: p + 1, units: list.length, titled, secChecked: secN, secAgree: secN ? +(secOk / secN).toFixed(3) : null, footers: footer.filter((x) => x != null).length, gaps, units_detail: list }, chunks };
}

(async () => {
  const filter = process.argv[2] || '';
  const docs = await get(`${U}/rest/v1/textbook_source_documents?select=source_id,language,document_scope&source_id=like.samacheer*&document_scope=eq.full_book&order=source_id`);
  const books = docs.filter((d) => d.source_id.includes(filter));
  const outMap = {}; const report = [];
  for (const d of books) {
    const { report: r, chunks } = await mapBook(d.source_id);
    r.language = d.language; report.push(r); outMap[d.source_id] = chunks;
    console.log(`${d.source_id.replace('samacheer-', '').padEnd(52)} ${String(r.assigned).padStart(4)}/${String(r.passages).padEnd(4)} units ${String(r.units).padStart(2)} titled ${String(r.titled).padStart(2)} parts ${r.parts}${r.gaps.length ? ' gaps ' + r.gaps.join(',') : ''}`);
  }
  fs.writeFileSync(path.join(CACHE, `unit-map-v2${filter ? '-' + filter : ''}.json`), JSON.stringify(outMap));
  const tot = report.reduce((a, r) => ({ n: a.n + r.passages, a: a.a + r.assigned }), { n: 0, a: 0 });
  const summary = { generated: new Date().toISOString(), books: report.length, passages: tot.n, assigned: tot.a, pct: +(tot.a / Math.max(1, tot.n)).toFixed(3),
    fullyTitledBooks: report.filter((r) => r.units && r.titled === r.units).length };
  fs.writeFileSync(path.join(__dirname, 'review', `unit-map-v2-report${filter ? '-' + filter : ''}.json`), JSON.stringify({ summary, books: report }, null, 1));
  console.log(JSON.stringify(summary));
})().catch((e) => { console.error(e); process.exit(1); });
