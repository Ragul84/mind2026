// Recovers chapter (unit) metadata for Samacheer full-book sources and NCERT chapter PDFs. Read-only: writes
// scripts/exam-intelligence/.cache/chapter-map.json (chunk id -> unit) and a coverage report.
//
// NCERT: every source is one official chapter PDF; chapter = number in the source id, book = book_title.
// Samacheer (whole books):
//   1. parse the table of contents ("<unit no> <title> <page>") from the first ~15 chunks;
//   2. tag each chunk with the dominant section-number prefix in its text ("14.10 Translocation..." -> unit 14);
//   3. accept a tag only if units never go backwards through the book (monotonic), and fill a gap between two
//      chunks that agree on the same unit; leave everything else unassigned.
// Confidence: 'section_numbered' (own section numbers), 'between_same_unit' (filled), unassigned otherwise.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY; const H = { apikey: K, Authorization: `Bearer ${K}` };
const CACHE = path.join(__dirname, '.cache');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) { for (let a = 0; a < 4; a++) { try { const r = await fetch(url, { headers: H }); if (r.ok) return r.json(); } catch { /* retry */ } await sleep(1500 * (a + 1)); } throw new Error('fetch ' + url); }

const MONTH = '(?:June|July|August|September|October|November|December|January|February|March|April|May|ஜூன்|ஜூலை|ஆகஸ்ட்|செப்டம்பர்|அக்டோபர்|நவம்பர்|டிசம்பர்|ஜனவரி|பிப்ரவரி|மார்ச்)';
/** Table of contents -> ordered entries [{part, n, title}]; a reset to unit 1 starts a new part (History -> Geography ...). */
function parseToc(text) {
  const t = text.replace(/\s+/g, ' ');
  const at = t.search(/contents|பொருளடக்கம்|அட்டவணை/i); if (at < 0) return [];
  const body = t.slice(at, at + 6000);
  const re = new RegExp('(?:^|\\s)(\\d{1,2})\\s+(\\S.{2,110}?)\\s+(\\d{1,3})(?:\\s+' + MONTH + '(?:\\s*&\\s*' + MONTH + ')?)', 'g');
  const out = []; let m; let part = 0; let prev = 0;
  while ((m = re.exec(body))) {
    const n = +m[1];
    if (n === 1 && prev >= 1) part++; else if (n !== prev + 1) continue;
    out.push({ part, n, title: m[2].replace(new RegExp('\\s+' + MONTH + '.*$'), '').trim() }); prev = n;
  }
  return out;
}
/** Strongest unit signal in a chunk: InDesign footer ("..._Unit 3.indd"), a unit heading, then section numbers. */
function unitSignal(content) {
  const indd = content.match(/Unit[\s_-]*(\d{1,2})\s*\.indd/i) || content.match(/[_\s-](?:U|Unit|L|Lesson|Chapter)\s*-?\s*(\d{1,2})[^\d.]{0,12}\.indd/i);
  if (indd) return { u: +indd[1], how: 'indd_footer' };
  const head = content.slice(0, 260).match(/(?:^|\s)(?:அலகு|பாடம்|UNIT|Unit|LESSON|Lesson|CHAPTER|Chapter)\s*[-–:]?\s*(\d{1,2})(?!\.\d)/);
  if (head) return { u: +head[1], how: 'unit_heading' };
  const counts = {}; const re = /(?:^|\s)(\d{1,2})\.(\d{1,2})(?:\.\d{1,2})?\s+[A-Z஀-௿]/g; let m;
  while ((m = re.exec(content))) { const u = +m[1]; if (u > 0 && u < 40) counts[u] = (counts[u] || 0) + 1; }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? { u: +best[0], how: 'section_numbered' } : null;
}

