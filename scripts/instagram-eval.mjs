#!/usr/bin/env node
// Accuracy test for @mindgains_ai: runs every Reel/screenshot in a folder through
// the webhook's dry-run /eval route (same routing, media reading and persona as a
// live reply, nothing posted) and writes a review page to mark each answer.
//
// Usage: node scripts/instagram-eval.mjs <folder>
//   <folder>/clip.mp4 (or .jpg/.png/.webp/.mov/.webm) and optional clip.txt:
//     line 1 = the comment to ask (default: "@mindgains_ai will this come in the exam?")
//     rest   = the post caption, if any (a weak hint only; promotional captions are dropped)
//   Carousels: put slides in a subfolder <folder>/<case>/ (1.jpg, 2.jpg, ...) plus <folder>/<case>.txt.
//   A .txt with no matching media is caption-only: the bot must ask a clarifying question.
// Output: <folder>/eval-results.json and <folder>/eval-review.html
//
//        node scripts/instagram-eval.mjs --cases [--live] [--only=case1,case2]
//   Built-in regression cases (Delhi Sultanate "summarize" with a promotional
//   caption, no-caption Reel, low confidence, curly apostrophe, thread, DM) plus
//   the v3 cases in scripts/instagram-eval-cases.mjs (hero Aambala roast,
//   translations Tamil/French/Japanese, "5 more", send-to-DM on own vs others'
//   post, NEET hook with/without a verified PYQ, long video read from its cover)
//   and ~36 general-path cases (explain like I'm 10, make a quiz, which formula,
//   tamil la sollu, memory trick, compare with last year's question, memes,
//   off-topic, abusive, self-harm, a model that ignores the JSON format...).
//   They send a ready-made media_summary (no vision call) with dry_run, so they
//   cost nothing; v3 cases also send a canned model_output and simulate the
//   private-reply flag and PYQ lookup (/eval never sends anything). --live calls
//   the reply model instead (one short call per case).
//
//        node scripts/instagram-eval.mjs --local [--live] [--only=...]
//   Runs the v3 cases through the LOCAL code (supabase/functions/_shared) with
//   Deno: no deploy, no Meta calls, no database writes. --live uses the real
//   reply model on OpenRouter (OPENROUTER_API_KEY from .env).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkV3, V3_CASES } from './instagram-eval-cases.mjs';

if (process.argv.includes('--local')) {
  const harness = fileURLToPath(new URL('./instagram-eval-local.ts', import.meta.url));
  const extra = process.argv.slice(2).filter((a) => a !== '--local');
  // deno from PATH, else the default installer location (~/.deno/bin).
  const home = process.env.USERPROFILE || process.env.HOME || '';
  const local = path.join(home, '.deno', 'bin', process.platform === 'win32' ? 'deno.exe' : 'deno');
  const deno = process.env.DENO_BIN || (fs.existsSync(local) ? local : 'deno');
  const run = spawnSync(deno, ['run', '--allow-read', '--allow-write', '--allow-net', '--allow-env', harness, ...extra], { stdio: 'inherit' });
  process.exit(run.status ?? 1);
}

const CASES_MODE = process.argv.includes('--cases');
const LIVE = process.argv.includes('--live');
const folder = CASES_MODE ? (process.argv.find((a, i) => i > 1 && !a.startsWith('-')) || fs.mkdtempSync(path.join(process.env.TEMP || process.env.TMPDIR || '.', 'ig-eval-'))) : process.argv[2];
if (!folder || !fs.existsSync(folder)) { console.error('Usage: node scripts/instagram-eval.mjs <folder> | --cases [--live]'); process.exit(1); }

