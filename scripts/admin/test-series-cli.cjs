#!/usr/bin/env node
/**
 * Assessment V2 editorial CLI. Drafts stay local until an explicit `sync`.
 * Publishing always reruns fail-closed paper validation.
 */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { validateForPublish } = require('../lib/test-publish-validation.cjs');
const { assembleFromBlueprint } = require('../lib/test-blueprint-engine.cjs');

const ROOT = process.env.MINDGAINS_TEST_SERIES_WORKSPACE
  ? path.resolve(process.env.MINDGAINS_TEST_SERIES_WORKSPACE)
  : path.join(__dirname, 'test-series-workspace');
const FILES = ['series.json', 'blueprints.json', 'tests.json', 'versions.json', 'variants.json'];
const command = process.argv[2] || 'help';
const now = () => new Date().toISOString();

function ensureWorkspace() {
  fs.mkdirSync(ROOT, { recursive: true });
  for (const file of FILES) {
    const target = path.join(ROOT, file);
    if (!fs.existsSync(target)) fs.writeFileSync(target, '[]\n', 'utf8');
  }
}
function read(name) { ensureWorkspace(); return JSON.parse(fs.readFileSync(path.join(ROOT, name), 'utf8')); }
function write(name, rows) {
  ensureWorkspace();
  const target = path.join(ROOT, name);
  const temporary = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(rows, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, target);
}
function arg(name, fallback) { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; }
function fail(message) { console.error(`ERROR: ${message}`); process.exit(1); }
function required(name) { const value = arg(name); if (!value) fail(`--${name} is required`); return value; }
function positiveInt(name, fallback) { const value = Number(arg(name, fallback)); if (!Number.isInteger(value) || value <= 0) fail(`--${name} must be a positive integer`); return value; }
function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
function hash(value) { return crypto.createHash('sha256').update(stableJson(value)).digest('hex'); }
function loadJson(file) { const target = path.resolve(file); if (!fs.existsSync(target)) fail(`file not found: ${target}`); return JSON.parse(fs.readFileSync(target, 'utf8')); }
function findTest(id) { const tests = read('tests.json'); const test = tests.find((row) => row.id === id); if (!test) fail(`test not found: ${id}`); return { test, tests }; }
function findBlueprint(test) {
  const blueprint = read('blueprints.json').find((row) => row.id === test.blueprint_id || row.slug === test.blueprint_slug);
  if (!blueprint) fail(`blueprint not found for test ${test.id}`);
  return blueprint;
}
function nextVersion(testId, versions) { return versions.filter((row) => row.test_id === testId).reduce((max, row) => Math.max(max, Number(row.version)), 0) + 1; }
function markingFor(test, blueprint) {
  return { marks_per_question: Number(test.marks_per_question), negative_mark: Number(test.negative_mark), max_marks: Number(test.max_marks), sectional_timing: Boolean(test.sectional_timing), sections: blueprint?.sections || test.sections_layout || [], expected_response_ms_by_subject: blueprint?.expected_response_ms_by_subject || {} };
}
function validatePaper(test, blueprint, questions) {
  return validateForPublish({ creationMode: 'frozen', questionCount: Number(test.question_count), durationMin: Number(test.duration_min), marking: markingFor(test, blueprint), questions, blueprint, minQaStatus: blueprint?.min_qa_status });
}
function createDraftVersion(test, blueprint, versions) {
  const version = nextVersion(test.id, versions);
  const row = { id: crypto.randomUUID(), test_id: test.id, version, status: 'draft', question_ids: [], question_snapshot: [], marking_rules: markingFor(test, blueprint), duration_min: Number(test.duration_min), blueprint_snapshot: blueprint || null, validation_report: {}, content_hash: hash({ test_id: test.id, version, blueprint, marking: markingFor(test, blueprint) }), created_at: now() };
  versions.push(row); return row;
}
function refreshSeriesCounts() {
  const series = read('series.json'), tests = read('tests.json');
  for (const row of series) {
    const published = tests.filter((test) => test.series_id === row.id && test.status === 'published');
    row.test_count = published.length;
    row.total_duration_min = published.reduce((sum, test) => sum + Number(test.duration_min || 0), 0);
    row.status = published.length ? 'published' : 'draft'; row.updated_at = now();
  }
  write('series.json', series);
}
function help() {
  console.log(`MindGains Test Series editorial CLI

  create-series --exam upsc --title "..." [--year 2027]
  create-blueprint --from blueprint.json
  create-test --series <uuid> --title "..." --type sectional --mode frozen --count 50 --duration 60
  attach-blueprint --test <uuid> --blueprint <slug|uuid|file.json>
  freeze --test <uuid> --pools pools.json
  generate-variants --test <uuid> --pools pools.json [--count 5]
  validate --test <uuid> --version <n>
  preview --test <uuid> --version <n> [--variant 1]
  publish --test <uuid> --version <n>
  unpublish --test <uuid>
  sync  (requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)
  list

Ranked tests must be frozen. Blueprint-generated tests use prevalidated variants and remain unranked.`);
}

