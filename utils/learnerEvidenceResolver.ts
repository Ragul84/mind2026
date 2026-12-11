/**
 * Phase 4 progressive evidence policy.
 *
 * Product surfaces consume these resolved claims, never raw mastery rows. This
 * is the single client-side mirror of the server policy. The server remains
 * authoritative and supplies the supporting evidence tier.
 */

export type EvidenceTier = 0 | 1 | 2 | 3 | 4 | 5;
export type ClaimScope = 'cold_start' | 'subject' | 'topic' | 'concept_inferred' | 'concept_verified' | 'longitudinal';
export type WordingStrength = 'generic' | 'broad' | 'qualified' | 'specific' | 'longitudinal';
export type IntelligenceSurface =
  | 'home' | 'miga_chat' | 'live2d' | 'lesson' | 'daily_dose'
  | 'study_lab' | 'quick_sprint' | 'quiz_hub' | 'test_series'
  | 'pyq' | 'recovery' | 'notification';

export interface EvidenceSignal {
  nodeId?: string | null;
  nodeKind?: 'exam' | 'curriculum' | 'class' | 'subject' | 'chapter' | 'topic' | 'concept' | null;
  mappingStatus?: 'verified' | 'inferred' | 'unresolved' | null;
  mappingConfidence?: number | null;
  verifiedEventCount?: number;
  inferredEventCount?: number;
  independentSessions?: number;
  independentDays?: number;
  delayedRetentionPasses?: number;
  delayedRetentionFailures?: number;
}

export interface ResolvedLearnerClaim {
  id: string;
  type: 'needs_attention' | 'due_review' | 'strength' | 'retention' | 'progress' | 'continuity';
  subject?: string | null;
  topic?: string | null;
  concept?: string | null;
  nodeId?: string | null;
  state?: string | null;
  evidenceTier: EvidenceTier;
  scope: ClaimScope;
  confidence: number;
  supportingEventIds: string[];
  wordingStrength: WordingStrength;
  reason: string;
  updatedAt?: string | null;
  verifiedSource?: { label: string; objectId: string } | null;
}

export interface LearnerIdentityContext {
  exam?: string | null;
  curriculum?: string | null;
  classLevel?: number | null;
  language?: string | null;
  studyGoal?: string | null;
  dailyTimeBudgetMinutes?: number | null;
}

export type LearnerActionType =
  | 'START_RECOVERY' | 'START_ADAPTIVE_RECOVERY' | 'START_PRACTICE' | 'OPEN_TEST' | 'OPEN_PYQ'
  | 'OPEN_SOURCE' | 'CONTINUE_LESSON' | 'OPEN_STUDY_LAB'
  | 'OPEN_MASTERY' | 'OPEN_MISTAKES' | 'START_QUICK_SPRINT';

export interface ValidatedLearnerAction {
  id: string;
  type: LearnerActionType;
  title: string;
  reason: string;
  estimatedMinutes?: number | null;
  evidenceTier: EvidenceTier;
  target: {
    recoveryTaskId?: string;
    conceptId?: string;
    testId?: string;
    attemptId?: string;
    lessonId?: string;
    studyLabSessionId?: string;
    sourceId?: string;
    examId?: string;
    subjectId?: string;
    topicId?: string;
  };
  route: string;
}

export interface ProgressiveLearnerContext {
  schemaVersion: 'progressive_learner_context_v1';
  generatedAt: string;
  surface: IntelligenceSurface;
  identity: LearnerIdentityContext;
  claims: ResolvedLearnerClaim[];
  primaryAction: ValidatedLearnerAction | null;
  secondaryActions: ValidatedLearnerAction[];
  unfinished: ValidatedLearnerAction[];
  today: {
    questionsAttempted: number;
    correct: number;
    recoveriesCompleted: number;
    lessonsCompleted: number;
  };
  week: {
    questionsAttempted: number;
    correct: number;
    recoveriesCompleted: number;
    lessonsCompleted: number;
  };
  recentAssessment?: Record<string, unknown> | null;
  pedagogy?: {
    strategy: string;
    rationale: string;
    evidenceTier: EvidenceTier;
    personalizationStrength: 'none' | 'broad' | 'qualified' | 'specific' | 'longitudinal';
    requiresRetrievalEvidence: boolean;
    mayUpdateMastery: boolean;
  };
  source: 'live' | 'cache' | 'cold_start';
}