const DELHI = { topic: 'Delhi Sultanate dynasties', subject: 'History', key_points: ['Delhi Sultanate lasted 1206-1526 under five dynasties: Mamluk, Khalji, Tughlaq, Sayyid, Lodi.', 'Iltutmish introduced the iqta system and the silver tanka.', 'Alauddin Khalji introduced market reforms and price control.'], on_screen_text: 'DELHI SULTANATE 1206-1526. Slave dynasty. Khalji. Tughlaq. Sayyid. Lodi.', transcript_excerpt: '', is_educational: true, confidence: 0.9 };
const BUILTIN_CASES = [
  { case: 'delhi-sultanate-summarize-promo-caption', prompt: '@mindgains_ai summarize', caption: '🔥 Follow @upsc_notes for daily notes! Link in bio for our Prelims course 🚀 DM for discount #upsc #ias #notes #history', media_summary: DELHI, expect: { intent: 'POST_EXPLANATION', captionUsed: false, retrievalIncludes: 'Delhi Sultanate', maxChars: 300 } },
  { case: 'no-caption-reel', prompt: '@mindgains_ai explain', caption: '', media_summary: { topic: 'Article 21: Right to Life', subject: 'Polity', key_points: ['Article 21 protects life and personal liberty.'], transcript_excerpt: 'No person shall be deprived of life or personal liberty except by procedure established by law.', confidence: 0.85 }, expect: { intent: 'POST_EXPLANATION', retrievalIncludes: 'Article 21', maxChars: 300 } },
  { case: 'low-confidence-clarify', prompt: '@mindgains_ai summarise', caption: 'Delhi Sultanate notes', media_summary: { topic: '', key_points: [], confidence: 0.2 }, expect: { clarify: true } },
  { case: 'caption-only-clarify', prompt: '@mindgains_ai summarise', caption: 'Delhi Sultanate notes for UPSC', under_post: true, expect: { clarify: true } },
  { case: 'curly-apostrophe', prompt: '@mindgains_ai what’s this', media_summary: DELHI, expect: { intent: 'POST_EXPLANATION' } },
  { case: 'thread-summarise', prompt: 'summarise', thread: 'Student asked: notes?\nYou replied: The Delhi Sultanate had five dynasties.', media_summary: DELHI, expect: { intent: 'POST_EXPLANATION' } },
  { case: 'dm-shared-reel', prompt: 'explain this', surface: 'dm', media_summary: DELHI, expect: { intent: 'POST_EXPLANATION', maxChars: 600 } },
  { case: 'normal-question', prompt: '@mindgains_ai what is the difference between Article 32 and Article 226?', expect: { maxChars: 300 } },
];
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const ALL_CASES = [...BUILTIN_CASES, ...V3_CASES.map((c) => ({ ...c, v3: true }))];
const SELECTED_CASES = ONLY.length ? ALL_CASES.filter((c) => ONLY.includes(c.case)) : ALL_CASES;

const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/)
  .filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const URL_EVAL = `${env.EXPO_PUBLIC_SUPABASE_URL || 'https://yuntwerxahgmaoduxvqc.supabase.co'}/functions/v1/instagram-webhook/eval`;
const DEFAULT_PROMPT = '@mindgains_ai will this come in the exam?';
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' };
const MAX_BYTES = 20 * 1024 * 1024;

const results = [];
if (CASES_MODE) {
  for (const [i, c] of SELECTED_CASES.entries()) {
    process.stdout.write(`[${i + 1}/${SELECTED_CASES.length}] ${c.case} ... `);
    const row = { case: c.case, media: null, prompt: c.prompt, caption: c.caption || '' };
    try {
      const { expect, case: _name, v3, under_post_unreadable, ...body } = c;
      if (under_post_unreadable) body.under_post = true;
      // v3 cases: canned model output unless --live (the route is free either way).
      if (v3 && LIVE) delete body.model_output;
      const res = await fetch(URL_EVAL, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, dry_run: !LIVE && !v3 }), signal: AbortSignal.timeout(120_000) });
      const out = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      if (!res.ok || out.error) throw new Error(out.error || `HTTP ${res.status}`);
      const retrievalQuery = out.plan?.retrievalQuery ?? out.retrievalQuery ?? '';
      const captionUsed = out.plan?.captionUsed ?? out.captionUsed ?? false;
      const problems = v3 ? checkV3(c, out) : [];
      if (v3) { Object.assign(row, { intent: out.intent, mediaSummary: out.media?.topic || null, answer: out.answer, problems }); console.log(problems.length ? `FAIL: ${problems.join('; ')}` : 'ok'); if (out.answer) console.log(`    reply (${out.answer.length} chars): ${out.answer.replace(/\n/g, ' / ')}`); results.push(row); continue; }
      if (expect.clarify && !out.clarify) problems.push('expected a clarifying question');
      if (expect.intent && out.intent !== expect.intent) problems.push(`intent ${out.intent} != ${expect.intent}`);
      if (expect.captionUsed === false && captionUsed) problems.push('promotional caption was used');
      if (expect.retrievalIncludes && !String(retrievalQuery).includes(expect.retrievalIncludes)) problems.push(`retrieval query "${retrievalQuery}" misses "${expect.retrievalIncludes}"`);
      if (/greeting|instagram|politic|religio/i.test(String(retrievalQuery))) problems.push('persona leaked into retrieval query');
      if (out.answer && expect.maxChars && out.answer.length > expect.maxChars) problems.push(`answer ${out.answer.length} chars > ${expect.maxChars}`);
      if (out.answer && /^(hey|hi|hello)\b|scroll/i.test(out.answer)) problems.push('answer has a greeting/scroll opener');
      Object.assign(row, { intent: out.intent, mediaSummary: out.media?.topic || null, answer: out.answer || `(dry run) retrieval: ${retrievalQuery || '-'}`, problems });
      console.log(problems.length ? `FAIL: ${problems.join('; ')}` : 'ok');
      if (LIVE && out.answer) console.log(`    reply (${out.answer.length} chars): ${out.answer.replace(/\n/g, ' / ')}`);
    } catch (error) {
      row.error = String(error.message || error);
      console.log(`ERROR ${row.error}`);
    }
    results.push(row);
  }
}

