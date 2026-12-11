// Regression tests for Exam Intelligence: commission scoring rules, corrected 2025 answer keys,
// Time Machine eligibility/assembly, follow-up planning, and unchanged practice-mock scoring.
// Run: node --test __tests__/examIntelligence.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { transpile, ModuleKind, ScriptTarget } = require('typescript');

const ROOT = path.join(__dirname, '..');
const cache = new Map();
const stubs = {
  './supabaseService': { supabase: {} },
  './redisService': { RedisService: {} },
  '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => {} } },
};
/** Loads a utils/*.ts module with TypeScript transpiled to CommonJS; network-bound modules are stubbed. */
function load(rel) {
  const file = path.join(ROOT, rel);
  if (cache.has(file)) return cache.get(file);
  const mod = { exports: {} };
  cache.set(file, mod.exports);
  const js = transpile(fs.readFileSync(file, 'utf8'), { module: ModuleKind.CommonJS, target: ScriptTarget.ES2020, esModuleInterop: true, resolveJsonModule: true });
  const req = (spec) => {
    if (stubs[spec]) return stubs[spec];
    if (spec.endsWith('.json')) return JSON.parse(fs.readFileSync(path.join(path.dirname(file), spec), 'utf8'));
    if (spec.startsWith('.')) return load(path.relative(ROOT, path.join(path.dirname(file), spec)) + '.ts');
    return require(spec);
  };
  new Function('exports', 'require', 'module', js)(mod.exports, req, mod);
  cache.set(file, mod.exports);
  return mod.exports;
}

// Withheld-source mechanism is tested with a fixture source; production list is empty since the 2025 fix.
stubs['./pyqService'] = { default: {}, WITHHELD_SOURCES: { 'tnpsc-group1-prelims-2025': 'fixture' } };
const mock = load('utils/mockService.ts');
const tm = load('utils/timeMachine.ts');
const readiness = (() => { stubs['./timeMachine'] = tm; return load('utils/examReadiness.ts'); })();

const row = (over = {}) => ({ id: 'p1', question_number: 1, question_text: 'Q?', options: ['a', 'b', 'c', 'd'], answer_text: 'b', subject: 'Polity', topic: 'Rights', nullified: false, accepted_answers: ['b'], answer_source: 'official-key', images: [], ...over });

// ── practice mock scoring is unchanged ───────────────────────────────────────
test('practice mock: single answer_index scoring and negative marking unchanged', () => {
  const paper = mock.assembleFromSnapshot([
    { id: 'a', question: 'x', options: ['1', '2', '3', '4'], answer_index: 2 },
    { id: 'b', question: 'y', options: ['1', '2', '3', '4'], answer_index: 0 },
    { id: 'c', question: 'z', options: ['1', '2', '3', '4'], answer_index: 1 },
  ], { marks_per_question: 2, negative_mark: 0.66 });
  const r = mock.scoreMock(paper, { 0: 2, 1: 3 });
  assert.equal(r.correct, 1); assert.equal(r.wrong, 1); assert.equal(r.skipped, 1);
  assert.equal(Number(r.score.toFixed(2)), 1.34);
  assert.equal(r.maxMarks, 6);
});

test('isMockAnswerCorrect: falls back to answer_index when no accepted set', () => {
  assert.equal(mock.isMockAnswerCorrect({ answer_index: 1 }, 1), true);
  assert.equal(mock.isMockAnswerCorrect({ answer_index: 1 }, 2), false);
  assert.equal(mock.isMockAnswerCorrect({ answer_index: 1, accepted_indices: [1, 2] }, 2), true);
});