export function resolveEvidenceTier(signal: EvidenceSignal): EvidenceTier {
  const verified = Math.max(0, signal.verifiedEventCount || 0);
  const inferred = Math.max(0, signal.inferredEventCount || 0);
  const sessions = Math.max(0, signal.independentSessions || 0);
  const days = Math.max(0, signal.independentDays || 0);
  const delayed = Math.max(0, signal.delayedRetentionPasses || 0) + Math.max(0, signal.delayedRetentionFailures || 0);

  if (signal.nodeKind === 'concept' && verified > 0 && (delayed > 0 || (verified >= 3 && sessions >= 2 && days >= 2))) return 5;
  if (signal.nodeKind === 'concept' && signal.mappingStatus === 'verified' && (signal.mappingConfidence || 0) >= 0.9 && verified > 0) return 4;
  if (signal.nodeKind === 'concept' && signal.mappingStatus === 'inferred' && (signal.mappingConfidence || 0) >= 0.75 && inferred > 0) return 3;
  if (signal.nodeKind === 'topic') return 2;
  if (signal.nodeKind === 'subject') return 1;
  return 0;
}

export function policyForTier(tier: EvidenceTier): { scope: ClaimScope; wordingStrength: WordingStrength; allowsExactConceptClaim: boolean; allowsLongitudinalClaim: boolean } {
  if (tier === 5) return { scope: 'longitudinal', wordingStrength: 'longitudinal', allowsExactConceptClaim: true, allowsLongitudinalClaim: true };
  if (tier === 4) return { scope: 'concept_verified', wordingStrength: 'specific', allowsExactConceptClaim: true, allowsLongitudinalClaim: false };
  if (tier === 3) return { scope: 'concept_inferred', wordingStrength: 'qualified', allowsExactConceptClaim: false, allowsLongitudinalClaim: false };
  if (tier === 2) return { scope: 'topic', wordingStrength: 'broad', allowsExactConceptClaim: false, allowsLongitudinalClaim: false };
  if (tier === 1) return { scope: 'subject', wordingStrength: 'broad', allowsExactConceptClaim: false, allowsLongitudinalClaim: false };
  return { scope: 'cold_start', wordingStrength: 'generic', allowsExactConceptClaim: false, allowsLongitudinalClaim: false };
}

export function safeNeedsAttentionWording(claim: Pick<ResolvedLearnerClaim, 'evidenceTier' | 'subject' | 'topic' | 'concept' | 'state'>): string {
  const policy = policyForTier(claim.evidenceTier);
  if (policy.allowsLongitudinalClaim && claim.concept) return `You've had difficulty with ${claim.concept} across multiple learning checks.`;
  if (policy.allowsExactConceptClaim && claim.concept) return `${claim.concept} needs another focused review.`;
  if (claim.evidenceTier === 3 && claim.concept) return `You may need more practice with ${claim.concept}.`;
  if (claim.evidenceTier >= 2 && claim.topic) return `${claim.topic} needs more practice based on your recent attempts.`;
  if (claim.evidenceTier >= 1 && claim.subject) return `${claim.subject} has been weaker in your recent practice.`;
  return 'Continue your planned syllabus progression to build a stronger learning signal.';
}

export function canUseClaimOnSurface(claim: ResolvedLearnerClaim, surface: IntelligenceSurface): boolean {
  if (claim.evidenceTier === 0) return surface !== 'recovery';
  if (surface === 'recovery') return claim.evidenceTier >= 4;
  return true;
}
