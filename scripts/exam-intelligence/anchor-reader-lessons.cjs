// English readers (2026-12-08): map passages to lessons by printed page number against the official contents
// (.cache/reader-contents.json from parse-reader-contents.py). Read-only on the database.
// A passage's page = the number it starts with, accepted only if it fits the running page sequence (no jumps back,
// no jump of more than 12 pages). Lesson = the last lesson starting on or before that page; the last lesson ends
// 40 pages after it starts. A passage with no usable page takes a lesson only if the passages on both sides agree.
// Key: part = slot within the unit (0 Prose, 1 Poem, 2 Supplementary, 3 other), unit = the book's unit number,
// so cards read "U1 Prose: His First Flight". Merges into .cache/unit-map-anchor.json (other books untouched).
require('dotenv').config({ path: require('path').join(__dirname, '../../.env'), quiet: true });
const fs = require('fs'), path = require('path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}` };
const contents = require('./.cache/reader-contents.json');
const BOOKS = {
  'class-10/english/english/book.pdf': ['samacheer-class-10-english-english-book-pdf'],
  'class-11/english/english/book.pdf': ['samacheer-class-11-english-english-book-pdf'],
  'class-11/communicative-english/english/book.pdf': ['samacheer-class-11-communicative-english-english-book-pdf'],
  'class-12/communicative-english/english/book.pdf': ['samacheer-class-12-communicative-english-english-book-pdf'],
  'class-12/english/english/book.pdf': ['samacheer-class-12-english-english-book-pdf'],
  'class-9/english/english/book.pdf': ['samacheer-class-9-english-english-book-pdf', 'samacheer-class-9-english-english-english-english-full-9th-20english-text-pdf'],
};
const SLOT = { Prose: 0, Poem: 1, Supplementary: 2 };
(async () => {
  const AP = path.join(__dirname, '.cache', 'unit-map-anchor.json');
  const anchor = fs.existsSync(AP) ? JSON.parse(fs.readFileSync(AP, 'utf8')) : {};
  const report = [];
  for (const [rel, sids] of Object.entries(BOOKS)) {
    const lessons = (contents[rel] || []).slice().sort((a, b) => a.page - b.page);
    if (lessons.length < 6) { console.log('skip', rel, 'contents too short'); continue; }
    for (const sid of sids) {
      const rows = [];
      for (let from = 0; ; from += 1000) { const j = await (await fetch(`${U}/rest/v1/textbook_chunks?source_id=eq.${sid}&select=id,content&order=id`, { headers: { ...H, Range: `${from}-${from + 999}` } })).json(); rows.push(...j); if (j.length < 1000) break; }
      const lastPage = lessons[lessons.length - 1].page + 25;
      // End matter (author/reviewer lists, the lesson-author index) stops the mapping: it and everything after stay at book level.
      let ended = false;
      let prev = null; const page = rows.map((r) => {
        if (ended || /List of Authors|Authors and Reviewers|His First Flight - Liam|Acknowledgement|Students will be able to\s+Listen/.test(String(r.content)) || /^\s*(Page\s*\d+\s*)?Listening Passages/.test(String(r.content))) { ended = true; return -1; }
        // "37 time of…", "English 6 …", or (12th) "The Castle Page 19 …" / "General English Page 20 …"
        const m = String(r.content).match(/^\s*(?:English\s*)?(\d{1,3})(?=\s|[A-Z])/) || String(r.content).slice(0, 70).match(/Page\s*(\d{1,3})\b/); if (!m) return null; const p = +m[1];
        if (p < lessons[0].page || p > lastPage) return null;
        if (prev != null && (p < prev || p > prev + 12)) return null;
        prev = p; return p;
      });
      const lessonAt = (p) => { let L = null; for (const l of lessons) if (l.page <= p) L = l; return L; };
      // kind 'End' entries in the contents (e.g. "Listening Passages 134") mark where lessons stop.
      const lab = page.map((p) => { const l = p == null ? null : lessonAt(p); return l && l.kind === 'End' ? null : l; });
      for (let i = 0; i < rows.length; i++) {
        if (lab[i]) continue;
        let a = null, c = null;
        for (let k = i - 1; k >= 0; k--) if (page[k] != null) { a = lab[k]; break; }
        for (let k = i + 1; k < rows.length; k++) if (page[k] != null) { c = lab[k]; break; }
        if (a && a === c) lab[i] = a;
      }
      const amap = {}; const counts = new Map();
      rows.forEach((r, i) => { const l = lab[i]; if (!l) return; const part = SLOT[l.kind] ?? 3; amap[r.id] = { part, unit: l.unit, title: l.kind === 'Chapter' ? l.title : `${l.kind}: ${l.title}` }; counts.set(`${l.unit} ${l.kind}`, (counts.get(`${l.unit} ${l.kind}`) || 0) + 1); });
      anchor[sid] = amap;
      const missing = lessons.filter((l) => !counts.get(`${l.unit} ${l.kind}`)).map((l) => `${l.unit} ${l.kind}`);
      const line = `${sid.replace('samacheer-', '').padEnd(60)} ${Object.keys(amap).length}/${rows.length} passages, ${counts.size}/${lessons.length} lessons${missing.length ? ' (no passages: ' + missing.join(', ') + ')' : ''}`;
      console.log(line); report.push(line);
    }
  }
  fs.writeFileSync(AP, JSON.stringify(anchor));
  fs.writeFileSync(path.join(__dirname, 'review', 'reader-lessons-report.json'), JSON.stringify(report, null, 1));
})();
