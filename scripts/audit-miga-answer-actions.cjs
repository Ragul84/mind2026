/*
 * Live, non-persistent quality gate for the four controls below a MIGA answer.
 * Opt in with MIGA_LIVE_QUALITY=1 because it calls the configured AI provider.
 */
require('dotenv').config({ quiet: true });
const { randomUUID } = require('crypto');

if (process.env.MIGA_LIVE_QUALITY !== '1') {
  console.error('Set MIGA_LIVE_QUALITY=1 to run this provider-consuming audit.');
  process.exit(2);
}
const url = process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
if (!url || !anon) throw new Error('Supabase URL and anon key are required.');

const originalQuestion = 'Explain Fundamental Duties for UPSC';
const actions = [
  { name: 'brief', instruction: 'Rewrite the answer briefly and in an exam-ready way, maximum 80 words. Keep only the core idea and the most important takeaway.', maxWords: 80, requiresEvidence: true },
  { name: 'mains', instruction: 'Write a mains-style answer in 180 to 220 words, with clear headings, compact depth, and exam points.', maxWords: 220, requiresEvidence: true },
  { name: 'simpler', instruction: 'Explain this in very simple terms, maximum 120 words. Use a short, clear structure and one everyday analogy if helpful.', maxWords: 120, requiresEvidence: true },
  { name: 'quiz', instruction: 'Quiz me on this topic with one accurate four-option question. Do not reveal the answer until I choose.', quiz: true },
];

async function stream(messages) {
  const response = await fetch(`${url}/functions/v1/miga_stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: `Bearer ${anon}` },
    body: JSON.stringify({ user_id: randomUUID(), messages, persist_history: false, mode: 'chat', language_code: 'en-IN', language_label: 'English' }),
  });
  const raw = await response.text();
  let event = ''; let answer = ''; let evidence = [];
  for (const line of raw.split(/\r?\n/)) {
    if (line.startsWith('event:')) { event = line.slice(6).trim(); continue; }
    if (!line.startsWith('data:')) continue;
    try {
      const item = JSON.parse(line.slice(5));
      if (event === 'evidence') evidence = item.evidence || [];
      else if (item.token) answer += item.token;
    } catch {}
  }
  return { status: response.status, answer, evidence, providerError: /requires more credits|"error"/i.test(raw) };
}

(async () => {
  const base = await stream([{ role: 'user', content: originalQuestion }]);
  const results = [];
  for (const action of actions) {
    const userControl = `${action.instruction}\n\n[MIGA_ORIGINAL_QUESTION]\n${originalQuestion}\n[/MIGA_ORIGINAL_QUESTION]`;
    const result = await stream([
      { role: 'user', content: originalQuestion },
      { role: 'assistant', content: base.answer },
      { role: 'user', content: userControl },
    ]);
    const words = (result.answer.match(/\S+/g) || []).length;
    const markerLeaked = /MIGA_ORIGINAL_QUESTION/i.test(result.answer);
    const quizFence = result.answer.includes('```quiz');
    const pass = !result.providerError && result.status === 200 && !markerLeaked &&
      (action.quiz ? quizFence : result.evidence.length > 0 && words <= action.maxWords);
    results.push({ name: action.name, pass, words, maxWords: action.maxWords || null, evidence: result.evidence.length, markerLeaked, quizFence, providerError: result.providerError });
  }
  const pass = base.status === 200 && base.evidence.length > 0 && results.every((result) => result.pass);
  console.log(JSON.stringify({ pass, base: { status: base.status, evidence: base.evidence.length }, results }, null, 2));
  process.exitCode = pass ? 0 : 1;
})().catch((error) => { console.error(error.stack || error); process.exit(1); });