const files = CASES_MODE ? [] : fs.readdirSync(folder).sort();
const slideDirs = new Set(files.filter((f) => fs.statSync(path.join(folder, f)).isDirectory()));
const bases = [...new Set(files.filter((f) => MIME[path.extname(f).toLowerCase()] || f.endsWith('.txt') || slideDirs.has(f)).map((f) => slideDirs.has(f) ? f : f.replace(/\.[^.]+$/, '')))]
  .filter((b) => !b.startsWith('eval-'));

for (const [i, base] of bases.entries()) {
  const media = files.find((f) => f.replace(/\.[^.]+$/, '') === base && MIME[path.extname(f).toLowerCase()]);
  const txt = files.includes(`${base}.txt`) ? fs.readFileSync(path.join(folder, `${base}.txt`), 'utf8').split(/\r?\n/) : [];
  const prompt = (txt[0] || '').trim() || DEFAULT_PROMPT;
  const caption = txt.slice(1).join('\n').trim();
  const row = { case: base, media: media || null, prompt, caption };
  process.stdout.write(`[${i + 1}/${bases.length}] ${base} ... `);
  try {
    const body = { prompt, caption, under_post: true };
    if (slideDirs.has(base)) {
      const slides = fs.readdirSync(path.join(folder, base)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      body.slides_base64 = slides.map((f) => fs.readFileSync(path.join(folder, base, f)).toString('base64'));
      body.mime = MIME[path.extname(slides[0] || '.jpg').toLowerCase()];
      row.media = `${base}/ (${slides.length} slides)`;
    } else if (media) {
      const bytes = fs.readFileSync(path.join(folder, media));
      if (bytes.length > MAX_BYTES) throw new Error(`file over 20 MB (${(bytes.length / 1048576).toFixed(1)} MB)`);
      body.media_base64 = bytes.toString('base64');
      body.mime = MIME[path.extname(media).toLowerCase()];
    }
    const res = await fetch(URL_EVAL, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180_000) });
    const out = await res.json().catch(async () => ({ error: `HTTP ${res.status}` }));
    if (!res.ok || out.error) throw new Error(out.error || `HTTP ${res.status}`);
    Object.assign(row, { intent: out.intent, mediaSummary: out.media ? [out.media.topic, ...(out.media.key_points || [])].filter(Boolean).join(' | ') : null, answer: out.answer, latencyMs: out.latencyMs });
    console.log(`${out.intent} (${out.latencyMs} ms)`);
  } catch (error) {
    row.error = String(error.message || error);
    console.log(`ERROR ${row.error}`);
  }
  results.push(row);
}

fs.writeFileSync(path.join(folder, 'eval-results.json'), JSON.stringify(results, null, 2));
fs.writeFileSync(path.join(folder, 'eval-review.html'), reviewPage(results));
console.log(`\nDone: ${results.filter((r) => !r.error).length}/${results.length} answered. Open ${path.join(folder, 'eval-review.html')}`);

