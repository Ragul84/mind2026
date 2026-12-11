// Read-only: caches textbook passages (with gte-small vectors) from sources that have a verified chapter title.
// Only these passages can ever back a textbook reference, so semantic search runs locally over them
// (the match_textbook_chunks_gte RPC hits the 8s statement timeout).
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY; const H = { apikey: K, Authorization: `Bearer ${K}` };
(async () => {
  const ch = await (await fetch(`${U}/rest/v1/textbook_source_chapters?select=source_id,chapter_title,verification_status`, { headers: H })).json();
  const src = [...new Set(ch.filter((c) => c.chapter_title && /verified/.test(c.verification_status || '')).map((c) => c.source_id))];
  const out = [];
  for (const s of src) {
    for (let from = 0; ; from += 200) {
      const r = await fetch(`${U}/rest/v1/textbook_chunks?select=id,source_id,board,class_level,subject,language,content,embedding_gte&source_id=eq.${encodeURIComponent(s)}&order=id`, { headers: { ...H, Range: `${from}-${from + 199}` } });
      if (!r.ok) throw new Error(`${s} ${r.status}`);
      const rows = await r.json();
      for (const x of rows) if (x.embedding_gte) out.push({ ...x, embedding_gte: JSON.parse(x.embedding_gte).map((v) => +v.toFixed(5)) });
      if (rows.length < 200) break;
    }
  }
  fs.writeFileSync(path.join(__dirname, '.cache', 'verified-chunks.json'), JSON.stringify(out));
  console.log('sources', src.length, 'chunks with vectors', out.length);
})().catch((e) => { console.error(e); process.exit(1); });
