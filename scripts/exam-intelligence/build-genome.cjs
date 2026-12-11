// Copies the website's official-key topic-frequency analysis into the app so both show identical numbers.
// Source: mindgains-waitlist scripts/seo/intelligence/pyq-topic-frequency.json (literal phrase matches over
// questions carrying official answer keys; method text travels with the data).
const fs = require('node:fs'); const path = require('node:path');
const src = process.argv[2] || 'C:/mindgains-waitlist/.claude/worktrees/exam-intelligence/scripts/seo/intelligence/pyq-topic-frequency.json';
const a = JSON.parse(fs.readFileSync(src, 'utf8'));
const out = {
  generatedFrom: 'mindgains-waitlist ' + a.generatedFrom,
  method: a.method,
  answerProvenance: a.answerProvenance,
  exams: a.exams.map((e) => ({
    exam: e.exam, scope: e.languageScope, questions: e.officialKeyQuestionCount, fromYear: e.years[0], toYear: e.years.at(-1),
    topics: e.topics.map((t) => ({ subject: t.subject, topic: t.topic, count: t.count, years: t.years })).sort((x, y) => y.count - x.count),
  })),
};
const dst = path.join(__dirname, '../../assets/data/exam-genome.json');
fs.writeFileSync(dst, JSON.stringify(out, null, 1) + '\n');
console.log('wrote', dst, out.exams.map((e) => `${e.exam}:${e.topics.length}`).join(' '));