function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function reviewPage(rows) {
  const cards = rows.map((r, i) => {
    const m = r.media && /slides\)$/.test(r.media) ? `<div class="nomedia">${esc(r.media)}</div>` : r.media ? (/\.(mp4|mov|webm)$/i.test(r.media) ? `<video src="${esc(r.media)}" controls muted></video>` : `<img src="${esc(r.media)}" alt="">`) : '<div class="nomedia">Caption only</div>';
    return `<article class="card" data-id="${esc(r.case)}">
  <div class="media">${m}</div>
  <div class="body">
    <div class="meta"><b>#${i + 1} ${esc(r.case)}</b> · <span class="pill">${esc(r.intent || 'error')}</span>${r.latencyMs ? ` · ${r.latencyMs} ms` : ''}</div>
    <p class="ask">💬 ${esc(r.prompt)}</p>
    ${r.caption ? `<p class="cap"><b>Caption:</b> ${esc(r.caption)}</p>` : ''}
    ${r.mediaSummary ? `<details><summary>What the bot saw</summary><p>${esc(r.mediaSummary)}</p></details>` : ''}
    <pre class="answer">${esc(r.error ? `ERROR: ${r.error}` : r.answer)}</pre>
    <div class="grade">
      <button data-v="ok">✅ Correct</button><button data-v="meh">⚠️ Partly</button><button data-v="bad">❌ Wrong</button>
      <input placeholder="What's wrong? (optional)">
    </div>
  </div>
</article>`;
  }).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>@mindgains_ai accuracy test</title>
<style>
:root{--bg:#f6f7fb;--card:#fff;--ink:#141a33;--muted:#667085;--line:#e4e7ef;--ok:#12b76a;--meh:#f79009;--bad:#f04438}
@media (prefers-color-scheme:dark){:root{--bg:#0f1220;--card:#181c2e;--ink:#eef0f7;--muted:#9aa3b8;--line:#2a2f45}}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
header{position:sticky;top:0;background:var(--card);border-bottom:1px solid var(--line);padding:12px 16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap;z-index:1}
h1{font-size:18px;margin:0}#score{color:var(--muted)}button{cursor:pointer;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:8px;padding:6px 10px;font:inherit}
main{max-width:1100px;margin:0 auto;padding:16px;display:grid;gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;display:grid;grid-template-columns:260px 1fr;overflow:hidden}
.media{background:#000;display:flex;align-items:center;justify-content:center}.media img,.media video{width:100%;max-height:420px;object-fit:contain}
.nomedia{color:#aaa;padding:40px}.body{padding:14px 16px;min-width:0}.meta{color:var(--muted)}.pill{background:var(--bg);border-radius:999px;padding:1px 8px}
.ask{font-weight:600}.cap{color:var(--muted);font-size:13px}.answer{white-space:pre-wrap;font:14px/1.5 system-ui,sans-serif;background:var(--bg);border-radius:10px;padding:10px}
.grade{display:flex;gap:8px;flex-wrap:wrap}.grade input{flex:1;min-width:160px;border:1px solid var(--line);border-radius:8px;padding:6px 10px;background:var(--card);color:var(--ink)}
.card[data-v=ok]{border-color:var(--ok)}.card[data-v=meh]{border-color:var(--meh)}.card[data-v=bad]{border-color:var(--bad)}
.card[data-v=ok] [data-v=ok],.card[data-v=meh] [data-v=meh],.card[data-v=bad] [data-v=bad]{color:#fff;background:var(--ink)}
@media (max-width:700px){.card{grid-template-columns:1fr}}
</style></head><body>
<header><h1>@mindgains_ai accuracy test</h1><span id="score"></span><button id="export">Download my marks</button></header>
<main>${cards}</main>
<script>
const KEY='mg-eval-marks';let marks={};try{marks=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(marks))}catch{};score()};
function score(){const v=Object.values(marks).map(m=>m.v).filter(Boolean);const n=document.querySelectorAll('.card').length;
document.getElementById('score').textContent=v.length+'/'+n+' marked · ✅ '+v.filter(x=>x==='ok').length+' · ⚠️ '+v.filter(x=>x==='meh').length+' · ❌ '+v.filter(x=>x==='bad').length}
document.querySelectorAll('.card').forEach(c=>{const id=c.dataset.id,m=marks[id]||{};if(m.v)c.dataset.v=m.v;const inp=c.querySelector('input');inp.value=m.note||'';
c.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>{marks[id]={...marks[id],v:b.dataset.v};c.dataset.v=b.dataset.v;save()});
inp.oninput=()=>{marks[id]={...marks[id],note:inp.value};save()}});
document.getElementById('export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(marks,null,2)],{type:'application/json'}));a.download='eval-marks.json';a.click()};
score();
</script></body></html>`;
}