(async () => {
  const docs = JSON.parse(fs.readFileSync(path.join(CACHE, 'source-docs.json'), 'utf8'));
  const map = {}; const report = [];
  for (const d of docs) {
    if (d.board === 'ncert') {
      const n = +((d.source_id.match(/chapter-(\d+)/) || [])[1] || 0);
      report.push({ source_id: d.source_id, board: 'ncert', chapters: n ? 1 : 0, assigned: 'all (chapter pdf)', method: 'chapter_pdf' });
      map[d.source_id] = { kind: 'chapter_pdf', book: d.book_title, class_level: d.class_level, chapter_number: n || null };
      continue;
    }
    const rows = [];
    for (let f = 0; ; f += 500) { const page = await get(`${U}/rest/v1/textbook_chunks?select=id,content&source_id=eq.${encodeURIComponent(d.source_id)}&order=id`.replace('&order', `&order`) + `&offset=${f}&limit=500`); rows.push(...page); if (page.length < 500) break; }
    const toc = parseToc(rows.slice(0, 20).map((r) => r.content).join(' '));
    // Walk the book: (part, unit) may only move forward; a strong signal (footer/heading) for unit 1 after a
    // higher unit starts the next part. Section numbers alone may not start a part.
    const tag = []; const conf = []; let part = 0; let cur = 0;
    for (const r of rows) {
      const s = unitSignal(r.content);
      if (!s) { tag.push(null); conf.push(null); continue; }
      const strong = s.how !== 'section_numbered';
      if (s.u === cur || s.u === cur + 1 || (s.u > cur && strong && s.u - cur <= 3)) { cur = s.u; tag.push([part, cur]); conf.push(s.how); }
      else if (strong && s.u === 1 && cur > 1) { part++; cur = 1; tag.push([part, cur]); conf.push(s.how); }
      else { tag.push(null); conf.push(null); }
    }
    // fill gaps bounded by the same (part, unit) on both sides
    let last = -1;
    tag.forEach((u, i) => { if (!u) return; if (last >= 0 && tag[last][0] === u[0] && tag[last][1] === u[1]) for (let k = last + 1; k < i; k++) { tag[k] = u; conf[k] = 'between_same_unit'; } last = i; });
    const tocAt = (p, n) => toc.find((e) => e.part === p && e.n === n);
    const chunks = {};
    // A ToC title is attached only if at least half of its words occur in that unit's own text
    // (guards against part misalignment, e.g. Civics unit 3 receiving the Economics unit 3 title).
    const unitText = {};
    rows.forEach((r, i) => { if (tag[i]) { const k = tag[i].join('.'); unitText[k] = (unitText[k] || '') + ' ' + r.content.toLowerCase(); } });
    const verifiedTitle = {};
    for (const k of Object.keys(unitText)) {
      const [p, n] = k.split('.').map(Number); const e = tocAt(p, n); if (!e) continue;
      const words = (e.title.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) || []);
      const hit = words.filter((w) => unitText[k].includes(w)).length;
      if (words.length && hit / words.length >= 0.5) verifiedTitle[k] = e.title;
    }
    // Multi-part books (History/Geography/Civics/Economics restart at unit 1): body part boundaries can drift,
    // so a title is attached only when the chunk itself carries the title words; otherwise the unit stays untitled.
    const multiPart = new Set(toc.map((e) => e.part)).size > 1;
    const ownsTitle = (content, title) => { const w = (title.toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) || []); const t = content.toLowerCase(); return w.length > 0 && w.filter((x) => t.includes(x)).length / w.length >= 0.6; };
    rows.forEach((r, i) => {
      if (!tag[i]) return;
      const t = verifiedTitle[tag[i].join('.')] || null;
      chunks[r.id] = { part: tag[i][0], unit: tag[i][1], title: t && (!multiPart || ownsTitle(r.content, t)) ? t : null, conf: conf[i], multiPart };
    });
    const assigned = Object.keys(chunks).length;
    map[d.source_id] = { kind: 'full_book', book: d.book_title, class_level: d.class_level, subject: d.subject, language: d.language, toc, chunks };
    report.push({ source_id: d.source_id, board: 'samacheer', language: d.language, total: rows.length, tocUnits: toc.length, unitsSeen: new Set(Object.values(chunks).map((c) => `${c.part}.${c.unit}`)).size, titled: Object.values(chunks).filter((c) => c.title).length, assigned, pct: rows.length ? +(assigned / rows.length).toFixed(2) : 0 });
    console.log(report.at(-1));
  }
  fs.writeFileSync(path.join(CACHE, 'chapter-map.json'), JSON.stringify(map));
  const sam = report.filter((r) => r.board === 'samacheer');
  const tot = sam.reduce((t, r) => t + r.total, 0), asg = sam.reduce((t, r) => t + r.assigned, 0);
  const summary = { ncertChapterSources: report.filter((r) => r.board === 'ncert').length, samacheerBooks: sam.length, samacheerChunks: tot, samacheerAssigned: asg, samacheerPct: +(asg / tot).toFixed(3), booksWithToc: sam.filter((r) => r.tocUnits > 0).length };
  fs.writeFileSync(path.join(__dirname, 'review', 'chapter-recovery-report.json'), JSON.stringify({ summary, books: report }, null, 1));
  console.log(summary);
})().catch((e) => { console.error(e); process.exit(1); });
