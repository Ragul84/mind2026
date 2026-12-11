'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { validateForPublish } = require('../lib/test-publish-validation.cjs');
const { assembleFromBlueprint, distributionTargets } = require('../lib/test-blueprint-engine.cjs');
const { classifySpeedAccuracy, weakTopicScore, strongTopicCheck, tieRank, median } = require('../lib/test-analytics.cjs');

let passed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); passed += 1; }
  catch (error) { console.error('FAIL', name, error.stack || error.message); process.exitCode = 1; }
}

const marking = (count = 6) => ({
  marks_per_question: 2,
  negative_mark: 0.66,
  max_marks: count * 2,
  sectional_timing: false,
  sections: [{ id: 'main', name: 'Main', count }],
});
const question = (id, extra = {}) => ({
  id,
  familyKey: `family-${id}`,
  question: `Independent assessment question ${id}?`,
  options: ['One', 'Two', 'Three', 'Four'],
  answer_index: 1,
  sectionId: 'main',
  subject: 'Polity',
  topic: `Topic ${id}`,
  difficulty: 'medium',
  format: 'mcq',
  trust_status: 'verified',
  source_type: 'textbook',
  source_tier: 'verified',
  textbook_citation: `NCERT chapter ${id}`,
  explanation: `Explanation ${id}`,
  ...extra,
});

test('distribution turns fractional shares into exact quotas', () => {
  assert.deepEqual(distributionTargets({ easy: 0.2, medium: 0.55, hard: 0.25 }, 100), { easy: 20, medium: 55, hard: 25 });
  assert.deepEqual(distributionTargets({ polity: 15, economy: 10 }, 100), { polity: 15, economy: 10 });
});

test('valid frozen paper passes publish QA', () => {
  const questions = Array.from({ length: 6 }, (_, i) => question(`q${i + 1}`));
  const result = validateForPublish({ creationMode: 'frozen', questionCount: 6, durationMin: 10, marking: marking(), questions, minQaStatus: 'verified', requireExplanations: true });
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.equal(result.metrics.explanationCoverage, 1);
  assert.equal(result.metrics.verifiedSourceCoverage, 1);
});

test('publish rejects wrong paper size and duplicate IDs', () => {
  const duplicate = question('same');
  const result = validateForPublish({ creationMode: 'frozen', questionCount: 3, durationMin: 5, marking: marking(3), questions: [duplicate, duplicate] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((value) => value.includes('paper size')));
  assert.ok(result.errors.some((value) => value.includes('duplicate stable')));
});

test('publish rejects invalid answers and quarantined questions', () => {
  const questions = [question('a'), question('b', { answer_index: 9, trust_status: 'quarantined' })];
  const result = validateForPublish({ creationMode: 'frozen', questionCount: 2, durationMin: 5, marking: marking(2), questions });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((value) => value.includes('invalid answer_index')));
  assert.ok(result.errors.some((value) => value.includes('quarantined')));
});

test('publish enforces explanation and verified provenance', () => {
  const q = question('missing', { explanation: '', textbook_citation: null, source_type: '', source_tier: '' });
  const blueprint = { min_qa_status: 'verified', provenance_requirements: { require_explanations: true, require_verified_source: true } };
  const result = validateForPublish({ creationMode: 'frozen', questionCount: 1, durationMin: 2, marking: marking(1), questions: [q], blueprint });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((value) => value.includes('missing explanation')));
  assert.ok(result.errors.some((value) => value.includes('missing verified provenance')));
});

test('publish enforces sectional count and timer totals', () => {
  const rules = { ...marking(4), sectional_timing: true, sections: [{ id: 'a', name: 'A', count: 2, durationMin: 3 }, { id: 'b', name: 'B', count: 2, durationMin: 3 }] };
  const questions = [question('1', { sectionId: 'a' }), question('2', { sectionId: 'a' }), question('3', { sectionId: 'b' }), question('4', { sectionId: 'b' })];
  const result = validateForPublish({ creationMode: 'frozen', questionCount: 4, durationMin: 5, marking: rules, questions });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((value) => value.includes('section duration sum')));
});

test('publish blocks duplicate-family concentration', () => {
  const questions = [1, 2, 3].map((i) => question(`f${i}`, { familyKey: 'same-concept-family' }));
  const result = validateForPublish({ creationMode: 'frozen', questionCount: 3, durationMin: 5, marking: marking(3), questions, duplicateFamilyLimit: 2 });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((value) => value.includes('duplicate family')));
});

test('blueprint mode needs a blueprint and matching count', () => {
  const missing = validateForPublish({ creationMode: 'blueprint', questionCount: 5, durationMin: 10, marking: marking(5), questions: [] });
  assert.equal(missing.ok, false);
  const mismatch = validateForPublish({ creationMode: 'blueprint', questionCount: 5, durationMin: 10, marking: marking(5), questions: [], blueprint: { question_count: 4 } });
  assert.equal(mismatch.ok, false);
});

