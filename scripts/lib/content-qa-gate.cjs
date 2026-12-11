/**
 * Assessment V2 Phase 1C — Node mirror of utils/contentQaGate.ts for ingest.
 * Used by scripts/lib/safe-quiz-rpush.cjs.
 */
'use strict';

const TRUST_STATUSES = [
  'draft',
  'validated',
  'verified',
  'rejected',
  'quarantined',
  'legacy_unverified',
];

const META_JUNK = [
  /(^|\b)(textbook|booklet|publication|publisher|author|preface|foreword|introduction|index|glossary|appendix|answer key)(\b|$)/i,
  /\b(concept map|qr code|scan the qr|camera detects|back cover|inside cover|title page|cover page)\b/i,
  /\b(our textbook|this textbook|textbook page|textbook chapter|this chapter contains)\b/i,
  /\b(new syllabus|syllabus is published)\b/i,
  /\b(given passage|provided textbook|textbook passage)\b/i,
];

function stemOf(q) {
  return String(q?.question_text || q?.question || q?.prompt || q?.passage || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeSig(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function duplicateSignature(q) {
  return normalizeSig(stemOf(q));
}

function isMetaJunk(stem) {
  if (!stem) return true;
  return META_JUNK.some((re) => re.test(stem));
}

function validateQuestionContent(q, opts) {
  opts = opts || {};
  const issues = [];
  if (!q || typeof q !== 'object') {
    return {
      ok: false,
      status: 'rejected',
      issues: [{ code: 'schema', message: 'not an object' }],
      signature: '',
    };
  }

  const stem = stemOf(q);
  if (!stem) issues.push({ code: 'empty_stem', message: 'missing question stem' });
  if (stem && isMetaJunk(stem)) issues.push({ code: 'meta_junk', message: 'stem looks like textbook meta' });

  const optsArr = Array.isArray(q.options) ? q.options : null;
  const pairs = Array.isArray(q.pairs) ? q.pairs : null;
  if (!optsArr && !(pairs && pairs.length >= 2)) {
    issues.push({ code: 'options', message: 'need options[] or pairs[]' });
  } else if (optsArr) {
    if (optsArr.length < 2) issues.push({ code: 'options_len', message: 'options length < 2' });
    if (optsArr.some((o) => o === undefined || o === null || String(o).trim() === '')) {
      issues.push({ code: 'options_empty', message: 'blank option' });
    }
  }

  const answerIndex =
    typeof q.answer_index === 'number'
      ? q.answer_index
      : typeof q.correct_answer === 'number'
        ? q.correct_answer
        : undefined;
  if (optsArr && optsArr.length >= 2 && typeof answerIndex === 'number') {
    if (answerIndex < 0 || answerIndex >= optsArr.length) {
      issues.push({ code: 'answer_index', message: 'answer_index out of range' });
    }
  }

  const sig = duplicateSignature(q);
  if (opts.knownSignatures && opts.knownSignatures.has(sig) && sig) {
    issues.push({ code: 'duplicate', message: 'duplicate stem signature' });
  }

  if (opts.redisKey && typeof opts.relevanceCheck === 'function') {
    try {
      if (!opts.relevanceCheck(q, opts.redisKey)) {
        issues.push({ code: 'relevance', message: 'off-topic for redis key' });
      }
    } catch (_) {
      /* fail-open */
    }
  }

  if (issues.length) return { ok: false, status: 'rejected', issues, signature: sig };
  return { ok: true, status: 'validated', issues: [], signature: sig };
}

function isLivePushAllowed(status) {
  return status === 'validated' || status === 'verified';
}

function resolveServeTrustStatus(q) {
  const raw = String(q?.trust_status || '')
    .toLowerCase()
    .trim();
  if (TRUST_STATUSES.includes(raw)) return raw;
  return 'legacy_unverified';
}

module.exports = {
  TRUST_STATUSES,
  validateQuestionContent,
  isLivePushAllowed,
  resolveServeTrustStatus,
  duplicateSignature,
  stemOf,
};
