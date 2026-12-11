require('dotenv').config();
const fs = require('fs');
const path = require('path');

// Variant of ocr-paper.cjs for papers where the ONLY available official source is a
// hand-marked scanned copy of the question booklet itself (TNPSC's old-style "tentative
// key" hosting for some pre-2016 exams: they scanned the booklet with the correct option
// circled/ticked in pen, instead of publishing a separate typed Q#->letter table).
// This script extracts BOTH the question (same as ocr-paper.cjs) AND which option has a
// hand-drawn tick/circle mark on THIS SPECIFIC SCAN. This is a bounded computer-vision
// read (locating a mark), not a knowledge-guess — same spot-check discipline as the
// question-text OCR applies before trusting it (see HANDOFF.md "cross-verify" gotchas).
//
// Usage: node scripts/ocr-paper-with-tick.cjs <imageDir> <startPage> <endPage> <startQ> <outBatchFile> <outKeyFile>
const [,,imageDir,startPageS,endPageS,startQS,outFile,outKeyFile] = process.argv;
const startPage = +startPageS, endPage = +endPageS, startQ = +startQS;

const API_KEY = (process.env.OPENROUTER_API_KEYS || '').split(',')[0]?.trim() || process.env.OPENROUTER_API_KEY;
const MODEL = 'google/gemini-2.5-flash';

const PROMPT = `You are transcribing an English-medium TNPSC exam page (bilingual paper; ONLY transcribe the ENGLISH portion, ignore Tamil text above/below it).

This scanned page has the CORRECT option hand-marked in pen (a circle, tick, checkmark, or the option letter/text circled) for each question — you must find and report which option (A/B/C/D) is marked, in addition to the question text.

Extract every numbered MCQ visible on this page. For each question return:
- n: the question number (integer)
- subj: best-guess subject label (General Science, History, Indian Polity, Indian Economy, Indian Geography, Aptitude & Mental Ability, Current Affairs, Science & Technology, Indian Culture, General Knowledge)
- q: the exact English question text (preserve wording verbatim; for "Match the following" questions inline the list items and options)
- o: array of exactly 4 option strings in A,B,C,D order as printed
- tick: the letter (A/B/C/D) of the option that has a hand-drawn mark on it, or null if you cannot find a clear mark for this question. Be conservative — if the mark is ambiguous or you are not confident, return null rather than guessing.

Do NOT include an answer unless it's the OBSERVED hand mark — never infer the answer from your own knowledge of the subject. Do NOT guess or invent question text you cannot read clearly; if a question is unreadable, omit it entirely.

Return ONLY a JSON array, no markdown fences, no commentary. Example:
[{"n":12,"subj":"General Science","q":"...","o":["...","...","...","..."],"tick":"B"}]`;

async function ocrPage(imgPath) {
  const b64 = fs.readFileSync(imgPath).toString('base64');
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: PROMPT },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } },
        ],
      }],
      temperature: 0,
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`API error ${res.status}: ${t.slice(0, 300)}`);
  }
  const data = await res.json();
  let text = data.choices?.[0]?.message?.content || '';
  text = text.trim().replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(text);
  } catch (e) {
    console.log(`  PARSE FAIL on ${path.basename(imgPath)}: ${e.message}`);
    console.log('  raw:', text.slice(0, 500));
    return [];
  }
}

(async () => {
  if (!imageDir || !startPage || !endPage || !startQ || !outFile || !outKeyFile) {
    console.log('args: <imageDir> <startPage> <endPage> <startQ> <outBatchFile> <outKeyFile>');
    return;
  }
  if (!API_KEY) { console.log('OPENROUTER_API_KEYS/OPENROUTER_API_KEY missing from .env'); return; }

  const all = [];
  const key = {};
  for (let p = startPage; p <= endPage; p++) {
    const fname = `paper_p${String(p).padStart(2, '0')}.png`;
    const fpath = path.join(imageDir, fname);
    if (!fs.existsSync(fpath)) { console.log(`  SKIP missing ${fname}`); continue; }
    process.stdout.write(`  OCR ${fname} ... `);
    try {
      const qs = await ocrPage(fpath);
      const kept = qs.filter(q => q.n >= startQ && Array.isArray(q.o) && q.o.length === 4 && q.q);
      for (const q of kept) {
        all.push({ n: q.n, subj: q.subj, q: q.q, o: q.o });
        if (q.tick && /^[A-D]$/.test(q.tick)) key[String(q.n)] = q.tick;
      }
      console.log(`${kept.length} questions, ${kept.filter(q=>q.tick).length} with a tick`);
    } catch (e) {
      console.log('ERROR', e.message);
    }
  }
  all.sort((a, b) => a.n - b.n);
  fs.writeFileSync(outFile, JSON.stringify(all, null, 2));
  fs.writeFileSync(outKeyFile, JSON.stringify(key, null, 2));
  console.log(`\nWrote ${all.length} questions to ${outFile}`);
  console.log(`Wrote ${Object.keys(key).length} tick-derived key entries to ${outKeyFile}`);
  console.log('Q#s:', all.map(q => q.n).join(','));
})();
