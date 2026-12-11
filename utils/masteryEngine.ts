import type {
  ConfidenceBand,
  MasteryComputation,
  MasteryDiagnostic,
  MasteryEvidenceInput,
  MasteryState,
} from './learnerIntelligenceTypes';

const DAY_MS = 86_400_000;
const difficultyWeight = (difficulty?: string | null) => {
  const value = String(difficulty || '').toLowerCase();
  if (value === 'hard') return 1.2;
  if (value === 'easy') return 0.8;
  return 1;
};
const sourceWeight = (source: MasteryEvidenceInput['source']) => {
  if (source === 'test_series' || source === 'recovery') return 1;
  if (source === 'pyq') return 0.95;
  if (source === 'quiz_hub' || source === 'quick_sprint') return 0.8;
  return 0.65;
};
const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const dayKey = (iso: string) => iso.slice(0, 10);

export const MASTERY_ALGORITHM_VERSION = 'mastery_v1' as const;

/**
 * Transparent Mastery V1. Mapping confidence controls evidence weight; inferred
 * mappings are auditable but cannot independently create MASTERED state.
 * Recency schedules retrieval instead of silently erasing demonstrated mastery.
 */
export function computeMasteryV1(
  rawEvidence: MasteryEvidenceInput[],
  now = new Date(),
): MasteryComputation {
  const evidence = [...rawEvidence]
    .filter((event) => event.mappingStatus !== 'unresolved')
    .filter((event) => ['correct', 'incorrect', 'skipped'].includes(event.result))
    .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));

  if (!evidence.length) {
    return {
      state: 'UNSEEN', score: 0, confidenceScore: 0, confidenceBand: 'insufficient',
      nextReviewAt: null,
      diagnostic: { evidenceCount: 0, independentSessions: 0, independentDays: 0, correct: 0, incorrect: 0, skipped: 0, recentAccuracy: null, weightedAccuracy: null, repeatErrors: 0, delayedRetentionPasses: 0, delayedRetentionFailures: 0, reasons: ['No trusted attempt evidence yet.'] },
      algorithmVersion: MASTERY_ALGORITHM_VERSION,
    };
  }

  let weightedCorrect = 0;
  let weightedAttempted = 0;
  let recentCorrect = 0;
  let recentAttempted = 0;
  let correct = 0;
  let incorrect = 0;
  let skipped = 0;
  let delayedPasses = 0;
  let delayedFailures = 0;
  let consecutiveWrong = 0;
  let repeatErrors = 0;
  const sessions = new Set<string>();
  const days = new Set<string>();
  const verifiedEvents = evidence.filter((event) => (event.mappingStatus || 'inferred') === 'verified');

  for (const event of evidence) {
    const mappingWeight = event.mappingStatus === 'verified'
      ? 1
      : clamp(event.mappingConfidence ?? 0.6, 0.25, 0.8);
    const retentionWeight = event.retentionKind === 'delayed' ? 1.35 : event.retentionKind === 'immediate' ? 1.1 : 1;
    const weight = difficultyWeight(event.difficulty) * sourceWeight(event.source) * mappingWeight * retentionWeight;
    days.add(dayKey(event.occurredAt));
    sessions.add(event.sourceSessionId || `${event.source}:${dayKey(event.occurredAt)}`);
    if (event.result === 'correct') {
      correct += 1;
      weightedCorrect += weight;
      weightedAttempted += weight;
      consecutiveWrong = 0;
      if (event.retentionKind === 'delayed') delayedPasses += 1;
    } else if (event.result === 'incorrect') {
      incorrect += 1;
      weightedAttempted += weight;
      consecutiveWrong += 1;
      if (consecutiveWrong >= 2) repeatErrors += 1;
      if (event.retentionKind === 'delayed') delayedFailures += 1;
    } else {
      skipped += 1;
      consecutiveWrong = 0;
    }
    if (Date.parse(event.occurredAt) >= now.getTime() - 30 * DAY_MS && event.result !== 'skipped') {
      recentAttempted += 1;
      if (event.result === 'correct') recentCorrect += 1;
    }
  }

  const weightedAccuracy = weightedAttempted ? weightedCorrect / weightedAttempted : null;
  const recentAccuracy = recentAttempted ? recentCorrect / recentAttempted : null;
  const retentionAttempts = delayedPasses + delayedFailures;
  const retentionAccuracy = retentionAttempts ? delayedPasses / retentionAttempts : null;
  const base = 100 * (
    0.62 * (weightedAccuracy ?? 0) +
    0.23 * (recentAccuracy ?? weightedAccuracy ?? 0) +
    0.15 * (retentionAccuracy ?? weightedAccuracy ?? 0)
  );
  const score = Math.round(clamp(base - Math.min(18, repeatErrors * 4)));
  const effectiveEvidence = Math.min(20, evidence.length) / 20;
  const sessionBreadth = Math.min(1, sessions.size / 5);
  const dayBreadth = Math.min(1, days.size / 4);
  const verifiedShare = verifiedEvents.length / evidence.length;
  const confidenceScore = Math.round(clamp(100 * (0.38 * effectiveEvidence + 0.24 * sessionBreadth + 0.23 * dayBreadth + 0.15 * verifiedShare)));
  const confidenceBand: ConfidenceBand = confidenceScore >= 65 ? 'established' : confidenceScore >= 35 ? 'emerging' : 'insufficient';

  let state: MasteryState;
  if (evidence.length < 2) state = 'INTRODUCED';
  else if ((score < 45 && evidence.length >= 3) || (repeatErrors >= 1 && evidence.length >= 2)) state = 'WEAK';
  else if (score < 50) state = 'LEARNING';
  else if (score < 70) state = 'DEVELOPING';
  else if (score < 85 || confidenceBand === 'insufficient') state = 'PROFICIENT';
  else if (confidenceBand === 'established' && delayedPasses >= 2 && days.size >= 4 && verifiedEvents.length >= 4) state = 'MASTERED';
  else state = 'PROFICIENT';

  const lastEvent = evidence[evidence.length - 1];
  const lastAt = new Date(lastEvent.occurredAt);
  const intervalDays = state === 'WEAK' ? 1 : state === 'LEARNING' ? 2 : state === 'DEVELOPING' ? 5 : state === 'PROFICIENT' ? 14 : state === 'MASTERED' ? 35 : 3;
  const adjustedInterval = Math.max(1, Math.round(intervalDays * (1 - Math.min(0.45, repeatErrors * 0.08))));
  const nextReview = new Date(lastAt.getTime() + adjustedInterval * DAY_MS);
  const due = nextReview.getTime() <= now.getTime();
  if (due && state === 'MASTERED') state = 'DUE_FOR_REVIEW';
  else if (due && state === 'PROFICIENT') state = 'DUE_FOR_REVIEW';
  if (due && delayedFailures > delayedPasses && ['DUE_FOR_REVIEW', 'PROFICIENT', 'MASTERED'].includes(state)) state = 'AT_RISK';

  const reasons: string[] = [];
  if (repeatErrors) reasons.push(`${repeatErrors} repeated error pattern${repeatErrors === 1 ? '' : 's'} detected.`);
  if (recentAccuracy !== null) reasons.push(`${Math.round(recentAccuracy * 100)}% correct across ${recentAttempted} recent attempted question${recentAttempted === 1 ? '' : 's'}.`);
  if (delayedPasses) reasons.push(`${delayedPasses} delayed retention check${delayedPasses === 1 ? '' : 's'} passed.`);
  if (delayedFailures) reasons.push(`${delayedFailures} delayed retention check${delayedFailures === 1 ? '' : 's'} missed.`);
  if (confidenceBand === 'insufficient') reasons.push('More independent evidence is needed before calling this concept strong.');
  if (due) reasons.push('Another retrieval attempt is due; demonstrated mastery has not been erased.');

  const diagnostic: MasteryDiagnostic = {
    evidenceCount: evidence.length,
    independentSessions: sessions.size,
    independentDays: days.size,
    correct,
    incorrect,
    skipped,
    recentAccuracy: recentAccuracy === null ? null : Math.round(recentAccuracy * 100) / 100,
    weightedAccuracy: weightedAccuracy === null ? null : Math.round(weightedAccuracy * 100) / 100,
    repeatErrors,
    delayedRetentionPasses: delayedPasses,
    delayedRetentionFailures: delayedFailures,
    reasons,
  };
  return { state, score, confidenceScore, confidenceBand, nextReviewAt: nextReview.toISOString(), diagnostic, algorithmVersion: MASTERY_ALGORITHM_VERSION };
}
