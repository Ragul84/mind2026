// Read-only, paced: caches Tamil-medium Samacheer passages (Tamil-language + social-science books) with their
// current gte vectors, for the multilingual embedding test. 200 rows per request, 1 s apart.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY; const H = { apikey: K, Authorization: `Bearer ${K}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const docs = JSON.parse(fs.readFileSync(path.join(__dirname, '.cache', 'source-docs.json'), 'utf8')).filter((d) => d.language === 'tamil' && /^(tamil|social-science|history)$/.test(d.subject));
  const out = [];
  for (const d of docs) {
    for (let from = 0; ; from += 200) {
      const r = await fetch(`${U}/rest/v1/textbook_chunks?select=id,source_id,class_level,subject,content,embedding_gte&source_id=eq.${encodeURIComponent(d.source_id)}&order=id`, { headers: { ...H, Range: `${from}-${from + 199}` } });
      if (!r.ok) throw new Error(`${d.source_id} ${r.status}`);
      const rows = await r.json();
      for (const x of rows) out.push({ ...x, embedding_gte: x.embedding_gte ? JSON.parse(x.embedding_gte).map((v) => +v.toFixed(5)) : null });
      await sleep(1000);
      if (rows.length < 200) break;
    }
    console.log(d.source_id, out.length);
  }
  fs.writeFileSync(path.join(__dirname, '.cache', 'tamil-sample-chunks.json'), JSON.stringify(out));
  console.log('passages', out.length, 'with gte', out.filter((x) => x.embedding_gte).length);
})().catch((e) => { console.error(e); process.exit(1); });