function balancedPool() {
  return Array.from({ length: 12 }, (_, i) => question(`pool-${i}`, {
    subject: i < 6 ? 'Polity' : 'Economy',
    topic: i < 6 ? 'Constitution' : 'Inflation',
    difficulty: ['easy', 'medium', 'hard'][i % 3],
    is_pyq: i === 0 || i === 6,
    is_current_affairs: i === 2,
  }));
}
function balancedBlueprint(extra = {}) {
  return {
    slug: 'balanced', exam: 'upsc', title: 'Balanced', question_count: 6,
    duration_min: 10, marks_per_question: 2, negative_mark: 0.66,
    sections: [{ id: 'main', name: 'Main', count: 6, pools: ['all'] }],
    subject_distribution: { polity: 3, economy: 3 },
    difficulty_distribution: { easy: 2, medium: 2, hard: 2 },
    duplicate_family_limit: 1,
    ...extra,
  };
}

test('blueprint assembles exact size and configured distributions', () => {
  const result = assembleFromBlueprint({ blueprint: balancedBlueprint(), pools: { all: balancedPool() }, rng: () => 0.4 });
  assert.equal(result.shortfall, 0);
  assert.equal(result.questions.length, 6);
  assert.equal(result.constraintReport.actual.subject.polity, 3);
  assert.equal(result.constraintReport.actual.subject.economy, 3);
  assert.equal(result.constraintReport.actual.difficulty.easy, 2);
  assert.equal(result.constraintReport.violations.length, 0);
});

test('blueprint enforces explicit PYQ and current-affairs shares', () => {
  const result = assembleFromBlueprint({ blueprint: balancedBlueprint({ pyq_inspired_share: 2 / 6, static_vs_current: { current: 1 / 6, static: 5 / 6 } }), pools: { all: balancedPool() }, rng: () => 0.3 });
  assert.equal(result.constraintReport.actual.share.pyq, 2);
  assert.equal(result.constraintReport.actual.share.current, 1);
  assert.equal(result.constraintReport.violations.length, 0);
});

test('blueprint respects excluded IDs, families and source types', () => {
  const pool = balancedPool();
  const blocked = pool[0];
  const result = assembleFromBlueprint({ blueprint: balancedBlueprint({ exclusion_rules: { question_ids: [blocked.id], family_keys: [pool[1].familyKey], source_types: ['blocked'] } }), pools: { all: pool.map((q, i) => i === 2 ? { ...q, source_type: 'blocked' } : q) }, rng: () => 0.2 });
  assert.ok(!result.questions.some((q) => [blocked.id, pool[1].id, pool[2].id].includes(q.id)));
});

test('blueprint reports a shortfall instead of silently filling invalid content', () => {
  const result = assembleFromBlueprint({ blueprint: balancedBlueprint(), pools: { all: balancedPool().slice(0, 2) }, rng: () => 0.1 });
  assert.ok(result.shortfall > 0);
  assert.ok(result.constraintReport.violations.some((value) => value.includes('paper size')));
});

test('blueprint does not invent distributions when none are configured', () => {
  // SSC/UPSC/TNPSC now fall back to their official quotas (pyq-mock-quotas); an exam with none must stay open.
  const blueprint = { slug: 'open', exam: 'custom', title: 'Open', question_count: 2, duration_min: 2, marks_per_question: 1, negative_mark: 0, sections: [{ id: 'main', name: 'Main', count: 2, pools: ['all'] }] };
  const result = assembleFromBlueprint({ blueprint, pools: { all: [question('x'), question('y')] }, rng: () => 0.5 });
  assert.equal(result.shortfall, 0);
  assert.deepEqual(result.constraintReport.target.subject, {});
});

test('speed x accuracy classification covers all four cells', () => {
  assert.equal(classifySpeedAccuracy({ correct: true, skipped: false, responseMs: 10, thresholdMs: 20 }), 'fast_correct');
  assert.equal(classifySpeedAccuracy({ correct: true, skipped: false, responseMs: 30, thresholdMs: 20 }), 'slow_correct');
  assert.equal(classifySpeedAccuracy({ correct: false, skipped: false, responseMs: 10, thresholdMs: 20 }), 'fast_wrong');
  assert.equal(classifySpeedAccuracy({ correct: false, skipped: false, responseMs: 30, thresholdMs: 20 }), 'slow_wrong');
  assert.equal(classifySpeedAccuracy({ correct: false, skipped: true, responseMs: null, thresholdMs: 20 }), 'skipped');
});

test('weak topic score requires evidence and reacts to repeat errors', () => {
  assert.equal(weakTopicScore({ recentAccuracy: 0, repeatErrorRate: 1, n: 4, avgDifficulty01: 1, recencyWeight01: 1 }).label, 'insufficient_evidence');
  const weak = weakTopicScore({ recentAccuracy: 0.2, repeatErrorRate: 0.8, n: 12, avgDifficulty01: 0.8, recencyWeight01: 1 });
  const better = weakTopicScore({ recentAccuracy: 0.8, repeatErrorRate: 0.1, n: 12, avgDifficulty01: 0.8, recencyWeight01: 1 });
  assert.ok(weak.score > better.score);
  assert.equal(weak.label, 'weak');
});

