import type {
  ProgressiveLearnerContext,
  ResolvedLearnerClaim,
  ValidatedLearnerAction,
} from './learnerEvidenceResolver';

export type LessonAdaptation = 'foundation' | 'standard' | 'targeted_application';

export interface SprintMix {
  due: number;
  weak: number;
  maintenance: number;
  coverage: number;
  rationale: string;
}

export interface DailyLearningStory {
  completed: string[];
  remaining: string[];
  isEmpty: boolean;
}

const stateIsStrong = (claim: ResolvedLearnerClaim) => ['PROFICIENT', 'MASTERED'].includes(String(claim.state));
const stateNeedsWork = (claim: ResolvedLearnerClaim) => ['WEAK', 'AT_RISK', 'LEARNING'].includes(String(claim.state));
const stateIsDue = (claim: ResolvedLearnerClaim) => ['DUE_FOR_REVIEW', 'AT_RISK'].includes(String(claim.state)) || claim.type === 'due_review';

export function resolveLessonAdaptation(context: ProgressiveLearnerContext, nodeId?: string | null, label?: string | null): {
  mode: LessonAdaptation;
  reason: string;
  evidenceTier: number;
} {
  const normalizedLabel = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const claim = context.claims.find((item) =>
    (!!nodeId && item.nodeId === nodeId) ||
    (!!normalizedLabel && [item.concept, item.topic, item.subject].some((value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === normalizedLabel))
  );
  if (!claim) return { mode: 'foundation', reason: 'No trusted prior evidence for this lesson yet.', evidenceTier: 0 };
  if (claim.evidenceTier >= 4 && stateIsStrong(claim)) {
    return { mode: 'targeted_application', reason: 'Verified evidence supports moving beyond the foundation.', evidenceTier: claim.evidenceTier };
  }
  if (claim.evidenceTier >= 2) return { mode: 'standard', reason: claim.reason, evidenceTier: claim.evidenceTier };
  return { mode: 'foundation', reason: 'Available evidence is too broad to skip lesson foundations.', evidenceTier: claim.evidenceTier };
}

export function buildQuickSprintMix(context: ProgressiveLearnerContext, questionCount = 10): SprintMix {
  const count = Math.max(3, Math.min(30, Math.round(questionCount)));
  const hasDue = context.claims.some(stateIsDue);
  const hasWeak = context.claims.some(stateNeedsWork);
  // Coverage is always retained. Personalisation cannot create a weakness prison.
  const due = hasDue ? Math.floor(count * 0.3) : 0;
  const weak = hasWeak ? Math.floor(count * 0.25) : 0;
  const maintenance = context.claims.some(stateIsStrong) ? Math.max(1, Math.floor(count * 0.15)) : 0;
  const coverage = count - due - weak - maintenance;
  return {
    due,
    weak,
    maintenance,
    coverage,
    rationale: hasDue || hasWeak
      ? 'Mixes due and weaker areas with maintenance and broader syllabus coverage.'
      : 'Uses broad syllabus coverage until stronger learner evidence exists.',
  };
}

export function resolveLiveTutorContinuity(context: ProgressiveLearnerContext): {
  prompt: string;
  action: ValidatedLearnerAction;
} | null {
  const action = context.unfinished[0] || null;
  if (!action) return null;
  const allowed = new Set(['START_RECOVERY', 'CONTINUE_LESSON', 'OPEN_STUDY_LAB']);
  if (!allowed.has(action.type)) return null;
  return { prompt: `Want to continue ${action.title.toLowerCase()} from earlier?`, action };
}

export function buildPreTestWarmup(context: ProgressiveLearnerContext): {
  visible: boolean;
  title: string;
  details: string[];
  action: ValidatedLearnerAction | null;
} {
  const due = context.claims.filter(stateIsDue).slice(0, 2);
  const repeated = context.claims.find((claim) => claim.evidenceTier >= 5 && stateNeedsWork(claim));
  const action = context.secondaryActions.find((candidate) => candidate.type === 'START_PRACTICE') || null;
  const details = [
    due.length ? `${due.length} area${due.length === 1 ? '' : 's'} due for recall` : '',
    repeated ? 'One longitudinal difficulty is worth a quick check' : '',
  ].filter(Boolean);
  return { visible: details.length > 0, title: 'Before this test', details, action };
}

export function buildDailyLearningStory(context: ProgressiveLearnerContext): DailyLearningStory {
  const completed: string[] = [];
  if (context.today.lessonsCompleted) completed.push(`${context.today.lessonsCompleted} lesson${context.today.lessonsCompleted === 1 ? '' : 's'} completed`);
  if (context.today.questionsAttempted) completed.push(`${context.today.questionsAttempted} practice question${context.today.questionsAttempted === 1 ? '' : 's'}`);
  if (context.today.recoveriesCompleted) completed.push(`${context.today.recoveriesCompleted} recovery check${context.today.recoveriesCompleted === 1 ? '' : 's'} completed`);
  const remaining = context.primaryAction ? [context.primaryAction.title] : [];
  return { completed, remaining, isEmpty: completed.length === 0 && remaining.length === 0 };
}

export function safePostAssessmentStatements(context: ProgressiveLearnerContext): string[] {
  const assessment = context.recentAssessment || {};
  const statements: string[] = [];
  const score = Number(assessment.net_score);
  const max = Number(assessment.max_marks);
  if (Number.isFinite(score) && Number.isFinite(max) && max > 0) statements.push(`Latest test: ${score} out of ${max}.`);
  const top = context.claims.find((claim) => claim.type === 'needs_attention');
  if (top) statements.push(top.reason);
  return statements;
}