async function main() {
  ensureWorkspace();
  if (command === 'help') return help();
  if (command === 'create-series') {
    const rows = read('series.json');
    const row = { id: crypto.randomUUID(), exam: required('exam').toLowerCase(), target_year: arg('year') == null ? null : Number(arg('year')), title: required('title'), description: arg('desc', ''), series_type: arg('type', 'complete'), language: arg('language', 'en'), status: 'draft', availability: 'always', sort_order: rows.length, syllabus_coverage: [], test_count: 0, total_duration_min: 0, is_free: arg('free', 'true') !== 'false', metadata: {}, version: 1, created_at: now(), updated_at: now() };
    rows.push(row); write('series.json', rows); return console.log(JSON.stringify(row, null, 2));
  }
  if (command === 'create-blueprint') {
    const source = loadJson(required('from'));
    if (!source.slug || !source.exam || !source.title) fail('blueprint requires slug, exam and title');
    if (!Number.isInteger(source.question_count) || source.question_count <= 0) fail('blueprint question_count must be positive');
    if (!Array.isArray(source.sections) || source.sections.reduce((sum, row) => sum + Number(row.count || 0), 0) !== source.question_count) fail('blueprint section counts must equal question_count');
    const rows = read('blueprints.json'); if (rows.some((row) => row.slug === source.slug)) fail(`blueprint slug already exists: ${source.slug}`);
    const row = { id: crypto.randomUUID(), ...source, created_at: now(), updated_at: now() };
    rows.push(row); write('blueprints.json', rows); return console.log(JSON.stringify(row, null, 2));
  }
  if (command === 'create-test') {
    const rows = read('tests.json'), seriesId = required('series');
    if (!read('series.json').some((row) => row.id === seriesId)) fail(`series not found: ${seriesId}`);
    const count = positiveInt('count', 25), duration = positiveInt('duration', 30), marks = Number(arg('marks', 2)), negative = Number(arg('neg', 0.66)), mode = arg('mode', 'frozen');
    if (!['frozen', 'blueprint'].includes(mode)) fail('--mode must be frozen or blueprint');
    const row = { id: crypto.randomUUID(), series_id: seriesId, slug: arg('slug', `test-${rows.filter((item) => item.series_id === seriesId).length + 1}`), title: required('title'), description: arg('desc', ''), instructions: arg('instructions', ''), test_type: arg('type', 'mini_mock'), language: arg('language', 'en'), sort_order: rows.filter((item) => item.series_id === seriesId).length, status: 'draft', creation_mode: mode, blueprint_id: null, question_count: count, duration_min: duration, max_marks: count * marks, marks_per_question: marks, negative_mark: negative, sectional_timing: false, sections_layout: [{ id: 'main', name: 'Main', count }], ca_cadence: arg('cadence', null), rank_eligible: mode === 'frozen', rank_policy: 'first_attempt', published_version: null, metadata: {}, created_at: now(), updated_at: now() };
    rows.push(row); write('tests.json', rows); return console.log(JSON.stringify(row, null, 2));
  }
  if (command === 'attach-blueprint') {
    const { test, tests } = findTest(required('test')), selector = required('blueprint');
    let blueprints = read('blueprints.json'); let blueprint = blueprints.find((row) => row.id === selector || row.slug === selector);
    if (!blueprint && fs.existsSync(path.resolve(selector))) {
      const source = loadJson(selector); blueprint = { id: crypto.randomUUID(), ...source, created_at: now(), updated_at: now() };
      if (blueprints.some((row) => row.slug === blueprint.slug)) fail(`blueprint slug already exists: ${blueprint.slug}`);
      blueprints.push(blueprint); write('blueprints.json', blueprints);
    }
    if (!blueprint) fail(`blueprint not found: ${selector}`);
    if (Number(blueprint.question_count) !== Number(test.question_count)) fail('blueprint/test question counts differ');
    test.blueprint_id = blueprint.id; test.blueprint_slug = blueprint.slug; test.sectional_timing = Boolean(blueprint.sectional_timing); test.sections_layout = blueprint.sections; test.updated_at = now();
    write('tests.json', tests); return console.log(`Attached ${blueprint.slug} to ${test.id}`);
  }
  if (command === 'freeze') {
    const { test, tests } = findTest(required('test')), pools = loadJson(required('pools'));
    const blueprint = test.blueprint_id ? findBlueprint(test) : { slug: `inline-${test.id}`, exam: 'generic', title: test.title, question_count: test.question_count, duration_min: test.duration_min, marks_per_question: test.marks_per_question, negative_mark: test.negative_mark, sections: test.sections_layout };
    const assembled = assembleFromBlueprint({ blueprint, pools });
    if (assembled.shortfall || assembled.constraintReport.violations.length) fail(`freeze refused: ${assembled.constraintReport.violations.join('; ')}`);
    const report = validatePaper(test, blueprint, assembled.questions); if (!report.ok) fail(`freeze validation failed: ${report.errors.join('; ')}`);
    const versions = read('versions.json'), version = nextVersion(test.id, versions), snapshot = assembled.questions;
    const row = { id: crypto.randomUUID(), test_id: test.id, version, status: 'draft', question_ids: snapshot.map((q) => q.id), question_snapshot: snapshot, marking_rules: markingFor(test, blueprint), duration_min: Number(test.duration_min), blueprint_snapshot: blueprint, validation_report: report, content_hash: hash({ snapshot, marking: markingFor(test, blueprint), blueprint }), created_at: now() };
    versions.push(row); test.creation_mode = 'frozen'; test.updated_at = now(); write('versions.json', versions); write('tests.json', tests);
    return console.log(JSON.stringify({ id: row.id, version, content_hash: row.content_hash, fidelity: assembled.constraintReport.fidelity }, null, 2));
  }
  if (command === 'generate-variants') {
    const { test, tests } = findTest(required('test')); if (test.creation_mode !== 'blueprint') fail('generate-variants requires a blueprint-mode test');
    const blueprint = findBlueprint(test), pools = loadJson(required('pools')), count = positiveInt('count', 5), versions = read('versions.json'), version = createDraftVersion(test, blueprint, versions), variants = read('variants.json'), hashes = new Set();
    for (let variantNo = 1; variantNo <= count; variantNo += 1) {
      const assembled = assembleFromBlueprint({ blueprint, pools });
      if (assembled.shortfall || assembled.constraintReport.violations.length) fail(`variant ${variantNo} violates blueprint: ${assembled.constraintReport.violations.join('; ')}`);
      const report = validatePaper(test, blueprint, assembled.questions); if (!report.ok) fail(`variant ${variantNo} failed validation: ${report.errors.join('; ')}`);
      const contentHash = hash({ snapshot: assembled.questions, marking: version.marking_rules, blueprint }); if (hashes.has(contentHash)) fail(`variant ${variantNo} duplicates an earlier generated paper`); hashes.add(contentHash);
      variants.push({ id: crypto.randomUUID(), test_id: test.id, test_version_id: version.id, variant_no: variantNo, question_ids: assembled.questions.map((q) => q.id), question_snapshot: assembled.questions, content_hash: contentHash, validation_report: report, created_at: now() });
    }
    version.validation_report = { ok: true, variant_count: count, validated_at: now() }; version.content_hash = hash({ blueprint, marking: version.marking_rules, variants: [...hashes] }); test.rank_eligible = false; test.updated_at = now();
    write('versions.json', versions); write('variants.json', variants); write('tests.json', tests); return console.log(JSON.stringify({ version: version.version, version_id: version.id, variants: count }, null, 2));
  }
  if (command === 'validate') {
    const { test } = findTest(required('test')), versionNumber = Number(required('version')), version = read('versions.json').find((row) => row.test_id === test.id && Number(row.version) === versionNumber);
    if (!version) fail('version not found'); const blueprint = version.blueprint_snapshot || (test.blueprint_id ? findBlueprint(test) : null);
    if (test.creation_mode === 'frozen') { const report = validatePaper(test, blueprint, version.question_snapshot); console.log(JSON.stringify(report, null, 2)); if (!report.ok) process.exit(1); return; }
    const variants = read('variants.json').filter((row) => row.test_version_id === version.id), reports = variants.map((row) => ({ variant: row.variant_no, report: validatePaper(test, blueprint, row.question_snapshot) })), result = { ok: variants.length > 0 && reports.every((row) => row.report.ok), variants: reports };
    console.log(JSON.stringify(result, null, 2)); if (!result.ok) process.exit(1); return;
  }
  if (command === 'preview') {
    const { test } = findTest(required('test')), versionNumber = Number(required('version')), version = read('versions.json').find((row) => row.test_id === test.id && Number(row.version) === versionNumber);
    if (!version) fail('version not found'); const variantNo = Number(arg('variant', 0)), variant = variantNo ? read('variants.json').find((row) => row.test_version_id === version.id && row.variant_no === variantNo) : null, snapshot = variant?.question_snapshot || version.question_snapshot;
    const paper = snapshot.map(({ answer_index: _a, answer: _at, explanation: _e, explanation_why: _w, explanation_trap: _t, source_refs: _r, textbook_citation: _c, ...question }) => question);
    return console.log(JSON.stringify({ test: test.title, version: versionNumber, variant: variantNo || null, paper }, null, 2));
  }
  if (command === 'publish') {
    const { test, tests } = findTest(required('test')), versionNumber = Number(required('version')), versions = read('versions.json'), version = versions.find((row) => row.test_id === test.id && Number(row.version) === versionNumber);
    if (!version) fail('version not found'); const blueprint = version.blueprint_snapshot || (test.blueprint_id ? findBlueprint(test) : null);
    if (test.creation_mode === 'frozen') { const report = validatePaper(test, blueprint, version.question_snapshot); if (!report.ok) fail(`publish blocked: ${report.errors.join('; ')}`); version.validation_report = report; }
    else {
      const all = read('variants.json'), variants = all.filter((row) => row.test_version_id === version.id); if (!variants.length) fail('publish blocked: blueprint test has no generated variants');
      for (const variant of variants) { const report = validatePaper(test, blueprint, variant.question_snapshot); if (!report.ok) fail(`publish blocked: variant ${variant.variant_no}: ${report.errors.join('; ')}`); variant.validation_report = report; }
      write('variants.json', all.map((row) => variants.find((variant) => variant.id === row.id) || row)); version.validation_report = { ok: true, variant_count: variants.length, validated_at: now() };
    }
    for (const old of versions.filter((row) => row.test_id === test.id && row.status === 'published')) old.status = 'superseded';
    version.status = 'published'; version.published_at = now(); test.status = 'published'; test.published_version = version.version; test.rank_eligible = test.creation_mode === 'frozen'; test.rank_policy = 'first_attempt'; test.updated_at = now();
    write('versions.json', versions); write('tests.json', tests); refreshSeriesCounts(); return console.log(`PUBLISHED ${test.title} v${version.version} (${test.creation_mode})`);
  }
  if (command === 'unpublish') { const { test, tests } = findTest(required('test')); test.status = 'draft'; test.updated_at = now(); write('tests.json', tests); refreshSeriesCounts(); return console.log(`Unpublished ${test.id}`); }
  if (command === 'sync') return sync();
  if (command === 'list') return console.log(JSON.stringify(Object.fromEntries(FILES.map((file) => [file.replace('.json', ''), read(file).map((row) => ({ id: row.id, title: row.title, slug: row.slug, status: row.status, test_id: row.test_id, version: row.version, variant_no: row.variant_no }))])), null, 2));
  help(); process.exitCode = 1;
}

async function sync() {
  const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE;
  if (!url || !serviceKey) fail('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for sync');
  const { createClient } = require('@supabase/supabase-js');
  const client = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const batches = [['test_series', read('series.json')], ['test_blueprints', read('blueprints.json')], ['tests', read('tests.json').map(({ blueprint_slug: _slug, ...row }) => row)], ['test_versions', read('versions.json')], ['test_blueprint_paper_variants', read('variants.json')]];
  for (const [table, rows] of batches) { if (!rows.length) continue; const { error } = await client.from(table).upsert(rows, { onConflict: 'id' }); if (error) fail(`${table} sync failed: ${error.message}`); console.log(`Synced ${rows.length} ${table}`); }
}

main().catch((error) => fail(error?.message || String(error)));
