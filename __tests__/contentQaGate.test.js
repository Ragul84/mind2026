const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const {
  validateQuestionContent,
  isLivePushAllowed,
  resolveServeTrustStatus,
} = require(path.join(__dirname, '../scripts/lib/content-qa-gate.cjs'));

describe('contentQaGate', () => {
  const good = {
    question: 'Which article deals with equality before law?',
    options: ['Article 12', 'Article 14', 'Article 19', 'Article 21'],
    answer_index: 1,
  };

  it('validates good MCQ as validated', () => {
    const r = validateQuestionContent(good);
    assert.equal(r.ok, true);
    assert.equal(r.status, 'validated');
  });

  it('rejects empty stem and bad answer_index', () => {
    assert.equal(validateQuestionContent({ options: ['a', 'b', 'c', 'd'], answer_index: 0 }).ok, false);
    assert.equal(
      validateQuestionContent({ question: 'Q?', options: ['a', 'b', 'c', 'd'], answer_index: 9 }).ok,
      false,
    );
  });

  it('rejects meta junk', () => {
    const r = validateQuestionContent({
      question: 'This textbook chapter contains a concept map on the cover page',
      options: ['A', 'B', 'C', 'D'],
      answer_index: 0,
    });
    assert.equal(r.ok, false);
    assert.ok(r.issues.some((i) => i.code === 'meta_junk'));
  });

  it('live push gate and legacy serve status', () => {
    assert.equal(isLivePushAllowed('validated'), true);
    assert.equal(isLivePushAllowed('draft'), false);
    assert.equal(resolveServeTrustStatus({}), 'legacy_unverified');
    assert.equal(resolveServeTrustStatus({ trust_status: 'verified' }), 'verified');
  });

  it('detects duplicates via knownSignatures', () => {
    const r1 = validateQuestionContent(good);
    const known = new Set([r1.signature]);
    const r2 = validateQuestionContent(good, { knownSignatures: known });
    assert.equal(r2.ok, false);
    assert.ok(r2.issues.some((i) => i.code === 'duplicate'));
  });
});
