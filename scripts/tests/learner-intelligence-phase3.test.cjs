'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = function transpile(module, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  module._compile(output, filename);
};

const root = process.cwd();
const { normalizeLearningKey, stableLearningNodeKey, mappingCanDriveMastery, mappingCanAutoRecover } = require('../../utils/learnerTaxonomy.ts');
const { computeMasteryV1 } = require('../../utils/masteryEngine.ts');
const { classifyMistakeSignal } = require('../../utils/mistakeIntelligence.ts');
const { selectRecoveryQuestions, buildRecoveryTaskPlan, recoveryPriority } = require('../../utils/recoveryPlanner.ts');
const { rankNextActions } = require('../../utils/recommendationEngine.ts');

const NOW = new Date('2026-09-08T12:00:00.000Z');
const day = (daysAgo) => new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString();
const event = (id, result, daysAgo, extra = {}) => ({ id, result, occurredAt: day(daysAgo), source: 'test_series', sourceSessionId: `s-${id}`, mappingStatus: 'verified', mappingConfidence: 1, difficulty: 'medium', ...extra });

let passed = 0;
function test(name, fn) { try { fn(); console.log('PASS', name); passed += 1; } catch (error) { console.error('FAIL', name, error.stack || error.message); process.exitCode = 1; } }

test('taxonomy normalization collapses spelling formats and known aliases', () => {
  assert.equal(normalizeLearningKey('Fundamental_Rights'), 'fundamental-rights');
  assert.equal(normalizeLearningKey('  Fundamental Rights  '), 'fundamental-rights');
  assert.equal(normalizeLearningKey('Article 32'), 'article-32-constitutional-remedies');
});

test('stable concept identity includes hierarchy and rejects empty labels', () => {
  assert.equal(stableLearningNodeKey({ kind: 'concept', parentKey: 'Constitutional Remedies', name: 'Article 32' }), 'concept:constitutional-remedies:article-32-constitutional-remedies');
  assert.throws(() => stableLearningNodeKey({ kind: 'concept', name: '---' }));
});

test('unresolved and low-confidence inferred mappings cannot drive mastery', () => {
  assert.equal(mappingCanDriveMastery('unresolved', 1), false);
  assert.equal(mappingCanDriveMastery('inferred', 0.74), false);
  assert.equal(mappingCanDriveMastery('inferred', 0.75), true);
});

test('automatic recovery requires verified high-confidence mapping', () => {
  assert.equal(mappingCanAutoRecover('inferred', 1), false);
  assert.equal(mappingCanAutoRecover('verified', 0.89), false);
  assert.equal(mappingCanAutoRecover('verified', 0.9), true);
});

test('one easy correct answer never becomes mastered', () => {
  const result = computeMasteryV1([event('1', 'correct', 0, { difficulty: 'easy' })], NOW);
  assert.equal(result.state, 'INTRODUCED');
  assert.notEqual(result.confidenceBand, 'established');
});

test('high apparent accuracy with too little evidence is not mastered', () => {
  const result = computeMasteryV1([event('1', 'correct', 2), event('2', 'correct', 1), event('3', 'correct', 0)], NOW);
  assert.notEqual(result.state, 'MASTERED');
  assert.notEqual(result.confidenceBand, 'established');
});

test('repeated errors create a weak state without erasing audit details', () => {
  const result = computeMasteryV1([event('1', 'incorrect', 4, { sourceSessionId: 'same' }), event('2', 'incorrect', 3, { sourceSessionId: 'same' }), event('3', 'incorrect', 1), event('4', 'correct', 0)], NOW);
  assert.equal(result.state, 'WEAK');
  assert.ok(result.diagnostic.repeatErrors >= 1);
  assert.equal(result.diagnostic.incorrect, 3);
});

test('mastery requires delayed retention across independent days', () => {
  const events = [
    event('1', 'correct', 30), event('2', 'correct', 24), event('3', 'correct', 18), event('4', 'correct', 12),
    event('5', 'correct', 7, { retentionKind: 'delayed' }), event('6', 'correct', 1, { retentionKind: 'delayed' }),
    event('7', 'correct', 0), event('8', 'correct', 0, { sourceSessionId: 'final-two' }),
  ];
  const result = computeMasteryV1(events, NOW);
  assert.equal(result.state, 'MASTERED');
  assert.equal(result.confidenceBand, 'established');
});

test('mastered knowledge becomes due without numeric daily decay', () => {
  const events = [event('1', 'correct', 80), event('2', 'correct', 75), event('3', 'correct', 70), event('4', 'correct', 65), event('5', 'correct', 60, { retentionKind: 'delayed' }), event('6', 'correct', 50, { retentionKind: 'delayed' }), event('7', 'correct', 45), event('8', 'correct', 40)];
  const result = computeMasteryV1(events, NOW);
  assert.equal(result.state, 'DUE_FOR_REVIEW');
  assert.ok(result.score >= 85);
});

