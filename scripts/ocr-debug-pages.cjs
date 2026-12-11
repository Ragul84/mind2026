require('dotenv').config();
const fs = require('fs');
const path = require('path');
const [,,imageDir,...pagesArg] = process.argv;
const pages = pagesArg.map(Number);
const API_KEY = (process.env.OPENROUTER_API_KEYS || '').split(',')[0]?.trim() || process.env.OPENROUTER_API_KEY;
const MODEL = 'google/gemini-2.5-flash';
const PROMPT = `You are transcribing an English-medium TNPSC exam page (bilingual paper; ONLY transcribe the ENGLISH portion, ignore Tamil text above/below it).
This scanned page has the CORRECT option hand-marked in pen for each question. Extract every numbered MCQ visible on this page (n, subj, q, o[4], tick letter or null).
Return ONLY a JSON array, no markdown fences. Example: [{"n":12,"subj":"...","q":"...","o":["...","...","...","..."],"tick":"B"}]`;

async function ocrPage(imgPath) {
  const b64 = fs.readFileSync(imgPath).toString('base64');
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } }] }], temperature: 0 }),
  });
  const data = await res.json();
  let text = data.choices?.[0]?.message?.content || '';
  text = text.trim().replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/```\s*$/, '');
  try { return JSON.parse(text); } catch (e) { return { parseError: e.message, raw: text.slice(0,300) }; }
}

(async () => {
  for (const p of pages) {
    const fname = `paper_p${String(p).padStart(2, '0')}.png`;
    const fpath = path.join(imageDir, fname);
    const r = await ocrPage(fpath);
    console.log(`=== page ${p} ===`);
    console.log(JSON.stringify(r.map ? r.map(x=>({n:x.n,tick:x.tick,q:(x.q||'').slice(0,60)})) : r, null, 1));
  }
})();
