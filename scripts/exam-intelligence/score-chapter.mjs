// Offline: score every passage of one chapter for a question with the deployed scoring code.
// Usage: node score-chapter.mjs "<question>" <chapter_id | src:<source_id>>
import 'dotenv/config';
import { scoreEvidenceChunk, buildTextbookRetrievalBundle, passageMentionsQueryTopic } from '../../supabase/functions/miga_stream/retrieval-scoring.ts';
const [q, chapterId] = process.argv.slice(2);
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY, H = { apikey: K, Authorization: 'Bearer ' + K };
const prov = chapterId.startsWith('src:') ? null : await (await fetch(`${U}/rest/v1/textbook_chunk_provenance?chapter_id=eq.${chapterId}&select=chunk_id`, { headers: H })).json();
const ids = prov ? prov.map((p) => `"${p.chunk_id}"`).join(',') : '';
const rows = await (await fetch(`${U}/rest/v1/textbook_chunks?${prov ? `id=in.(${ids})` : `source_id=eq.${chapterId.slice(4)}`}&select=id,source_id,board,class_level,subject,chapter,language,chunk_type,content`, { headers: H })).json();
const b = buildTextbookRetrievalBundle(q);
console.log('bundle', JSON.stringify({ exact: b.exactPhrase, terms: b.terms }));
for (const r of rows.sort((a, c) => a.id.localeCompare(c.id))) {
  const s = scoreEvidenceChunk(q, r, 'samacheer', 10, b);
  console.log(r.id.slice(-4), s.score.toFixed(1), s.directEnough ? 'D' : '-', s.nearMissEnough ? 'N' : '-', s.blockedStructure ? 'B' : '-', passageMentionsQueryTopic(q, r.content) ? 'T' : '-', r.content.replace(/\s+/g, ' ').slice(0, 60));
}
