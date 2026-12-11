import type { ProgressiveLearnerContext, ResolvedLearnerClaim } from './learnerEvidenceResolver';

export type DailyDoseSlot = 'CORE' | 'RECALL' | 'PRACTICE' | 'PYQ' | 'RECOVERY';
export interface DailyDosePlanItem { slot: DailyDoseSlot; minutes: number; title: string; claimId?: string; optional?: boolean }

const firstDue = (claims: ResolvedLearnerClaim[]) => claims.find((claim) => ['due_review', 'retention'].includes(claim.type) || ['DUE_FOR_REVIEW', 'AT_RISK'].includes(String(claim.state)));
const firstWeak = (claims: ResolvedLearnerClaim[]) => claims.find((claim) => claim.type === 'needs_attention' || claim.state === 'WEAK');

export function composeDailyDose(context: ProgressiveLearnerContext, requestedMinutes?: number): DailyDosePlanItem[] {
  const budget = [5, 10, 20, 30].reduce((best, value) => Math.abs(value - Number(requestedMinutes || context.identity.dailyTimeBudgetMinutes || 10)) < Math.abs(best - Number(requestedMinutes || context.identity.dailyTimeBudgetMinutes || 10)) ? value : best, 10);
  const due = firstDue(context.claims);
  const weak = firstWeak(context.claims);
  const adaptiveSlots = Number(Boolean(due)) + Number(Boolean(weak));
  const adaptiveMinutes = adaptiveSlots ? Math.max(adaptiveSlots, Math.round(budget * 0.4)) : 0;
  const dueMinutes = due ? Math.max(1, Math.floor(adaptiveMinutes / adaptiveSlots)) : 0;
  const weakMinutes = weak ? Math.max(1, adaptiveMinutes - dueMinutes) : 0;
  const core = Math.max(1, budget - dueMinutes - weakMinutes);
  const plan: DailyDosePlanItem[] = [{ slot: 'CORE', minutes: core, title: 'Continue planned syllabus learning' }];
  if (due) plan.push({ slot: 'RECALL', minutes: dueMinutes, title: `Recall ${due.topic || due.concept || due.subject || 'a due area'}`, claimId: due.id });
  if (weak) plan.push({ slot: weak.evidenceTier >= 4 ? 'RECOVERY' : 'PRACTICE', minutes: weakMinutes, title: `Practise ${weak.topic || weak.concept || weak.subject || 'a priority area'}`, claimId: weak.id });
  if (plan.reduce((sum, item) => sum + item.minutes, 0) < budget) plan.push({ slot: 'PRACTICE', minutes: budget - plan.reduce((sum, item) => sum + item.minutes, 0), title: 'Finish with active recall' });
  return plan.filter((item) => item.minutes > 0);
}