test('strong topic requires at least eight attempts', () => {
  assert.equal(strongTopicCheck({ recentAccuracy: 1, repeatErrorRate: 0, n: 7 }).strong, false);
  assert.equal(strongTopicCheck({ recentAccuracy: 0.85, repeatErrorRate: 0.1, n: 8 }).strong, true);
});

test('rank ordering uses score, duration, submission time, then stable ID', () => {
  const rows = [
    { id: 'b', user: 'b', score: 80, duration: 100, submittedAt: 1 },
    { id: 'a', user: 'a', score: 80, duration: 100, submittedAt: 1 },
    { id: 'c', user: 'c', score: 80, duration: 90, submittedAt: 2 },
    { id: 'd', user: 'd', score: 70, duration: 20, submittedAt: 0 },
  ];
  assert.equal(tieRank(rows, 'c'), 1);
  assert.equal(tieRank(rows, 'a'), 2);
  assert.equal(tieRank(rows, 'b'), 3);
  assert.equal(tieRank(rows, 'd'), 4);
});

test('median handles odd and even timing samples', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), null);
});

test('SQL keeps answer keys private and scoring server-authoritative', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20260908010000_assessment_v2_phase2.sql'), 'utf8').toLowerCase();
  assert.ok(sql.includes('private_sanitized_test_paper'));
  assert.ok(sql.includes("'answer_index'"));
  assert.ok(sql.includes('revoke all on public.test_blueprints, public.test_versions'));
  assert.ok(!sql.includes('grant select on public.test_versions to authenticated'));
  assert.ok(sql.includes('submit_test_series_attempt(\n  p_attempt_id uuid,p_answers jsonb,p_auto boolean'));
  assert.ok(!sql.includes('p_correctness'));
  assert.ok(!sql.includes('p_net_score'));
});

test('SQL scopes AIR to the exact test version and first attempt', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20260908010000_assessment_v2_phase2.sql'), 'utf8').toLowerCase();
  assert.ok(sql.includes('a.test_id = v_a.test_id and a.version = v_a.version'));
  assert.ok(sql.includes("v_test.rank_policy='first_attempt' and v_attempt_no=1"));
  assert.ok(sql.includes("check (not rank_eligible or creation_mode = 'frozen')"));
});

test('SQL enforces resumable single live attempt and authoritative deadlines', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20260908010000_assessment_v2_phase2.sql'), 'utf8').toLowerCase();
  assert.ok(sql.includes('test_attempts_one_live_idx'));
  assert.ok(sql.includes("where status = 'in_progress'"));
  assert.ok(sql.includes('server_deadline_at'));
  assert.ok(sql.includes("if now() >= v_a.server_deadline_at then"));
  assert.ok(sql.includes('section_deadline_at'));
});

test('SQL supports immutable generated variants without making them ranked', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'migrations', '20260908010000_assessment_v2_phase2.sql'), 'utf8').toLowerCase();
  assert.ok(sql.includes('create table if not exists public.test_blueprint_paper_variants'));
  assert.ok(sql.includes('create table if not exists public.test_attempt_papers'));
  assert.ok(sql.includes("v_test.rank_eligible and v_test.creation_mode='frozen'"));
});

test('editorial CLI creates cryptographic IDs and hashed frozen versions', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'mindgains-series-'));
  const cli = path.join(__dirname, '..', 'admin', 'test-series-cli.cjs');
  const env = { ...process.env, MINDGAINS_TEST_SERIES_WORKSPACE: workspace };
  const run = (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout;
  };
  const series = JSON.parse(run('create-series', '--exam', 'upsc', '--title', 'Editorial Test'));
  const created = JSON.parse(run('create-test', '--series', series.id, '--title', 'Frozen 01', '--count', '2', '--duration', '3'));
  const poolsPath = path.join(workspace, 'pools.json');
  fs.writeFileSync(poolsPath, JSON.stringify({ all: [question('cli-1'), question('cli-2')] }), 'utf8');
  const frozen = JSON.parse(run('freeze', '--test', created.id, '--pools', poolsPath));
  assert.match(series.id, /^[0-9a-f-]{36}$/);
  assert.match(frozen.content_hash, /^[0-9a-f]{64}$/);
  run('validate', '--test', created.id, '--version', String(frozen.version));
  run('publish', '--test', created.id, '--version', String(frozen.version));
  const versions = JSON.parse(fs.readFileSync(path.join(workspace, 'versions.json'), 'utf8'));
  assert.equal(versions[0].status, 'published');
  fs.rmSync(workspace, { recursive: true, force: true });
});

console.log(`\n${passed} Phase 2 tests passed`);