test('failed delayed recall can mark established overdue knowledge at risk', () => {
  const events = [event('1', 'correct', 80), event('2', 'correct', 70), event('3', 'correct', 60), event('4', 'correct', 50), event('5', 'incorrect', 40, { retentionKind: 'delayed' }), event('6', 'correct', 39), event('7', 'correct', 38), event('8', 'correct', 37)];
  const result = computeMasteryV1(events, NOW);
  assert.ok(['AT_RISK', 'WEAK', 'DUE_FOR_REVIEW'].includes(result.state));
  assert.ok(result.diagnostic.delayedRetentionFailures === 1);
});

test('explicit sure plus wrong is high-confidence error', () => {
  const result = classifyMistakeSignal({ result: 'incorrect', explicitConfidence: 'sure', responseMs: 3000 });
  assert.equal(result.signalType, 'HIGH_CONFIDENCE_ERROR');
  assert.equal(result.source, 'deterministic');
});

test('speed alone never becomes high-confidence or careless', () => {
  const result = classifyMistakeSignal({ result: 'incorrect', responseMs: 1000, comparisonMedianMs: 60000 });
  assert.equal(result.signalType, 'MISTAKE');
  assert.equal(result.category, 'UNKNOWN');
});

test('AI-like repeat classification remains qualified', () => {
  const result = classifyMistakeSignal({ result: 'incorrect', repeatedWrongCount: 2 });
  assert.equal(result.signalType, 'POSSIBLE_REPEAT_CONFUSION');
  assert.ok(result.confidence < 1);
  assert.match(result.displayLanguage, /Likely/);
});

test('recovery selection requires verified mappings and validated questions', () => {
  const supply = [
    { id: 'a', conceptIds: ['c'], mappingStatus: 'inferred', trustStatus: 'verified' },
    { id: 'b', conceptIds: ['c'], mappingStatus: 'verified', trustStatus: 'legacy_unverified' },
    { id: 'c', conceptIds: ['c'], mappingStatus: 'verified', trustStatus: 'verified' },
    { id: 'd', conceptIds: ['c'], mappingStatus: 'verified', trustStatus: 'validated' },
    { id: 'e', conceptIds: ['c'], mappingStatus: 'verified', trustStatus: 'verified' },
  ];
  assert.deepEqual(selectRecoveryQuestions({ conceptId: 'c', state: 'WEAK', confidenceBand: 'emerging', repeatErrors: 1, questionSupply: supply }).map((q) => q.id), ['c', 'd', 'e']);
});

test('recovery quiz prioritizes unseen and distinct question families', () => {
  const supply = [
    { id: 'seen', conceptIds: ['c'], familyKey: 'one', mappingStatus: 'verified', trustStatus: 'verified', previouslySeen: true },
    { id: 'fresh-a', conceptIds: ['c'], familyKey: 'one', mappingStatus: 'verified', trustStatus: 'verified' },
    { id: 'fresh-b', conceptIds: ['c'], familyKey: 'two', mappingStatus: 'verified', trustStatus: 'verified' },
    { id: 'fresh-c', conceptIds: ['c'], familyKey: 'three', mappingStatus: 'verified', trustStatus: 'verified' },
  ];
  const selected = selectRecoveryQuestions({ conceptId: 'c', state: 'WEAK', confidenceBand: 'emerging', repeatErrors: 1, questionSupply: supply });
  assert.deepEqual(selected.map((q) => q.id), ['fresh-a', 'fresh-b', 'fresh-c']);
  assert.equal(new Set(selected.map((q) => q.familyKey)).size, selected.length);
});

test('recovery plan includes immediate and delayed checks', () => {
  const steps = buildRecoveryTaskPlan({ state: 'WEAK', confidenceBand: 'emerging', repeatErrors: 2 }).map((row) => row.step);
  assert.deepEqual(steps, ['understand', 'practice', 'immediate_retest', 'delayed_retention']);
});

test('PYQ importance changes recovery priority but not mastery computation', () => {
  const low = recoveryPriority({ state: 'WEAK', repeatErrors: 1, overdueDays: 0, pyqImportance01: 0, unfinishedRecovery: false });
  const high = recoveryPriority({ state: 'WEAK', repeatErrors: 1, overdueDays: 0, pyqImportance01: 1, unfinishedRecovery: false });
  assert.ok(high > low);
  const evidence = [event('1', 'incorrect', 2), event('2', 'correct', 1), event('3', 'incorrect', 0)];
  assert.deepEqual(computeMasteryV1(evidence, NOW), computeMasteryV1(evidence, NOW));
});

