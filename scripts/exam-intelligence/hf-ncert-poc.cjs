// Proof of concept: question-aware textbook retrieval with goenkalokesh/NCERT_MCQs (read-only, local).
// 1. Passage overlap: map each dataset passage to our own textbook_chunks (lexical candidates, 5-gram shingle overlap).
// 2. Question index: embed every dataset question (gte-small via pyq-embed); each points at its passage's matched chunk.
// 3. Benchmark on our PYQ set: compare chapter found via question->question neighbours with the chapter found by
//    the hybrid matcher, on the questions whose chapter was confirmed or reviewed.
// Usage: node hf-ncert-poc.cjs <hf-ncert-parsed.json> <hybrid-report.json>
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const T = process.env.PYQ_EMBED_TOKEN || fs.readFileSync(process.env.PYQ_EMBED_TOKEN_FILE, 'utf8').trim();
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const CACHE = path.join(__dirname, '.cache');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [,, parsedPath, hybridPath] = process.argv;
const norm = (s) => String(s).toLowerCase().replace(/-\s+/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const shingles = (s, n = 5) => { const w = norm(s).split(' '); const out = new Set(); for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' ')); return out; };
async function embed(text) {
  for (let a = 0; a < 4; a++) {
    try { const r = await fetch(`${U}/functions/v1/pyq-embed`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [text] }) }); if (r.ok) { const v = (await r.json()).embeddings[0]; if (v) return v; } } catch { /* retry */ }
    await sleep(1500 * (a + 1));
  }
  return null;
}
async function lexical(q) {
  for (let a = 0; a < 3; a++) {
    try { const r = await fetch(`${U}/rest/v1/rpc/match_textbook_chunks_lexical`, { method: 'POST', headers: H, body: JSON.stringify({ query_text: q, match_count: 15, filter_language: 'english' }) }); if (r.ok) return r.json(); } catch { /* retry */ }
    await sleep(1500);
  }
  return [];
}
const dot = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; };
(async () => {
  const data = JSON.parse(fs.readFileSync(parsedPath, 'utf8'));
  const cacheFile = path.join(CACHE, 'hf-ncert-index.json');
  let index = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : null;
  if (!index) {
    // 1. passage -> our chunk
    const passageMap = [];
    for (const [i, p] of data.passages.entries()) {
      const words = norm(p).split(' ').filter((w) => w.length > 5);
      const q = [...new Set(words)].slice(0, 10).join(' or ');
      const cands = await lexical(q);
      const P = shingles(p);
      let best = null;
      for (const c of cands) { const C = shingles(c.content); let inter = 0; C.forEach((x) => { if (P.has(x)) inter++; }); const cov = C.size ? inter / C.size : 0; if (!best || cov > best.cov) best = { id: c.id, source_id: c.source_id, board: c.board, class_level: c.class_level, cov: +cov.toFixed(3) }; }
      passageMap.push(best);
      if (i % 20 === 0) console.log('passages', i);
    }
    // 2. embed questions
    const qs = [];
    for (const [k, q] of data.questions.entries()) { const v = await embed(q.q); if (v) qs.push({ p: q.p, q: q.q, v: v.map((x) => +x.toFixed(5)) }); if (k % 200 === 0) console.log('questions', k); }
    index = { passageMap, qs };
    fs.writeFileSync(cacheFile, JSON.stringify(index));
  }
  const pm = index.passageMap;
  const overlap = pm.filter((m) => m && m.cov >= 0.5).length;
  console.log(`passages ${pm.length} · matched to our chunk with >=50% 5-gram overlap: ${overlap} · median cov ${pm.map((m) => m?.cov || 0).sort((a, b) => a - b)[Math.floor(pm.length / 2)]}`);
  const bySource = {}; pm.forEach((m) => { if (m && m.cov >= 0.5) bySource[m.source_id] = (bySource[m.source_id] || 0) + 1; });
  console.log('covered textbook sources', Object.keys(bySource).length, Object.entries(bySource).slice(0, 12));

  // 3. benchmark
  const hybrid = JSON.parse(fs.readFileSync(hybridPath, 'utf8')).results;
  const review = JSON.parse(fs.readFileSync(path.join(__dirname, 'review/hybrid-473-review.json'), 'utf8')).items;
  const verdict = Object.fromEntries(review.map((r) => [r.id, r.verdict]));
  const pyqs = new Map(JSON.parse(fs.readFileSync(path.join(CACHE, 'pyqs.json'), 'utf8')).map((p) => [p.id, p]));
  let inScope = 0, hits = 0, agreeHybrid = 0, onReviewed = 0, rightOnReviewed = 0; const examples = [];
  for (const h of hybrid) {
    if (h.status === 'not_scoped') continue;
    const p = pyqs.get(h.id); if (!p) continue;
    const v = await embed(`${p.question_text}`.slice(0, 2000)); if (!v) continue;
    let best = null; for (const q of index.qs) { const s = dot(v, q.v); if (!best || s > best.s) best = { s, q }; }
    const m = pm[best.q.p];
    if (best.s < 0.88 || !m || m.cov < 0.5) continue;
    inScope++; hits++;
    if (h.chapter && h.chapter.source_id === m.source_id) agreeHybrid++;
    if (verdict[h.id]) { onReviewed++; if ((verdict[h.id] !== 'wrongChapter' && h.chapter.source_id === m.source_id) || (verdict[h.id] === 'wrongChapter' && h.chapter.source_id !== m.source_id)) rightOnReviewed++; }
    if (examples.length < 8) examples.push({ id: h.id, sim: +best.s.toFixed(3), pyq: p.question_text.slice(0, 110), datasetQ: best.q.q.slice(0, 110), chunk: m.source_id, hybridChapter: h.chapter?.source_id || null, verdict: verdict[h.id] || null });
  }
  const summary = { benchmarkQuestions: hybrid.filter((h) => h.status !== 'not_scoped').length, pyqsWithDatasetNeighbour088: hits, agreeWithHybridChapter: agreeHybrid, onReviewedItems: onReviewed, consistentWithReview: rightOnReviewed };
  fs.writeFileSync(path.join(__dirname, 'review/hf-ncert-poc-report.json'), JSON.stringify({ dataset: 'goenkalokesh/NCERT_MCQs', passages: pm.length, questions: index.qs.length, passageOverlap50: overlap, coveredSources: Object.keys(bySource).length, summary, examples }, null, 1));
  console.log(summary); console.log(examples);
})().catch((e) => { console.error(e); process.exit(1); });