// ── commission scoring rules ────────────────────────────────────────────────
test('UPSC rule: nullified (dropped) questions are excluded and the total shrinks', () => {
  const qs = tm.toTimeMachineQuestions([row({ id: 'u1' }), row({ id: 'u2', nullified: true, accepted_answers: ['a', 'b', 'c', 'd'] }), row({ id: 'u3' })], 'exclude');
  assert.deepEqual(qs.map((q) => q.tm.pyqId), ['u1', 'u3']);
  const paper = mock.assembleFromSnapshot(qs, { marks_per_question: 2, negative_mark: 0.66 });
  assert.equal(paper.maxMarks, 4);
});

test('TNPSC rule: "ALL" questions credit any attempted option, unanswered earns nothing', () => {
  const qs = tm.toTimeMachineQuestions([row({ id: 't1', nullified: true, accepted_answers: ['a', 'b', 'c', 'd'] })], 'credit_if_attempted');
  assert.deepEqual(qs[0].accepted_indices.sort(), [0, 1, 2, 3]);
  const paper = mock.assembleFromSnapshot(qs, { marks_per_question: 1.5, negative_mark: 0 });
  assert.equal(mock.scoreMock(paper, { 0: 3 }).score, 1.5);
  assert.equal(mock.scoreMock(paper, {}).score, 0);
});

test('two accepted options (e.g. key "B/C") accept either, and only those', () => {
  const qs = tm.toTimeMachineQuestions([row({ accepted_answers: ['b', 'c'] })], 'credit_if_attempted');
  const paper = mock.assembleFromSnapshot(qs, { marks_per_question: 1.5, negative_mark: 0 });
  assert.equal(mock.scoreMock(paper, { 0: 1 }).correct, 1);
  assert.equal(mock.scoreMock(paper, { 0: 2 }).correct, 1);
  assert.equal(mock.scoreMock(paper, { 0: 0 }).wrong, 1);
});

test('rows without a resolvable key or with figures are not offered', () => {
  const qs = tm.toTimeMachineQuestions([row({ accepted_answers: [] }), row({ images: [{ url: 'x' }] }), row({ options: ['only'] })]);
  assert.equal(qs.length, 0);
});

test('patterns carry the official marking for each exam', () => {
  const by = Object.fromEntries(tm.TIME_MACHINE_PATTERNS.map((p) => [p.key, p]));
  assert.deepEqual([by.upsc_gs1.officialCount, by.upsc_gs1.marksPerQuestion, by.upsc_gs1.negativeMark, by.upsc_gs1.durationMin, by.upsc_gs1.nullifiedRule], [100, 2, 0.66, 120, 'exclude']);
  assert.deepEqual([by.upsc_csat.officialCount, by.upsc_csat.marksPerQuestion, by.upsc_csat.negativeMark, by.upsc_csat.nullifiedRule], [80, 2.5, 0.83, 'exclude']);
  for (const k of ['tnpsc_g1', 'tnpsc_g4', 'tnpsc_g2']) assert.deepEqual([by[k].officialCount, by[k].marksPerQuestion, by[k].negativeMark, by[k].durationMin, by[k].nullifiedRule], [200, 1.5, 0, 180, 'credit_if_attempted']);
});

// ── eligibility ─────────────────────────────────────────────────────────────
test('eligibility: 95% completeness, pattern year bounds, withheld sources', () => {
  assert.equal(tm.isOfferable('upsc-cse-prelims-2024-gs1', 2024, [97]), true);
  assert.equal(tm.isOfferable('upsc-cse-prelims-2024-gs1', 2024, [94]), false);
  assert.equal(tm.isOfferable('upsc-cse-prelims-2009-gs1', 2009, [100]), false); // pre-2011 GS-I had 150 questions
  assert.equal(tm.isOfferable('tnpsc-group1-prelims-2025', 2025, [200]), false);  // withheld broken copy
  assert.equal(tm.isOfferable('tnpsc-group1-prelims-2024-gs', 2024, [200]), true);
});

