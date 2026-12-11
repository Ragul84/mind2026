/**
 * Dry read-only benchmark: LRANGE-all vs capped LINDEX sample on one large key.
 * Writes: agent-tools/mindwhite-audit/phase1-sample-bench.json
 * NEVER mutates Redis (GET/LLEN/LRANGE/LINDEX/pipeline only).
 */
'use strict';

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const {
  computeOversample,
  pickUniqueRandomIndices,
  shouldFullScan,
} = require('./lib/question-sampling.cjs');

const REDIS_URL = (process.env.EXPO_PUBLIC_UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const REDIS_TOKEN = process.env.EXPO_PUBLIC_UPSTASH_REDIS_REST_TOKEN || '';
const OUT = path.resolve(
  process.env.USERPROFILE || process.env.HOME || '.',
  'agent-tools/mindwhite-audit/phase1-sample-bench.json',
);

async function redisCmd(...args) {
  const res = await fetch(`${REDIS_URL}/${args.map(encodeURIComponent).join('/')}`, {
    headers: { Authorization: `Bearer ${REDIS_TOKEN}` },
  });
  const json = await res.json();
  return json.result;
}

async function redisPipeline(commands) {
  const res = await fetch(`${REDIS_URL}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error('pipeline ' + res.status + ' ' + (await res.text()));
  return res.json();
}

async function findLargeKey() {
  const preferred = [
    'quiz:subject:polity',
    'quiz:subject:history',
    'quiz:subject:maths',
    'quiz:subject:science',
    'quiz:subject:computer',
  ];
  let best = null;
  for (const key of preferred) {
    const n = await redisCmd('LLEN', key);
    if (typeof n === 'number' && n > 0 && (!best || n > best.n)) best = { key, n };
  }
  return best;
}

async function main() {
  if (!REDIS_URL || !REDIS_TOKEN) {
    throw new Error('Missing EXPO_PUBLIC_UPSTASH_REDIS_REST_URL / TOKEN');
  }
  const found = await findLargeKey();
  if (!found) throw new Error('No candidate quiz:subject:* key with LLEN>0');
  const { key, n } = found;
  const count = 15;
  const results = {
    at: new Date().toISOString(),
    key,
    n,
    count,
    fullScanWouldApply: shouldFullScan(n),
    note: 'read-only; no Redis writes',
  };

  // LRANGE all
  const t0 = Date.now();
  const all = await redisCmd('LRANGE', key, 0, -1);
  const t1 = Date.now();
  results.lrangeAll = {
    ms: t1 - t0,
    fetched: Array.isArray(all) ? all.length : 0,
    bytesApprox: Array.isArray(all) ? all.reduce((s, x) => s + String(x || '').length, 0) : 0,
  };

  // Sampled LINDEX
  const oversample = computeOversample(n, count);
  const idxs = pickUniqueRandomIndices(n, oversample);
  const cmds = idxs.map((i) => ['LINDEX', key, i]);
  const t2 = Date.now();
  const piped = await redisPipeline(cmds);
  const t3 = Date.now();
  const fetched = Array.isArray(piped) ? piped.map((r) => r?.result).filter(Boolean) : [];
  results.sampleLindex = {
    ms: t3 - t2,
    oversample,
    indices: idxs.length,
    fetched: fetched.length,
    bytesApprox: fetched.reduce((s, x) => s + String(x || '').length, 0),
  };

  results.speedupApprox =
    results.lrangeAll.ms > 0
      ? Number((results.lrangeAll.ms / Math.max(1, results.sampleLindex.ms)).toFixed(2))
      : null;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  console.log('Wrote', OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
