// Probe (2026-12-08): run the real evidence excerpt + answer-support check on one live question's answer and chunk.
// Usage: node scripts/exam-intelligence/probe-support.mjs "<question>"
import 'dotenv/config';
import { evidenceExcerpt, answerSupportsCitation, buildTextbookRetrievalBundle } from '../../supabase/functions/miga_stream/retrieval-scoring.ts';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL, anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const q = process.argv[2];
const r = await fetch(url + '/functions/v1/miga_stream', { method: 'POST', headers: { 'content-type': 'application/json', apikey: anon, authorization: 'Bearer ' + anon }, body: JSON.stringify({ user_id: 'x', messages: [{ role: 'user', content: q }], mode: 'chat' }) });
const d = r.headers.get('x-miga-ground-diag') || ''; const t = await r.text();
let ans = ''; for (const l of t.split(/\r?\n/)) if (l.startsWith('data: {"token"')) ans += JSON.parse(l.slice(6)).token;
const top = (d.match(/top=(\S+)/) || [])[1];
const c = (await (await fetch(url + '/rest/v1/textbook_chunks?id=eq.' + encodeURIComponent(top) + '&select=content', { headers: { apikey: K, Authorization: 'Bearer ' + K } })).json())[0];
const b = buildTextbookRetrievalBundle(q); console.log('BUNDLE', JSON.stringify(b).slice(0,300)); const ex = evidenceExcerpt(c.content, b);
console.log(d); console.log((t.match(/: evidence-diag.*/) || [''])[0]);
console.log('EXCERPT:', JSON.stringify(ex).slice(0, 400));
console.log('support(1):', answerSupportsCitation(ans, String(ex?.text ?? ex), 1), 'support(2):', answerSupportsCitation(ans, String(ex?.text ?? ex), 2));
