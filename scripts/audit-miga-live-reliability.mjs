// Authoritative live quality gate: validates actual miga_stream SSE output and
// evidence, not a separate retrieval approximation.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const env = {};
for (const file of ['.env', '.env.local']) {
  const target = path.join(root, file);
  if (!fs.existsSync(target)) continue;
  for (const line of fs.readFileSync(target, 'utf8').split(/\r?\n/)) {
    const i = line.indexOf('='); if (i < 1 || line.trim().startsWith('#')) continue;
    env[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
  }
}
const url = env.EXPO_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const fixtures = [
  ['Newton second law', "Explain Newton's second law with its SI unit and one daily-life example."],
  ['NCERT 10 chlorophyll', 'What is the role of chlorophyll in photosynthesis? Class 10 NCERT.'],
  ['NCERT 11 cell division', 'Differentiate mitosis and meiosis for Class 11 biology.'],
  ['UPSC duties', 'Explain Fundamental Duties and identify the Article that contains them for UPSC.'],
  ['UPSC president', 'How is the President of India elected? UPSC polity.'],
  ['Class 9 climate', 'What is the difference between weather and climate? Class 9 geography.'],
  ['Mass conservation', 'Explain the law of conservation of mass with a chemical-reaction example.'],
  ['Samacheer 10 reflection', 'Samacheer Class 10 Science: explain reflection of light and state the laws of reflection.'],
  ['Samacheer 9 revolution', 'Samacheer Class 9 Social Science: what are the causes of the French Revolution?'],
  ['Pythagoras', 'What is the Pythagoras theorem? Explain when it can be applied.'],
];

async function ask(question) {
  const response = await fetch(`${url}/functions/v1/miga_stream`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, apikey: key }, body: JSON.stringify({ user_id: 'miga-live-reliability-audit', messages: [{ role: 'user', content: question }], mode: 'chat', language_code: 'en-IN', language_label: 'English', attachments: [], provider: 'openrouter' }) });
  const raw = await response.text();
  const evidence = []; let answer = '';
  for (const line of raw.split('\n')) {
    if (!line.startsWith('data:')) continue;
    try { const payload = JSON.parse(line.slice(5).trim()); if (Array.isArray(payload.evidence)) evidence.push(...payload.evidence); if (typeof payload.token === 'string') answer += payload.token; } catch {}
  }
  return { status: response.status, answer: answer.trim(), evidence };
}
function requestedScope(question) {
  return { board: /\bsamacheer\b/i.test(question) ? 'samacheer' : /\bncert\b/i.test(question) ? 'ncert' : null, classLevel: Number((question.match(/\bclass\s*(\d{1,2})\b/i) || [])[1]) || null };
}
const offset = Math.max(0, Number(process.argv[2] || 0));
const count = Math.max(1, Number(process.argv[3] || fixtures.length));
const selectedFixtures = fixtures.slice(offset, offset + count);
const results = [];
for (const [name, question] of selectedFixtures) {
  const result = await ask(question); const scope = requestedScope(question); const issues = [];
  if (result.status !== 200) issues.push(`HTTP_${result.status}`);
  if (!result.answer) issues.push('BLANK_ANSWER');
  if (/^I could not (?:complete|prepare) a clean final answer/i.test(result.answer)) issues.push('PROVIDER_FALLBACK');
  if (/[âÃÂ]|ï¿½/.test(result.answer)) issues.push('MALFORMED_UNICODE');
  if (/[\u0B80-\u0BFF]|à®/.test(result.answer)) issues.push('LANGUAGE_MISMATCH');
  if (/\$\$?|\\(?:frac|text|sqrt|rightarrow)|\b(?:x?rightarrow|x?leftarrow)\b/.test(result.answer)) issues.push('RAW_LATEX');
  if (/Â.|â€¦|â€œ|â€|�/.test(result.answer)) issues.push('MALFORMED_UNICODE');
  for (const source of result.evidence) {
    const display = source?.display || {};
    const board = String(display.board || '').toLowerCase();
    const classLevel = Number(display.classLevel ?? display.class_level);
    if (scope.board && board !== scope.board) issues.push('EVIDENCE_BOARD_MISMATCH');
    if (scope.classLevel && classLevel !== scope.classLevel) issues.push('EVIDENCE_CLASS_MISMATCH');
  }
  results.push({ name, question, answer: result.answer, evidence: result.evidence, answerChars: result.answer.length, evidenceCount: result.evidence.length, issues, pass: !issues.length });
  console.log(`${issues.length ? 'FAIL' : 'PASS'} ${name}${issues.length ? ` — ${issues.join(', ')}` : ''}`);
}
const report = { generatedAt: new Date().toISOString(), offset, passed: results.filter((r) => r.pass).length, total: results.length, results };
fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
fs.writeFileSync(path.join(root, 'reports', 'miga-live-reliability.json'), JSON.stringify(report, null, 2));
if (report.passed !== report.total) process.exitCode = 1;
