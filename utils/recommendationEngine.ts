import { recoveryPriority } from './recoveryPlanner';
import type { MasteryState } from './learnerIntelligenceTypes';

export type RecommendationKind = 'continue_lesson' | 'recovery_quiz' | 'review_concept' | 'scheduled_test' | 'pyq_practice' | 'quick_sprint' | 'studylab';
export interface RecommendationCandidate {
  id: string;
  kind: RecommendationKind;
  subject?: string | null;
  state?: MasteryState;
  repeatErrors?: number;
  overdueDays?: number;
  pyqImportance01?: number;
  unfinished?: boolean;
  scheduledSoon?: boolean;
  recencyPenalty?: number;
}

export function rankNextActions(candidates: RecommendationCandidate[], limit = 5): (RecommendationCandidate & { score: number; reason: string })[] {
  const seenSubjects = new Map<string, number>();
  return candidates.map((candidate) => {
    let score = 20;
    let reason = 'Useful next learning action.';
    if (candidate.kind === 'recovery_quiz' || candidate.kind === 'review_concept') {
      score = recoveryPriority({ state: candidate.state || 'LEARNING', repeatErrors: candidate.repeatErrors || 0, overdueDays: candidate.overdueDays || 0, pyqImportance01: candidate.pyqImportance01 || 0, unfinishedRecovery: !!candidate.unfinished });
      reason = candidate.unfinished ? 'Continue an unfinished recovery.' : 'Based on recent mistakes and review timing.';
    } else if (candidate.kind === 'scheduled_test' && candidate.scheduledSoon) {
      score = 72;
      reason = 'A scheduled assessment is approaching.';
    } else if (candidate.kind === 'continue_lesson' && candidate.unfinished) {
      score = 62;
      reason = 'Continue where you stopped.';
    } else if (candidate.kind === 'pyq_practice') {
      score = 35 + 20 * Math.max(0, Math.min(1, candidate.pyqImportance01 || 0));
      reason = 'Frequently tested historically; mastery is evaluated separately.';
    }
    score -= Math.max(0, candidate.recencyPenalty || 0);
    return { ...candidate, score: Math.round(score), reason };
  }).sort((a, b) => b.score - a.score).filter((candidate) => {
    const subject = candidate.subject || 'general';
    const used = seenSubjects.get(subject) || 0;
    if (used >= 2) return false;
    seenSubjects.set(subject, used + 1);
    return true;
  }).slice(0, Math.max(1, Math.min(10, limit)));
}
