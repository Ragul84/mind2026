// Verifies pyq-embed reproduces textbook_chunks.embedding_gte (same model, dims, normalisation)
// and that the function refuses non-service-role callers. Read-only.
require('dotenv').config({ quiet: true });
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY, A = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const T = process.env.PYQ_EMBED_TOKEN || require('node:fs').readFileSync(process.env.PYQ_EMBED_TOKEN_FILE, 'utf8').trim();
const call = (tok, texts) => fetch(`${U}/functions/v1/pyq-embed`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ texts }) });
(async () => {
  console.log('anon ->', (await call(A, ['x'])).status, '| service key ->', (await call(K, ['x'])).status, '| no token ->', (await call('', ['x'])).status, '| GET ->', (await fetch(`${U}/functions/v1/pyq-embed`)).status);
  const r = await fetch(`${U}/rest/v1/textbook_chunks?select=id,content,embedding_gte&id=in.(samacheer-class-8-english-english-english-english-full-8th-science-english-20medium-text-pdf:0620,ncert-class-7-social-science-exploring-society-india-and-beyond-part-i-en-chapter-10-pdf:0026)`, { headers: { apikey: K, Authorization: `Bearer ${K}` } });
  const rows = (await r.json()).filter((x) => x.embedding_gte); if (!rows.length) throw new Error('no rows');
  const res = await (await call(T, rows.map((x) => x.content))).json();
  rows.forEach((row, i) => {
    const s = typeof row.embedding_gte === 'string' ? JSON.parse(row.embedding_gte) : row.embedding_gte, e = res.embeddings[i];
    const dot = s.reduce((t, v, j) => t + v * e[j], 0), ns = Math.hypot(...s), ne = Math.hypot(...e);
    console.log(row.id.slice(0, 50), 'dims', s.length, e.length, '| stored norm', ns.toFixed(4), '| cosine', (dot / ns / ne).toFixed(5), '| len', row.content.length);
  });
})();
