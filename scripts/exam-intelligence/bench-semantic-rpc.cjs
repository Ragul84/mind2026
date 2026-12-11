// Latency / timeout / result check of the production RPC match_textbook_chunks_gte (what MIGA calls).
// Usage: node bench-semantic-rpc.cjs <label>  -> appends to review/semantic-rpc-bench.json
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const T = process.env.PYQ_EMBED_TOKEN || fs.readFileSync(process.env.PYQ_EMBED_TOKEN_FILE, 'utf8').trim();
const Q = [
  ['Which article of the Constitution abolishes untouchability?', 'english', null, /untouchab|article 17/i],
  ['Directive Principles of State Policy are not enforceable by courts', 'english', null, /directive|non-justiciable/i],
  ['What causes the Indian monsoon and its retreat?', 'english', null, /monsoon/i],
  ['Process of photosynthesis in green plants', 'english', null, /photosynth/i],
  ['Biological oxygen demand and sewage treatment by microbes', 'english', null, /BOD|biological oxygen|sewage/i],
  ['Continental drift evidence from Brazil and West Africa rocks', 'english', null, /continental drift|brazil/i],
  ['Non-Cooperation Movement launched by Gandhi', 'english', null, /non-cooperation|non cooperation/i],
  ['Fundamental duties under Article 51A', 'english', 'ncert', /fundamental duties|51a/i],
  ['முதல் உலகப்போர் காரணங்கள்', 'tamil', null, /உலகப்போர்|உலகப் போர்/],
  ['இந்திய அரசியலமைப்பு அடிப்படை உரிமைகள்', 'tamil', 'samacheer', /உரிமை/],
];
(async () => {
  const label = process.argv[2] || 'run';
  const runs = [];
  for (const [text, lang, board, re] of Q) {
    const v = (await (await fetch(`${U}/functions/v1/pyq-embed`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [text] }) })).json()).embeddings[0];
    const t0 = Date.now();
    const r = await fetch(`${U}/rest/v1/rpc/match_textbook_chunks_gte`, { method: 'POST', headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query_embedding: v, match_count: 24, filter_language: lang, filter_board: board }) });
    const ms = Date.now() - t0; const body = await r.json().catch(() => null);
    const rows = Array.isArray(body) ? body : [];
    runs.push({ text, lang, board, status: r.status, ms, timeout: body?.code === '57014', results: rows.length, relevantInTop5: rows.slice(0, 5).filter((x) => re.test(x.content)).length, topSim: rows[0] ? +rows[0].similarity.toFixed(3) : null, topSource: rows[0]?.source_id || null });
    console.log(label, r.status, ms + 'ms', rows.length, 'rel@5', runs.at(-1).relevantInTop5, text.slice(0, 40));
  }
  const f = path.join(__dirname, 'review', 'semantic-rpc-bench.json');
  const all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  const ok = runs.filter((r) => r.status === 200);
  all[label] = { at: new Date().toISOString(), timeouts: runs.filter((r) => r.timeout).length, errors: runs.filter((r) => r.status !== 200).length, medianMs: runs.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(runs.length / 2)], relevantTop5: ok.reduce((t, r) => t + r.relevantInTop5, 0), runs };
  fs.writeFileSync(f, JSON.stringify(all, null, 1));
  console.log(label, { timeouts: all[label].timeouts, errors: all[label].errors, medianMs: all[label].medianMs, relevantTop5: all[label].relevantTop5 });
})();
