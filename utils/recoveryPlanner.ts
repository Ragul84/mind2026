import type { ConfidenceBand, MasteryState } from './learnerIntelligenceTypes';

export interface RecoveryCandidateQuestion {
  id: string;
  conceptIds: string[];
  familyKey?: string | null;
  difficulty?: string | null;
  trustStatus?: string | null;
  mappingStatus?: 'verified' | 'inferred' | 'unresolved';
  previouslySeen?: boolean;
  failedQuestion?: boolean;
}

export interface RecoveryPlanInput {
  conceptId: string;
  state: MasteryState;
  confidenceBand: ConfidenceBand;
  repeatErrors: number;
  questionSupply: RecoveryCandidateQuestion[];
  requestedCount?: number;
}

export function selectRecoveryQuestions(input: RecoveryPlanInput): RecoveryCandidateQuestion[] {
  const count = Math.max(3, Math.min(7, Math.round(input.requestedCount || (input.repeatErrors >= 2 ? 5 : 3))));
  const eligible = input.questionSupply
    .filter((q) => q.conceptIds.includes(input.conceptId))
    .filter((q) => q.mappingStatus === 'verified')
    .filter((q) => ['validated', 'verified'].includes(String(q.trustStatus || '').toLowerCase()))
    .sort((a, b) => Number(!!a.previouslySeen) - Number(!!b.previouslySeen) || Number(!!a.failedQuestion) - Number(!!b.failedQuestion));
  const selected: RecoveryCandidateQuestion[] = [];
  const families = new Set<string>();
  for (const question of eligible) {
    const family = String(question.familyKey || question.id);
    if (families.has(family)) continue;
    selected.push(question);
    families.add(family);
    if (selected.length === count) break;
  }
  return selected;
}

export function buildRecoveryTaskPlan(input: Pick<RecoveryPlanInput, 'state' | 'confidenceBand' | 'repeatErrors'>) {
  const count = input.repeatErrors >= 2 || input.state === 'WEAK' ? 5 : 3;
  return [
    { step: 'understand' as const },
    { step: 'practice' as const, count },
    { step: 'immediate_retest' as const, count: 2 },
    { step: 'delayed_retention' as const, count: 2 },
  ];
}

export function recoveryPriority(input: {
  state: MasteryState;
  repeatErrors: number;
  overdueDays: number;
  pyqImportance01: number;
  unfinishedRecovery: boolean;
}): number {
  // Importance prioritizes work; it is never an input into mastery.
  const weakness = input.state === 'AT_RISK' ? 45 : input.state === 'WEAK' ? 38 : input.state === 'DUE_FOR_REVIEW' ? 28 : 15;
  return Math.round(Math.max(0, Math.min(100,
    weakness + Math.min(20, input.repeatErrors * 6) + Math.min(15, Math.max(0, input.overdueDays)) + 12 * Math.max(0, Math.min(1, input.pyqImportance01)) + (input.unfinishedRecovery ? 8 : 0),
  )));
}