test('2025 Group 4 (English option + GS stored as one paper) uses its own 200-question pattern', () => {
  assert.equal(tm.patternFor('tnpsc-group4-prelims-2025', 2025).key, 'tnpsc_g4_combined');
  assert.equal(tm.patternFor('tnpsc-group4-prelims-2022', 2022), null); // pattern starts in 2025
  assert.equal(tm.isOfferable('tnpsc-group4-prelims-2024-x', 2025, [198]), false);
}); 

test('combined TNPSC papers need both parts complete', () => {
  const id = 'tnpsc-group4-prelims-2022-tamil+tnpsc-group4-prelims-2022-gs';
  assert.equal(tm.patternFor(id, 2022).key, 'tnpsc_g4');
  assert.equal(tm.isOfferable(id, 2022, [100, 100]), true);
  assert.equal(tm.isOfferable(id, 2022, [100, 90]), false);
  assert.equal(tm.isOfferable(id, 2022, [100]), false);
  assert.equal(tm.isOfferable('tnpsc-group2-prelims-2018-tamil+tnpsc-group2-prelims-2018-gs', 2018, [100, 100]), false); // Group 2 pattern from 2022
});

// ── corrected 2025 keys ─────────────────────────────────────────────────────
const keyOf = (w) => { const K = {}; for (const [r, s] of Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, `scripts/exam-intelligence/reconcile/tnpsc-${w}-2025-official-key.json`), 'utf8')).key)) { const a = +r.split('-')[0]; s.split(' ').forEach((k, i) => { K[a + i] = k; }); } return K; };
test('official key transcriptions are complete', () => {
  for (const w of ['g1', 'g4']) { const K = keyOf(w); assert.equal(Object.keys(K).length, 200); assert.ok(Object.values(K).every((k) => /^(ALL|[A-D](\/[A-D])*)$/.test(k))); }
});

test('staged 2025 rows agree with the official final keys, including the 7 Group 1 corrections', () => {
  const staged = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/exam-intelligence/reconcile/staging-tnpsc-2025.json'), 'utf8'));
  assert.equal(staged.refused.length, 0);
  const g1 = keyOf('g1'), g4 = keyOf('g4');
  for (const r of staged.rows) {
    const k = (r.source_id.includes('group1') ? g1 : g4)[r.question_number];
    const want = k === 'ALL' ? r.options.map((_, i) => i) : k.split('/').map((c) => 'ABCD'.indexOf(c));
    const got = r.accepted_answers ? r.accepted_answers.map((a) => r.options.indexOf(a)) : [r.options.indexOf(r.answer_text)];
    assert.deepEqual(got.sort(), want.sort(), `${r.id}`);
  }
  const byQ = Object.fromEntries(staged.rows.filter((r) => r.source_id === 'tnpsc-group1-prelims-2025').map((r) => [r.question_number, r.options.indexOf(r.answer_text)]));
  assert.deepEqual([112, 113, 115, 117, 118, 119, 137].map((n) => byQ[n]), [1, 3, 2, 2, 2, 3, 0]);
});

// ── follow-up planning ──────────────────────────────────────────────────────
test('follow-up plan weights weaker subjects and reserves retest slots', () => {
  const h = [{ id: 'x', kind: 'time-machine', exam: 'UPSC', name: 'n', at: '', score: 0, maxMarks: 0, seenPyqIds: [], missedPyqIds: ['m1', 'm2', 'm3'],
    subjects: { Polity: { attempted: 20, correct: 18 }, History: { attempted: 20, correct: 6 }, Economy: { attempted: 2, correct: 0 } } }];
  const plan = readiness.planFollowUp(h, 'UPSC');
  assert.equal(plan.retest, 3);
  assert.equal(plan.weights.reduce((t, w) => t + w.slots, 0), 47);
  const slots = Object.fromEntries(plan.weights.map((w) => [w.subject, w.slots]));
  assert.ok(slots.History > slots.Polity);
  assert.equal(slots.Economy, undefined); // fewer than 3 answers: not enough evidence
  assert.equal(readiness.planFollowUp(h, 'TNPSC'), null);
});
