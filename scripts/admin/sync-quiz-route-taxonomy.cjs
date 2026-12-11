'use strict';

/**
 * Registers the existing, code-reviewed Quiz Hub exam/subject/topic routes as
 * canonical taxonomy nodes. Dry-run by default; --apply requires service role.
 * This does not claim question->concept verification and does not populate the
 * private recovery catalog.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.resolve(process.cwd());
require('dotenv').config({ path: path.join(root, '.env') });
require('dotenv').config({ path: path.join(root, '.env.local'), override: true });
const apply = process.argv.includes('--apply');

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function resolveAlias(request, parent, isMain, options) {
  if (typeof request === 'string' && request.startsWith('@/')) request = path.join(root, request.slice(2));
  return originalResolve.call(this, request, parent, isMain, options);
};
require.extensions['.ts'] = function transpile(module, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  module._compile(output, filename);
};

const normalize = (value) => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-+/g, '-');
const stableUuid = (value) => {
  const hex = crypto.createHash('sha256').update(value).digest('hex').slice(0, 32).split('');
  hex[12] = '5';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const raw = hex.join('');
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
};
const chunks = (rows, size = 300) => Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));

async function main() {
  const { DEFAULT_EXAMS, DEFAULT_SUBJECTS, DEFAULT_TOPICS } = require('../../utils/redisService.ts');
  const nodes = new Map();
  const mappings = [];
  const aliases = new Map();

  const addNode = (nodeKey, kind, displayName, parentId, metadata) => {
    const id = stableUuid(`mindgains:${nodeKey}`);
    nodes.set(nodeKey, { id, node_key: nodeKey, kind, display_name: displayName, parent_id: parentId || null, status: 'active', metadata, taxonomy_version: 1 });
    return id;
  };

  for (const exam of DEFAULT_EXAMS) {
    const examKey = `exam:${normalize(exam.id)}`;
    const examId = addNode(examKey, 'exam', exam.name, null, { quiz_exam_id: exam.id });
    for (const subject of DEFAULT_SUBJECTS[exam.id] || []) {
      const subjectKey = `subject:${normalize(exam.id)}:${normalize(subject.id)}`;
      const subjectNodeId = addNode(subjectKey, 'subject', subject.name, examId, { quiz_exam_id: exam.id, quiz_subject_id: subject.id });
      for (const topic of DEFAULT_TOPICS[`${exam.id}:${subject.id}`] || []) {
        const routeKey = `${exam.id}:${subject.id}:${topic.id}`;
        const topicKey = `topic:${normalize(exam.id)}:${normalize(subject.id)}:${normalize(topic.id)}`;
        const topicNodeId = addNode(topicKey, 'topic', topic.name, subjectNodeId, {
          quiz_exam_id: exam.id,
          quiz_subject_id: subject.id,
          quiz_topic_id: topic.id,
          quiz_route_key: routeKey,
          redis_key: topic.redisKey || subject.redisKey || topic.id,
        });
        mappings.push({
          id: stableUuid(`mindgains:quiz-route:${routeKey}`),
          node_id: topicNodeId,
          source_system: 'quiz_route',
          source_key: routeKey,
          mapping_status: 'verified',
          confidence: 1,
          mapping_source: 'editorial',
          evidence: { source: 'DEFAULT_TOPICS', scope: 'route_only', question_concept_verified: false },
          verified_at: new Date().toISOString(),
        });
        const alias = { node_id: topicNodeId, source_system: 'quiz_route', alias: topic.name, alias_key: normalize(topic.name), context_key: `${exam.id}:${subject.id}` };
        const aliasIdentity = `${alias.source_system}:${alias.alias_key}:${alias.context_key}`;
        if (!aliases.has(aliasIdentity)) aliases.set(aliasIdentity, alias);
      }
    }
  }

  const summary = { mode: apply ? 'apply' : 'dry-run', nodes: nodes.size, routeMappings: mappings.length, aliases: aliases.size, note: 'Route mappings create inferred topic evidence only; no question is marked concept-verified.' };
  if (!apply) { console.log(JSON.stringify(summary, null, 2)); return; }

  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase service configuration is required for --apply');
  const { createClient } = require('@supabase/supabase-js');
  const client = createClient(url, key, { auth: { persistSession: false } });

  for (const batch of chunks([...nodes.values()])) {
    const { error } = await client.from('learning_nodes').upsert(batch, { onConflict: 'node_key' });
    if (error) throw error;
  }
  for (const batch of chunks(mappings)) {
    const { error } = await client.from('learning_node_mappings').upsert(batch, { onConflict: 'source_system,source_key,node_id' });
    if (error) throw error;
  }
  for (const batch of chunks([...aliases.values()])) {
    const { error } = await client.from('learning_node_aliases').upsert(batch, { onConflict: 'source_system,alias_key,context_key' });
    if (error) throw error;
  }
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : JSON.stringify(error));
  process.exitCode = 1;
});
