// Map each English Samacheer source_id to its raw PDF under C:\edu4bharat\raw\samacheer (read-only, 2026-12-08).
// source_id = "samacheer-" + the PDF's relative path with / _ and spaces turned into "-" and ".pdf" into "-pdf".
// Usage: node samacheer-pdf-map.cjs <out json>   also writes the English passages per mapped source to <out>.chunks.json
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env'), quiet: true });
const fs = require('fs');
const path = require('path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY, H = { apikey: K, Authorization: `Bearer ${K}` };
const ROOT = 'C:/edu4bharat/raw/samacheer';
const pdfs = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (f.toLowerCase().endsWith('.pdf')) pdfs.push(path.relative(ROOT, p).split(path.sep).join('/'));
  }
})(ROOT);
const slug = (r) => ('samacheer-' + r.replace(/\.pdf$/i, '-pdf').replace(/[/_ ]+/g, '-')).replace(/-+/g, '-').toLowerCase();
(async () => {
  const docs = await (await fetch(`${U}/rest/v1/textbook_source_documents?board=eq.samacheer&language=eq.english&select=source_id`, { headers: H })).json();
  const ids = new Set(docs.map((d) => d.source_id));
  const map = {};
  for (const p of pdfs) { const s = slug(p); if (ids.has(s)) map[s] = path.join(ROOT, p); }
  console.log('english sources', ids.size, 'matched', Object.keys(map).length);
  console.log('unmatched', [...ids].filter((i) => !map[i]));
  const chunks = {};
  for (const s of Object.keys(map)) {
    let from = 0;
    for (;;) {
      const d = await (await fetch(`${U}/rest/v1/textbook_chunks?source_id=eq.${encodeURIComponent(s)}&select=content&order=id`, { headers: { ...H, Range: `${from}-${from + 999}` } })).json();
      if (!Array.isArray(d) || !d.length) break;
      (chunks[s] ||= []).push(...d.map((x) => x.content));
      from += d.length; if (d.length < 1000) break;
    }
  }
  fs.writeFileSync(process.argv[2], JSON.stringify(map, null, 1));
  fs.writeFileSync(process.argv[2] + '.chunks.json', JSON.stringify(chunks));
  console.log('passages fetched', Object.values(chunks).reduce((a, x) => a + x.length, 0));
})();
