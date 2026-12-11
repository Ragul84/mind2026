/**
 * Assessment V2 Phase 1C — content QA gate (TypeScript / app + shared rules).
 * Mirror: scripts/lib/content-qa-gate.cjs (Node ingest).
 *
 * Statuses: draft | validated | verified | rejected | quarantined | legacy_unverified
 * Live RPUSH requires at least `validated`. Legacy serve marks missing as
 * legacy_unverified — do NOT quarantine the whole bank.
 */

export type TrustStatus =
  | 'draft'
  | 'validated'
  | 'verified'
  | 'rejected'
  | 'quarantined'
  | 'legacy_unverified';

export const TRUST_STATUSES: TrustStatus[] = [
  'draft',
  'validated',
  'verified',
  'rejected',
  'quarantined',
  'legacy_unverified',
];

export interface ContentQaIssue {
  code: string;
  message: string;
}

export interface ContentQaResult {
  ok: boolean;
  status: TrustStatus;
  issues: ContentQaIssue[];
  signature: string;
}

const META_JUNK = [
  /(^|\b)(textbook|booklet|publication|publisher|author|preface|foreword|introduction|index|glossary|appendix|answer key)(\b|$)/i,
  /\b(concept map|qr code|scan the qr|camera detects|back cover|inside cover|title page|cover page)\b/i,
  /\b(our textbook|this textbook|textbook page|textbook chapter|this chapter contains)\b/i,
  /\b(new syllabus|syllabus is published)\b/i,
  /\b(given passage|provided textbook|textbook passage)\b/i,
];

function stemOf(q: any): string {
  return String(q?.question_text || q?.question || q?.prompt || q?.passage || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeSig(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Duplicate signature: normalized stem hash-ish (stable string, not crypto). */
export function duplicateSignature(q: any): string {
  return normalizeSig(stemOf(q));
}

function isMetaJunk(stem: string): boolean {
  if (!stem) return true;
  return META_JUNK.some((re) => re.test(stem));
}

/**
 * Validate a question object for ingest / serve gating.
 * @param redisKey optional — when provided, caller may also run relevance helper
 */
export function validateQuestionContent(
  q: any,
  opts?: {
    redisKey?: string;
    relevanceCheck?: (q: any, key: string) => boolean;
    knownSignatures?: Set<string>;
  },
): ContentQaResult {
  const issues: ContentQaIssue[] = [];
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
    if (optsArr.some((o: any) => o === undefined || o === null || String(o).trim() === '')) {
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
  if (opts?.knownSignatures?.has(sig) && sig) {
    issues.push({ code: 'duplicate', message: 'duplicate stem signature' });
  }

  if (opts?.redisKey && typeof opts.relevanceCheck === 'function') {
    try {
      if (!opts.relevanceCheck(q, opts.redisKey)) {
        issues.push({ code: 'relevance', message: 'off-topic for redis key' });
      }
    } catch {
      /* fail-open on helper errors */
    }
  }

  if (issues.length) {
    return { ok: false, status: 'rejected', issues, signature: sig };
  }
  return { ok: true, status: 'validated', issues: [], signature: sig };
}

/** Live push allowed only when status is validated or verified. */
export function isLivePushAllowed(status: TrustStatus | string | undefined): boolean {
  return status === 'validated' || status === 'verified';
}

/** Legacy bank items without trust_status serve as legacy_unverified. */
export function resolveServeTrustStatus(q: any): TrustStatus {
  const raw = String(q?.trust_status || '').toLowerCase().trim();
  if ((TRUST_STATUSES as string[]).includes(raw)) return raw as TrustStatus;
  return 'legacy_unverified';
}
