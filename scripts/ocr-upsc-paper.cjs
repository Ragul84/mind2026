require('dotenv').config();
const fs = require('fs');

// Usage: node scripts/ocr-upsc-paper.cjs <imageDir> <pagesCsv> <outFile>
// pagesCsv: comma-separated list of ENGLISH page numbers to OCR (e.g. "3,5,7,9")
const [,,imageDir,pagesCsv,outFile] = process.argv;
const pages = pagesCsv.split(',').map(Number);

const API_KEY = (process.env.OPENROUTER_API_KEYS || '').split(',')[0]?.trim() || process.env.OPENROUTER_API_KEY;
const MODEL = 'google/gemini-2.5-flash';

const PROMPT = `You are transcribing an English page from a UPSC Civil Services Prelims General Studies Paper I exam booklet. The page has a 2-column layout, each column containing several numbered MCQs.

Extract every numbered question visible on this page, in the exact printed order. For each question return:
- n: the question number exactly as printed (integer)
- q: the exact English question text, verbatim, including any numbered sub-statements (1., 2., 3.) inlined as part of the text with line breaks replaced by " | "
- o: array of exactly 4 option strings in (a),(b),(c),(d) order as printed, verbatim (strip the leading "(a)" label itself, just the option text)

Do NOT include any answer/correct option — only the question and options, verbatim from the page. Do NOT guess or invent text you cannot read clearly.

Return ONLY a JSON array, no markdown fences, no commentary. Example:
[{"n":8,"q":"...","o":["...","...","...","..."]}]`;

async function ocrPage(imgPath) {
  const b64 = fs.readFileSync(imgPath).toString('base64');
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: PROMPT },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } },
        ],
      }],
      max_tokens: 4000,
      temperature: 0,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text().catch(()=>'')}`);
  const data = await res.json();
  let content = data?.choices?.[0]?.message?.content || '[]';
  content = content.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
  const start = content.indexOf('[');
  const end = content.lastIndexOf(']');
  if (start >= 0 && end > start) content = content.slice(start, end + 1);
  return JSON.parse(content);
}

(async () => {
  const all = [];
  for (const p of pages) {
    const imgPath = `${imageDir}/paper_p${String(p).padStart(2,'0')}.png`;
    if (!fs.existsSync(imgPath)) { console.error('missing', imgPath); continue; }
    try {
      const items = await ocrPage(imgPath);
      console.error(`page ${p}: ${items.length} questions (n=${items.map(i=>i.n).join(',')})`);
      all.push(...items);
    } catch (e) {
      console.error(`page ${p} FAILED:`, e.message);
    }
  }
  all.sort((a,b) => a.n - b.n);
  fs.writeFileSync(outFile, JSON.stringify(all, null, 2));
  console.error(`wrote ${all.length} questions to ${outFile}`);
})();
