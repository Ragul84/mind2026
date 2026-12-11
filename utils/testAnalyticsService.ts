/** Pure assessment analytics helpers. Ranked scores themselves stay server-side. */

import type { DimensionScore, FrozenQuestion, SpeedBandCounts, TestAnswerDetail } from './testSeriesTypes';

export type AnswerDetail = TestAnswerDetail;

export function classifySpeedAccuracy(input: {
  correct: boolean;
  skipped: boolean;
  responseMs: number | null | undefined;
  thresholdMs: number;
}): keyof SpeedBandCounts | 'skipped' {
  if (input.skipped || input.responseMs == null) return 'skipped';
  const fast = input.responseMs <= input.thresholdMs;
  if (input.correct && fast) return 'fast_correct';
  if (input.correct) return 'slow_correct';
  if (fast) return 'fast_wrong';
  return 'slow_wrong';
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function buildSpeedBands(
  questions: FrozenQuestion[],
  answers: Record<string, AnswerDetail>,
  correctness: Record<string, boolean | null>,
  expectedMsBySubject?: Record<string, number>,
): { bands: SpeedBandCounts; thresholds: Record<string, number>; insights: string[] } {
  const timings: Record<string, number[]> = {};
  for (const question of questions) {
    const answer = answers[question.id];
    if (answer?.response_ms != null && answer.selected != null) {
      const subject = String(question.subject || 'General');
      (timings[subject] ||= []).push(answer.response_ms);
    }
  }
  const thresholds: Record<string, number> = {};
  for (const [subject, values] of Object.entries(timings)) {
    thresholds[subject] = expectedMsBySubject?.[subject.toLowerCase()] ?? expectedMsBySubject?.[subject] ?? median(values) ?? 60_000;
  }
  const bands: SpeedBandCounts = { fast_correct: 0, slow_correct: 0, fast_wrong: 0, slow_wrong: 0 };
  const perSubject: Record<string, { correct: number; attempted: number; slowCorrect: number; fastWrong: number }> = {};
  for (const question of questions) {
    const answer = answers[question.id];
    const skipped = answer?.selected == null;
    const correct = correctness[question.id] === true;
    const subject = String(question.subject || 'General');
    const band = classifySpeedAccuracy({ correct, skipped, responseMs: answer?.response_ms, thresholdMs: thresholds[subject] ?? 60_000 });
    if (band !== 'skipped') bands[band] += 1;
    const stat = (perSubject[subject] ||= { correct: 0, attempted: 0, slowCorrect: 0, fastWrong: 0 });
    if (!skipped) { stat.attempted += 1; if (correct) stat.correct += 1; if (band === 'slow_correct') stat.slowCorrect += 1; if (band === 'fast_wrong') stat.fastWrong += 1; }
  }
  const insights: string[] = [];
  for (const [subject, stat] of Object.entries(perSubject)) {
    if (stat.attempted < 4) continue;
    const accuracy = stat.correct / stat.attempted;
    if (accuracy >= 0.7 && stat.slowCorrect / Math.max(stat.correct, 1) >= 0.5) insights.push(`You are accurate in ${subject} but spending too long.`);
    else if (accuracy < 0.45 && stat.fastWrong >= 3) insights.push(`${subject}: fast mistakes are costing marks.`);
    else if (accuracy >= 0.8) insights.push(`${subject}: strong accuracy on this paper.`);
  }
  return { bands, thresholds, insights };
}

export function aggregateByDimension(
  questions: FrozenQuestion[],
  answers: Record<string, AnswerDetail>,
  correctness: Record<string, boolean | null>,
  dimension: 'subject' | 'topic' | 'section',
  marksPerQuestion: number,
  negativeMark: number,
): DimensionScore[] {
  const rows = new Map<string, DimensionScore & { timings: number[] }>();
  for (const question of questions) {
    const key = dimension === 'subject' ? String(question.subject || 'Unknown') : dimension === 'topic' ? String(question.topic || 'Unclassified') : String(question.sectionId || 'main');
    const row = rows.get(key) || { dimension: key, attempted: 0, correct: 0, incorrect: 0, skipped: 0, accuracy: 0, net_marks: 0, avg_response_ms: null, timings: [] };
    const answer = answers[question.id];
    if (answer?.selected == null) row.skipped += 1;
    else {
      row.attempted += 1;
      if (correctness[question.id]) { row.correct += 1; row.net_marks += marksPerQuestion; }
      else { row.incorrect += 1; row.net_marks -= negativeMark; }
      if (answer.response_ms != null) row.timings.push(answer.response_ms);
    }
    rows.set(key, row);
  }
  return [...rows.values()].map(({ timings, ...row }) => ({ ...row, accuracy: row.attempted ? row.correct / row.attempted : 0, avg_response_ms: timings.length ? Math.round(timings.reduce((sum, value) => sum + value, 0) / timings.length) : null }));
}

/**
 * Weak Topic Score (0-100, higher means weaker):
 * base = .45*(1-recentAccuracy) + .30*repeatErrorRate
 *      + .15*averageDifficulty + .10*recencyWeight
 * score = base * (.65 + .35*min(1,evidenceCount/12)).
 * Fewer than five attempts is always insufficient evidence.
 */
export function weakTopicScore(input: {
  recentAccuracy: number;
  repeatErrorRate: number;
  n: number;
  avgDifficulty01: number;
  recencyWeight01: number;
}): { score: number | null; label: 'weak' | 'watch' | 'insufficient_evidence'; reason: string } {
  if (input.n < 5) return { score: null, label: 'insufficient_evidence', reason: `Need at least 5 attempts (have ${input.n})` };
  const base = 0.45 * (1 - clamp(input.recentAccuracy)) + 0.3 * clamp(input.repeatErrorRate) + 0.15 * clamp(input.avgDifficulty01) + 0.1 * clamp(input.recencyWeight01);
  const confidence = Math.min(1, input.n / 12);
  const score = Math.round(100 * base * (0.65 + 0.35 * confidence));
  return { score, label: score >= 55 ? 'weak' : 'watch', reason: `accuracy ${Math.round(input.recentAccuracy * 100)}%, repeat-error rate ${Math.round(input.repeatErrorRate * 100)}%, ${input.n} attempts` };
}

export function strongTopicCheck(input: { recentAccuracy: number; repeatErrorRate: number; n: number }): { strong: boolean; reason: string } {
  if (input.n < 8) return { strong: false, reason: `Need at least 8 attempts (have ${input.n})` };
  if (input.recentAccuracy < 0.8) return { strong: false, reason: 'Accuracy below 80%' };
  if (input.repeatErrorRate > 0.15) return { strong: false, reason: 'Repeat-error rate above 15%' };
  return { strong: true, reason: 'Reliable strength with enough evidence' };
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
