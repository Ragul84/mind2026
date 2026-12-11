#!/usr/bin/env node
'use strict';

/**
 * Phase 3 editorial/backfill CLI.
 * Defaults to dry-run. Mutations require --apply. It never scans or rewrites the
 * 155k+ live Redis bank. Frozen Phase 2 snapshots are processed in bounded pages.
 */
require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');

const args = process.argv.slice(2);
const command = args[0] || 'help';
const apply = args.includes('--apply');
const batchArg = args.find((value) => value.startsWith('--batch='));
const batchSize = Math.max(10, Math.min(500, Number(batchArg?.split('=')[1] || 100)));
const jobArg = args.find((value) => value.startsWith('--job='));
const offsetArg = args.find((value) => value.startsWith('--offset='));
const workspace = path.join(__dirname, 'learner-intelligence-workspace');
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(workspace, name), 'utf8'));
const normalize = (value) => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-+/g, '-');
const fail = (message) => { throw new Error(message); };

function validateWorkspace() {
  const concepts = readJson('concepts.json');
  const mappings = readJson('question-concept-mappings.json');
  const keys = new Set(); const errors = [];
  concepts.forEach((node, index) => {
    if (!node.node_key || !node.display_name || node.kind !== 'concept') errors.push(`concepts[${index}] requires node_key, display_name and kind=concept`);
    if (!/^concept:[a-z0-9][a-z0-9-]*(?::[a-z0-9][a-z0-9-]*)*$/.test(node.node_key)) errors.push(`concepts[${index}] node_key must look like concept:subject:concept-name`);
    if (keys.has(node.node_key)) errors.push(`duplicate concept ${node.node_key}`); keys.add(node.node_key);
  });
  mappings.forEach((row, index) => {
    if (!row.question_id || !keys.has(row.concept_key)) errors.push(`mappings[${index}] references an unknown question/concept`);
    if (!['verified', 'inferred', 'unresolved'].includes(row.mapping_status)) errors.push(`mappings[${index}] invalid mapping_status`);
    if (row.mapping_status === 'verified' && row.mapping_source !== 'editorial') errors.push(`mappings[${index}] verified mappings must be editorial in this workspace`);
  });
  return { concepts, mappings, errors };
}

function db() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE;
  if (!url || !key) fail('SUPABASE_URL/EXPO_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function syncWorkspace() {
  const checked = validateWorkspace();
  if (checked.errors.length) fail(checked.errors.join('\n'));
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', concepts: checked.concepts.length, mappings: checked.mappings.length }, null, 2));
  if (!apply) return;
  const client = db();
  const nodes = checked.concepts.map((row) => ({ node_key: row.node_key, kind: 'concept', display_name: row.display_name, metadata: row.metadata || {}, taxonomy_version: 1 }));
  let result = await client.from('learning_nodes').upsert(nodes, { onConflict: 'node_key' }).select('id,node_key');
  if (result.error) fail(result.error.message);
  const byKey = new Map(result.data.map((row) => [row.node_key, row.id]));
  const rows = checked.mappings.map((row) => ({ question_id: row.question_id, concept_id: byKey.get(row.concept_key), mapping_status: row.mapping_status, confidence: row.confidence, mapping_source: row.mapping_source, is_primary: row.is_primary === true, evidence: row.evidence || {}, verified_at: row.mapping_status === 'verified' ? new Date().toISOString() : null }));
  if (rows.length) { result = await client.from('question_concept_mappings').upsert(rows, { onConflict: 'question_id,concept_id' }); if (result.error) fail(result.error.message); }
  console.log(`Applied ${nodes.length} concepts and ${rows.length} mappings.`);
}

async function backfillFrozen() {
  const client = db(); let from = 0; let versions = 0; let questions = 0; let inferred = 0;
  for (;;) {
    const { data, error } = await client.from('test_versions').select('id,question_snapshot').not('question_snapshot', 'is', null).range(from, from + batchSize - 1);
    if (error) fail(error.message); if (!data?.length) break;
    for (const version of data) {
      versions += 1;
      for (const q of Array.isArray(version.question_snapshot) ? version.question_snapshot : []) {
        if (!q?.id || !Array.isArray(q.options) || !Number.isInteger(q.answer_index)) continue;
        questions += 1;
        const catalog = { question_id: String(q.id), question_snapshot: q, family_key: q.family_key || q.familyKey || null, subject: q.subject || null, topic: q.topic || null, difficulty: q.difficulty || null, trust_status: q.trust_status || 'legacy_unverified', source_type: q.source_type || null, provenance_verified: ['verified', 'official'].includes(String(q.source_tier || '').toLowerCase()) };
        if (apply) { const saved = await client.from('assessment_question_catalog').upsert(catalog, { onConflict: 'question_id' }); if (saved.error) fail(saved.error.message); }
        // Only explicit concept_keys are mapped. Topic strings are not silently
        // promoted to verified concepts.
        for (const conceptKey of Array.isArray(q.concept_keys) ? q.concept_keys : []) {
          inferred += 1;
          if (!apply) continue;
          const key = String(conceptKey); const name = key.split(':').at(-1).replace(/-/g, ' ');
          let saved = await client.from('learning_nodes').upsert({ node_key: key, kind: 'concept', display_name: name, metadata: { imported_from: 'frozen_question_metadata' } }, { onConflict: 'node_key' }).select('id').single();
          if (saved.error) fail(saved.error.message);
          const status = q.concept_mapping_status === 'verified' ? 'verified' : 'inferred';
          saved = await client.from('question_concept_mappings').upsert({ question_id: String(q.id), concept_id: saved.data.id, mapping_status: status, confidence: status === 'verified' ? 1 : 0.8, mapping_source: 'question_metadata', is_primary: true, evidence: { test_version_id: version.id } }, { onConflict: 'question_id,concept_id' });
          if (saved.error) fail(saved.error.message);
        }
      }
    }
    if (data.length < batchSize) break; from += batchSize;
  }
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', versions, catalogQuestions: questions, explicitConceptMappings: inferred, note: 'No topic label was promoted to a verified concept.' }, null, 2));
}