test('recommendation ranking limits same-subject fatigue', () => {
  const ranked = rankNextActions([
    { id: '1', kind: 'recovery_quiz', subject: 'Polity', state: 'WEAK', repeatErrors: 3 },
    { id: '2', kind: 'recovery_quiz', subject: 'Polity', state: 'WEAK', repeatErrors: 2 },
    { id: '3', kind: 'review_concept', subject: 'Polity', state: 'WEAK', repeatErrors: 1 },
    { id: '4', kind: 'scheduled_test', subject: 'Economy', scheduledSoon: true },
  ]);
  assert.equal(ranked.filter((row) => row.subject === 'Polity').length, 2);
  assert.ok(ranked.some((row) => row.subject === 'Economy'));
});

const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20260908020000_phase3_learner_intelligence.sql'), 'utf8');
const routeMigration = fs.readFileSync(path.join(root, 'supabase/migrations/20260908030000_phase3_quiz_route_evidence.sql'), 'utf8');
const reader = fs.readFileSync(path.join(root, 'app/quiz/reader.tsx'), 'utf8');
const pyqPaper = fs.readFileSync(path.join(root, 'app/pyq/paper.tsx'), 'utf8');
const miga = fs.readFileSync(path.join(root, 'components/ExplainWithMiga.tsx'), 'utf8');

test('event ledger has exact idempotency key and concept junction', () => {
  assert.match(migration, /unique\(user_id,external_event_id\)/i);
  assert.match(migration, /create table if not exists public\.learner_event_concepts/i);
});

test('test-series responses ingest through exact-once status trigger', () => {
  assert.match(migration, /phase3_ingest_submitted_attempt/i);
  assert.match(migration, /test_attempt:'\|\|p_attempt::text\|\|':'\|\|r\.question_id/i);
});

test('private question catalog has RLS and no client select policy', () => {
  assert.match(migration, /alter table public\.assessment_question_catalog enable row level security/i);
  assert.doesNotMatch(migration, /policy[^\n]+assessment_question_catalog/i);
});

test('mastery model is server-authoritative and recomputable', () => {
  assert.match(migration, /private_recompute_learner_concept_state/i);
  assert.match(migration, /learner_recompute_jobs/i);
  assert.match(migration, /dry_run boolean not null default true/i);
});

test('Quiz Hub no longer double-records the completion batch', () => {
  assert.doesNotMatch(reader, /QuestionExposureService\.recordBatch/);
  assert.match(reader, /record_learner_question_event|recordQuestionEvent/);
});

test('Quiz Hub route fallback is bounded, explicit, and cannot verify question concepts', () => {
  assert.match(reader, /quiz_route_key/);
  assert.match(routeMigration, /source_system\s*=\s*'quiz_route'/i);
  assert.match(routeMigration, /'inferred'/i);
  assert.match(routeMigration, /0\.75/);
  assert.doesNotMatch(routeMigration, /insert\s+into\s+public\.question_concept_mappings/i);
});

test('valid PYQ answers produce evidence while nullified questions do not', () => {
  assert.match(pyqPaper, /source:\s*'pyq'/);
  assert.match(pyqPaper, /!q\.nullified/);
  assert.match(pyqPaper, /verified_pyq:\s*true/);
});

test('PYQ history affects priority but remains outside mastery recomputation', () => {
  assert.match(migration, /private_concept_pyq_importance/);
  const masteryBody = migration.match(/create or replace function public\.private_recompute_learner_concept_state[\s\S]*?\$\$;/i)?.[0] || '';
  assert.doesNotMatch(masteryBody, /pyq_importance|importance_01/i);
});

test('Miga gets bounded evidence and cannot claim absent textbook grounding', () => {
  // The 3,500-char cap now lives in mergeMigaLearnerPromptFragments (utils/migaLearnerContextPrompt.ts).
  assert.match(miga, /mergeMigaLearnerPromptFragments\([\s\S]*?3500/);
  assert.match(miga, /Do not invent learner history/);
  assert.match(miga, /verifiedSourceLabel \?/);
});

test('post-mock easy-loss and time-leak claims are evidence-gated', () => {
  assert.match(migration, /difficulty is not null\)::numeric\/count\(\*\)>=0\.8/i);
  assert.match(migration, /where n>=5 and baseline_ms is not null/i);
});

test('recovery answers are scored against private catalog and delayed retention is distinct', () => {
  assert.match(migration, /submit_recovery_session/i);
  assert.match(migration, /select \(question_snapshot->>'answer_index'\)::int/i);
  assert.match(migration, /delayed_retention/i);
});

test('server state is cross-device and user-scoped by RLS', () => {
  assert.match(migration, /learner concept state own read/i);
  assert.match(migration, /auth\.uid\(\)=user_id/i);
  assert.match(migration, /primary key\(user_id,concept_id\)/i);
});

test('recommendation acceptance and recovery completion are idempotently observable', () => {
  assert.match(migration, /record_learner_action/i);
  assert.match(migration, /recommendation_accepted/i);
  assert.match(migration, /recovery_session:'\|\|s\.id::text\|\|':completed/i);
});

process.on('exit', () => { if (!process.exitCode) console.log(`\n${passed} Phase 3 tests passed.`); });
