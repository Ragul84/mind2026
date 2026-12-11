// Tamil retrieval test: gte-small (live pyq-embed) vs multilingual-e5-small (local), same 1531 passages.
import fs from 'node:fs';
import { pipeline } from '@huggingface/transformers';
const [chunksFile, pyqFile, envFile, tokFile, outFile] = process.argv.slice(2);
const env = Object.fromEntries(fs.readFileSync(envFile, 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
const U = env.EXPO_PUBLIC_SUPABASE_URL, T = fs.readFileSync(tokFile, 'utf8').trim();
const chunks = JSON.parse(fs.readFileSync(chunksFile, 'utf8')).filter((c) => c.embedding_gte);
const pyqs = JSON.parse(fs.readFileSync(pyqFile, 'utf8')).filter((x) => /-tamil$/.test(x.source_id) && (x.question_text || '').length > 35);
const qs = pyqs.filter((_, i) => i % Math.floor(pyqs.length / 23) === 0).slice(0, 23).map((x) => ({ id: x.id, text: x.question_text }));
qs.push({ id: 'bench-wwi', text: 'முதல் உலகப்போர் காரணங்கள்' }, { id: 'bench-fr', text: 'இந்திய அரசியலமைப்பு அடிப்படை உரிமைகள்' });
const gte = async (t) => { const r = await fetch(`${U}/functions/v1/pyq-embed`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [t.slice(0, 2000)] }) }); return (await r.json()).embeddings[0]; };
const ext = await pipeline('feature-extraction', 'Xenova/multilingual-e5-small', { dtype: 'q8' });
const e5 = async (t) => Array.from((await ext(t, { pooling: 'mean', normalize: true })).data);
const t0 = Date.now(); const pe5 = [];
for (let i = 0; i < chunks.length; i++) { pe5.push(await e5('passage: ' + chunks[i].content.slice(0, 1500))); if (i % 300 === 0) console.log('e5 passages', i, ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
const dot = (a, b) => { let d = 0; for (let k = 0; k < a.length; k++) d += a[k] * b[k]; return d; };
const top = (v, P) => P.map((p, i) => [dot(v, p), i]).sort((a, b) => b[0] - a[0]).slice(0, 3);
const res = [];
for (const q of qs) {
  const vg = await gte(q.text), ve = await e5('query: ' + q.text);
  const f = (arr) => arr.map(([s, i]) => ({ s: +s.toFixed(3), src: chunks[i].source_id.replace('samacheer-', '').replace('-book-pdf', ''), text: chunks[i].content.replace(/\s+/g, ' ').slice(0, 220) }));
  res.push({ id: q.id, q: q.text.replace(/\s+/g, ' ').slice(0, 200), gte: f(top(vg, chunks.map((c) => c.embedding_gte))), e5: f(top(ve, pe5)) });
}
fs.writeFileSync(outFile, JSON.stringify(res, null, 1));
console.log('done', res.length, 'queries; e5 passage time', ((Date.now() - t0) / 1000).toFixed(0) + 's');