async function backfillAttemptEvents() {
  const client = db(); const offset = Math.max(0, Number(offsetArg?.split('=')[1] || 0));
  const { data, error } = await client.from('test_attempts').select('id,user_id,submitted_at,status').in('status', ['submitted', 'auto_submitted']).order('submitted_at').order('id').range(offset, offset + batchSize - 1);
  if (error) fail(error.message);
  let ingested = 0; const failures = [];
  if (apply) {
    for (const attempt of data || []) {
      const result = await client.rpc('private_ingest_test_attempt_evidence', { p_attempt: attempt.id });
      if (result.error) failures.push({ attempt_id: attempt.id, error: result.error.message });
      else ingested += Number(result.data || 0);
    }
  }
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', offset, nextOffset: offset + (data || []).length, attemptsScanned: (data || []).length, eventsInserted: ingested, failures, done: (data || []).length < batchSize, idempotency: 'test_attempt:<attempt_id>:<question_id>' }, null, 2));
}

async function queueRecompute() {
  const client = db();
  const row = { dry_run: !apply, status: 'queued', options: { batch_size: batchSize, source: 'learner-intelligence-cli' } };
  console.log(JSON.stringify(row, null, 2));
  if (!apply) return;
  const { data, error } = await client.from('learner_recompute_jobs').insert(row).select('id').single();
  if (error) fail(error.message); console.log(`Queued resumable recompute job ${data.id}. A worker must process it; this command never launches a production-wide backfill.`);
}

async function processRecompute() {
  const jobId = jobArg?.split('=')[1];
  if (!jobId) fail('--job=<uuid> is required');
  const client = db();
  const { data: job, error: jobError } = await client.from('learner_recompute_jobs').select('*').eq('id', jobId).single();
  if (jobError || !job) fail(jobError?.message || 'job not found');
  if (!['queued', 'running'].includes(job.status)) fail(`job is ${job.status}`);
  const offset = Number(job.options?.offset || 0);
  const { data: rows, error } = await client.from('learner_event_concepts').select('user_id,concept_id').order('user_id').order('concept_id').range(offset, offset + batchSize * 8 - 1);
  if (error) fail(error.message);
  const unique = [...new Map((rows || []).map((row) => [`${row.user_id}:${row.concept_id}`, row])).values()].slice(0, batchSize);
  const failures = [];
  if (apply && !job.dry_run) {
    await client.from('learner_recompute_jobs').update({ status: 'running', started_at: job.started_at || new Date().toISOString() }).eq('id', jobId);
    for (const row of unique) {
      const result = await client.rpc('private_recompute_learner_concept_state', { p_user: row.user_id, p_concept: row.concept_id, p_now: new Date().toISOString() });
      if (result.error) failures.push({ user_id: row.user_id, concept_id: row.concept_id, error: result.error.message });
    }
    const done = (rows || []).length < batchSize * 8;
    const nextOptions = { ...(job.options || {}), offset: offset + (rows || []).length };
    await client.from('learner_recompute_jobs').update({ status: done ? (failures.length ? 'failed' : 'completed') : 'running', processed_users: Number(job.processed_users || 0) + new Set(unique.map((row) => row.user_id)).size, processed_events: Number(job.processed_events || 0) + (rows || []).length, updated_states: Number(job.updated_states || 0) + unique.length - failures.length, failures: [...(job.failures || []), ...failures].slice(-500), options: nextOptions, updated_at: new Date().toISOString(), completed_at: done ? new Date().toISOString() : null }).eq('id', jobId);
  }
  console.log(JSON.stringify({ mode: apply && !job.dry_run ? 'apply' : 'dry-run', jobId, offset, evidenceRowsRead: (rows || []).length, statePairs: unique.length, failures, resumable: true }, null, 2));
}

async function main() {
  if (command === 'validate') { const result = validateWorkspace(); console.log(result.errors.length ? result.errors.join('\n') : `Valid: ${result.concepts.length} concepts, ${result.mappings.length} mappings`); if (result.errors.length) process.exitCode = 1; return; }
  if (command === 'sync') return syncWorkspace();
  if (command === 'backfill-frozen') return backfillFrozen();
  if (command === 'backfill-attempt-events') return backfillAttemptEvents();
  if (command === 'queue-recompute') return queueRecompute();
  if (command === 'process-recompute') return processRecompute();
  console.log(`Usage:
  node scripts/admin/learner-intelligence-cli.cjs validate
  node scripts/admin/learner-intelligence-cli.cjs sync [--apply]
  node scripts/admin/learner-intelligence-cli.cjs backfill-frozen [--batch=100] [--apply]
  node scripts/admin/learner-intelligence-cli.cjs backfill-attempt-events [--offset=0] [--batch=100] [--apply]
  node scripts/admin/learner-intelligence-cli.cjs queue-recompute [--batch=100] [--apply]
  node scripts/admin/learner-intelligence-cli.cjs process-recompute --job=<uuid> [--batch=100] [--apply]

All mutation commands are dry-run unless --apply is explicit.`);
}
main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
