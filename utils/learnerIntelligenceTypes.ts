/** MindGains Phase 3 — shared learner-intelligence contracts. */

export type LearningNodeKind =
  | 'exam'
  | 'curriculum'
  | 'class'
  | 'subject'
  | 'chapter'
  | 'topic'
  | 'concept';

export type ConceptMappingStatus = 'verified' | 'inferred' | 'unresolved';
export type MappingSource = 'editorial' | 'question_metadata' | 'textbook' | 'pyq' | 'assisted';
export type LearnerEvidenceSource =
  | 'quiz_hub'
  | 'quick_sprint'
  | 'test_series'
  | 'pyq'
  | 'recovery'
  | 'revision'
  | 'lesson'
  | 'miga'
  | 'live2d'
  | 'study_lab'
  | 'daily_dose'
  | 'home';
export type LearnerEventType =
  | 'QUESTION_ATTEMPTED'
  | 'CONCEPT_REVIEWED'
  | 'LESSON_COMPLETED'
  | 'REMEDIATION_STARTED'
  | 'REMEDIATION_COMPLETED'
  | 'RETEST_PASSED'
  | 'RETEST_FAILED'
  | 'RETENTION_CHECK_PASSED'
  | 'RETENTION_CHECK_FAILED';
export type AttemptResult = 'correct' | 'incorrect' | 'skipped' | 'reviewed';
export type ExplicitConfidence = 'sure' | 'unsure' | 'guess';
export type MasteryState =
  | 'UNSEEN'
  | 'INTRODUCED'
  | 'LEARNING'
  | 'WEAK'
  | 'DEVELOPING'
  | 'PROFICIENT'
  | 'MASTERED'
  | 'DUE_FOR_REVIEW'
  | 'AT_RISK';
export type ConfidenceBand = 'insufficient' | 'emerging' | 'established';
export type MistakeCategory =
  | 'KNOWLEDGE_GAP'
  | 'CONCEPT_CONFUSION'
  | 'CARELESS_ERROR'
  | 'CALCULATION_ERROR'
  | 'MISREAD_QUESTION'
  | 'TIME_PRESSURE'
  | 'GUESS'
  | 'UNKNOWN';
export type MistakeSource = 'deterministic' | 'learner_selected' | 'rule_based' | 'ai_inferred';
export type LearningObjectType =
  | 'TEXTBOOK_CHUNK'
  | 'LESSON'
  | 'STUDYLAB_ARTIFACT'
  | 'QUESTION'
  | 'PYQ'
  | 'FLASHCARD'
  | 'MIGA_EXPLANATION'
  | 'RECOVERY_QUIZ';

export interface MasteryEvidenceInput {
  id: string;
  occurredAt: string;
  source: LearnerEvidenceSource;
  sourceSessionId?: string | null;
  result: AttemptResult;
  difficulty?: string | null;
  responseMs?: number | null;
  explicitConfidence?: ExplicitConfidence | null;
  mappingStatus?: ConceptMappingStatus;
  mappingConfidence?: number;
  eventType?: LearnerEventType;
  retentionKind?: 'immediate' | 'delayed' | null;
  questionFamily?: string | null;
}

export interface MasteryDiagnostic {
  evidenceCount: number;
  independentSessions: number;
  independentDays: number;
  correct: number;
  incorrect: number;
  skipped: number;
  recentAccuracy: number | null;
  weightedAccuracy: number | null;
  repeatErrors: number;
  delayedRetentionPasses: number;
  delayedRetentionFailures: number;
  reasons: string[];
}

export interface MasteryComputation {
  state: MasteryState;
  score: number;
  confidenceScore: number;
  confidenceBand: ConfidenceBand;
  nextReviewAt: string | null;
  diagnostic: MasteryDiagnostic;
  algorithmVersion: 'mastery_v1';
}

export interface LearnerConceptSummary {
  conceptId: string;
  conceptKey: string;
  name: string;
  subject?: string | null;
  topic?: string | null;
  state: MasteryState;
  masteryScore: number;
  confidenceBand: ConfidenceBand;
  nextReviewAt?: string | null;
  reason: string;
  textbookReference?: {
    label: string;
    objectId: string;
    verified: boolean;
  } | null;
}

export interface RecoveryTaskSummary {
  id: string;
  concept: LearnerConceptSummary;
  status: 'queued' | 'in_progress' | 'retest_due' | 'completed' | 'dismissed';
  priority: number;
  reason: string;
  dueAt: string;
  delayedRetestAt?: string | null;
  taskPlan: { step: 'understand' | 'practice' | 'immediate_retest' | 'delayed_retention'; count?: number }[];
}

export interface PostMockOpportunity {
  conceptId: string;
  conceptName: string;
  marksLost: number;
  questionCount: number;
  previousErrorCount: number;
  reason: string;
  recoveryTaskId?: string | null;
}

export interface PostMockDiagnosis {
  attemptId: string;
  opportunities: PostMockOpportunity[];
  marksLostOnRepeatedConcepts: number;
  easyQuestionsMissed: number | null;
  timeLeakage: { subject: string; percentSlower: number; evidenceCount: number }[];
}
