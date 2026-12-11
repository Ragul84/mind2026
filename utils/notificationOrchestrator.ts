import type { ProgressiveLearnerContext, ValidatedLearnerAction } from './learnerEvidenceResolver';

export interface NotificationCandidate { id: string; kind: 'retention_due' | 'recovery_ready' | 'scheduled_test' | 'unfinished' | 'daily_dose' | 'achievement'; title: string; body: string; action?: ValidatedLearnerAction | null; urgency: number; lastNotifiedAt?: string | null }

export function chooseLearningNotification(
  candidates: NotificationCandidate[],
  context: ProgressiveLearnerContext,
  now = new Date(),
  options: { maxPerDay?: number; sentToday?: number; quietStartHour?: number; quietEndHour?: number } = {},
): NotificationCandidate | null {
  const maxPerDay = Math.max(0, options.maxPerDay ?? 2);
  const sentToday = Math.max(0, options.sentToday ?? 0);
  const quietStart = Math.max(0, Math.min(23, options.quietStartHour ?? 21));
  const quietEnd = Math.max(0, Math.min(23, options.quietEndHour ?? 8));
  const hour = now.getHours();
  const insideQuietHours = quietStart > quietEnd
    ? hour >= quietStart || hour < quietEnd
    : hour >= quietStart && hour < quietEnd;
  if (maxPerDay <= sentToday || insideQuietHours) return null;
  const eligible = [...candidates]
    .filter((candidate) => !candidate.lastNotifiedAt || now.getTime() - Date.parse(candidate.lastNotifiedAt) >= 20 * 60 * 60_000)
    .sort((a, b) => {
      const continuityA = candidateIsContinuity(a, context) ? 20 : 0;
      const continuityB = candidateIsContinuity(b, context) ? 20 : 0;
      return b.urgency + continuityB - (a.urgency + continuityA);
    });
  const seenKinds = new Set<string>();
  return eligible.filter((candidate) => {
    if (seenKinds.has(candidate.kind)) return false;
    seenKinds.add(candidate.kind);
    return true;
  })[0] || null;
}

const candidateIsContinuity = (candidate: NotificationCandidate, context: ProgressiveLearnerContext) => Boolean(candidate.action && context.unfinished.some((action) => action.id === candidate.action?.id));
