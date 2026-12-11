const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const {
  canonicalQuestionId,
  isStableQuestionId,
  contentSignature,
  sha256Hex,
} = require(path.join(__dirname, '../scripts/lib/question-identity.cjs'));

describe('questionIdentity', () => {
  it('keeps stable ids', () => {
    assert.equal(canonicalQuestionId({ id: 'ncert-hist-001', question: 'Q?' }), 'ncert-hist-001');
    assert.equal(isStableQuestionId('abcdef'), true);
    assert.equal(isStableQuestionId('tmp_abc123'), false);
    assert.equal(isStableQuestionId(''), false);
  });

  it('derives mq_ hash when missing id', () => {
    const q = { question: 'What is the capital of India?', options: ['Mumbai', 'Delhi', 'Chennai', 'Kolkata'] };
    const id = canonicalQuestionId(q);
    assert.match(id, /^mq_[0-9a-f]{24}$/);
    assert.equal(canonicalQuestionId(q), id);
  });

  it('normalization collapses whitespace/case', () => {
    const a = contentSignature({ question: 'Hello   World!', options: ['A', 'B'] });
    const b = contentSignature({ question: 'hello world', options: ['a', 'b'] });
    assert.equal(a, b);
  });

  it('sha256Hex known vector', () => {
    assert.equal(
      sha256Hex('abc'),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
