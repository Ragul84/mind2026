/**
 * Node built-in test runner: node --test __tests__/questionSampling.test.js
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const {
  computeOversample,
  pickUniqueRandomIndices,
  shouldFullScan,
  SAMPLE_FULL_THRESHOLD,
  SAMPLE_MAX_OVERSAMPLE,
  SAMPLE_MIN_OVERSAMPLE,
} = require(path.join(__dirname, '../scripts/lib/question-sampling.cjs'));

describe('questionSampling', () => {
  it('full-scan threshold', () => {
    assert.equal(shouldFullScan(SAMPLE_FULL_THRESHOLD), true);
    assert.equal(shouldFullScan(SAMPLE_FULL_THRESHOLD + 1), false);
  });

  it('computeOversample caps', () => {
    // want = max(count*10, 80), then min(n, want, 200)
    assert.equal(computeOversample(10000, 15), 150);
    assert.equal(computeOversample(10000, 25), SAMPLE_MAX_OVERSAMPLE);
    assert.equal(computeOversample(50, 15), 50);
    assert.equal(computeOversample(1000, 2), SAMPLE_MIN_OVERSAMPLE);
    assert.equal(computeOversample(500, 20), SAMPLE_MAX_OVERSAMPLE);
  });

  it('pickUniqueRandomIndices unique and in range', () => {
    const idxs = pickUniqueRandomIndices(100, 20);
    assert.equal(idxs.length, 20);
    assert.equal(new Set(idxs).size, 20);
    assert.ok(idxs.every((i) => i >= 0 && i < 100));
  });

  it('respects exclude set', () => {
    const exclude = new Set([0, 1, 2, 3, 4]);
    const idxs = pickUniqueRandomIndices(10, 5, exclude);
    assert.equal(idxs.length, 5);
    assert.ok(idxs.every((i) => !exclude.has(i)));
  });

  it('returns empty when all excluded', () => {
    const exclude = new Set([0, 1, 2]);
    assert.deepEqual(pickUniqueRandomIndices(3, 5, exclude), []);
  });
});