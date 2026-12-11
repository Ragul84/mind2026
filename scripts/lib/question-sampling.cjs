'use strict';

const SAMPLE_FULL_THRESHOLD = 64;
const SAMPLE_MAX_OVERSAMPLE = 200;
const SAMPLE_MIN_OVERSAMPLE = 80;
const SAMPLE_MAX_ROUNDS = 3;

function computeOversample(n, count) {
  const want = Math.max(count * 10, SAMPLE_MIN_OVERSAMPLE);
  return Math.min(n, want, SAMPLE_MAX_OVERSAMPLE);
}

function pickUniqueRandomIndices(n, k, exclude) {
  if (n <= 0 || k <= 0) return [];
  const banned = exclude instanceof Set ? exclude : new Set(exclude || []);
  const available = n - banned.size;
  if (available <= 0) return [];
  const take = Math.min(k, available);

  if (banned.size > 0 && banned.size > n * 0.3) {
    const pool = [];
    for (let i = 0; i < n; i++) if (!banned.has(i)) pool.push(i);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, take);
  }

  const picked = new Set();
  let guard = 0;
  while (picked.size < take && guard < take * 40 + 20) {
    guard += 1;
    const idx = Math.floor(Math.random() * n);
    if (banned.has(idx) || picked.has(idx)) continue;
    picked.add(idx);
  }
  return Array.from(picked);
}

function shouldFullScan(n) {
  return n <= SAMPLE_FULL_THRESHOLD;
}

module.exports = {
  SAMPLE_FULL_THRESHOLD,
  SAMPLE_MAX_OVERSAMPLE,
  SAMPLE_MIN_OVERSAMPLE,
  SAMPLE_MAX_ROUNDS,
  computeOversample,
  pickUniqueRandomIndices,
  shouldFullScan,
};
