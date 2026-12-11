import { supabase } from './supabaseService';
import type {
  ExplicitConfidence,
  LearnerConceptSummary,
  PostMockDiagnosis,
  RecoveryTaskSummary,
} from './learnerIntelligenceTypes';

const warn = (scope: string, error: unknown) => {
  const message = error && typeof error === 'object' && 'message' in error
    ? String((error as { message?: unknown }).message || '')
    : String(error || 'unknown error');
  console.warn(`[LearnerIntelligence.${scope}] ${message}`);
};

export interface RecordQuestionEventInput {
  eventId: string;
  questionId: string;
  source: 'quiz_hub' | 'quick_sprint' | 'pyq' | 'revision';
  sessionId: string;
  result: 'correct' | 'incorrect' | 'skipped';
  exam?: string;
  subject?: string;
  topic?: string;
  difficulty?: string;
  responseMs?: number;
  explicitConfidence?: ExplicitConfidence;
  semanticContext?: {
    question: string;
    options?: string[];
    explanation?: string;
    exam?: string;
    subject?: string;
    topic?: string;
    chapter?: string;
    contentType?: 'question' | 'pyq' | 'retrieval_check';
    contentTrust?: 'verified' | 'validated' | 'official_pyq' | 'generated' | 'user_material' | 'unknown';
  };
  metadata?: Record<string, unknown>;
  eventContext?: EventContext;
}

export type SemanticLearningSource = 'miga' | 'live2d' | 'lesson' | 'daily_dose' | 'study_lab' | 'quick_sprint' | 'revision';
export type SemanticContentTrust = 'verified' | 'validated' | 'official_pyq' | 'generated' | 'user_material' | 'unknown';

// Stage-B curriculum-projection context ONLY — the semantic interpreter's
// Stage A (knowledge identity) never reads this. Stable typed IDs, never a
// free-text "exam": "UPSC" hint, so the projection layer knows exactly what
// kind of signal it's weighing (see private_project_canonical_concept's
// precedence: provenance > source > route > learner > inferred).
export interface EventContext {
  /** Tier 1 — an authoritative fact about the content itself: a verified PYQ's
   * real exam/year, a test-series question's real exam identity, an official
   * catalog item's own exam/curriculum. Only counts if trusted:true. */
  provenance?: { kind?: 'VERIFIED_PYQ' | 'TEST_SERIES' | 'OFFICIAL_CATALOG'; examId?: string; year?: number; trusted?: boolean };
  /** Tier 2 — the content's own source identity (e.g. an uploaded NCERT PDF). */
  source?: { kind?: 'NCERT' | 'SAMACHEER' | 'GENERATED' | 'USER_UPLOAD'; examId?: string; sourceId?: string };
  /** Tier 3 — the active route/session this interaction happened in (Quiz Hub
   * route, Quick Sprint config, Daily Dose mission, active lesson, Study Lab session). */
  route?: { examId?: string; subjectId?: string; topicId?: string };
  /** Tier 4 — the learner's own declared default (weakest tier; only wins if
   * nothing more specific is known). */
  learner?: { targetExamId?: string; curriculumId?: string };
}

export interface SemanticLearningContext {
  question?: string;
  text?: string;
  options?: string[];
  explanation?: string;
  exam?: string;
  subject?: string;
  topic?: string;
  chapter?: string;
  contentType?: 'question' | 'pyq' | 'retrieval_check' | 'lesson' | 'conversation' | 'study_material';
}

const boundedSemanticInput = (context: SemanticLearningContext) => ({
  question: String(context.question || context.text || '').slice(0, 2400),
  options: (context.options || []).slice(0, 8).map((option) => String(option).slice(0, 500)),
  explanation: context.explanation ? String(context.explanation).slice(0, 1600) : undefined,
  exam: context.exam ? String(context.exam).slice(0, 80) : undefined,
  subject: context.subject ? String(context.subject).slice(0, 120) : undefined,
  topic: context.topic ? String(context.topic).slice(0, 160) : undefined,
  chapter: context.chapter ? String(context.chapter).slice(0, 160) : undefined,
  content_type: context.contentType || 'conversation',
});

export interface RecoverySessionPayload {
  session_id: string;
  task_id: string;
  concept_id: string;
  concept_name?: string;
  reason?: string;
  verified_source?: { label: string; object_id: string } | null;
  phase: 'immediate_retest' | 'delayed_retention';
  questions: {
    id: string;
    question: string;
    options: string[];
    subject?: string;
    topic?: string;
    difficulty?: string;
  }[];
}

export interface RecoveryResultPayload {
  session_id: string;
  status: 'passed' | 'failed';
  correct_count: number;
  total_count: number;
  passed: boolean;
  next_step: 'delayed_retention' | 'complete' | 'review_again';
  review: {
    question_id: string;
    selected_index: number | null;
    correct_index: number;
    is_correct: boolean;
    explanation?: string;
    why_correct?: string;
    source_refs?: { label?: string; url?: string; tier?: string }[];
  }[];
}

export interface AdaptivePracticeSessionPayload {
  session_id: string;
  plan_id: string;
  concept_id: string;
  concept_name?: string;
  phase: 'diagnostic' | 'immediate_retest' | 'delayed_retention';
  evidence_tier: number;
  mapping_confidence: number;
  questions: RecoverySessionPayload['questions'];
  selection?: { sourceCount: number; unseenSelected: number; modelUsed: boolean; resumed?: boolean };
}

export const LearnerIntelligenceService = {
  async recordQuestionEvent(input: RecordQuestionEventInput) {
    try {
      const semanticInput = input.semanticContext
        ? boundedSemanticInput({
            ...input.semanticContext,
            exam: input.semanticContext.exam || input.exam,
            subject: input.semanticContext.subject || input.subject,
            topic: input.semanticContext.topic || input.topic,
          })
        : undefined;
      const { data, error } = await supabase.rpc('record_learner_question_event', {
        p_external_event_id: input.eventId,
        p_question_id: input.questionId,
        p_source: input.source,
        p_source_session_id: input.sessionId,
        p_result: input.result,
        p_exam: input.exam || null,
        p_subject: input.subject || null,
        p_topic: input.topic || null,
        p_difficulty: input.difficulty || null,
        p_response_ms: input.responseMs ?? null,
        p_explicit_confidence: input.explicitConfidence || null,
        p_metadata: {
          ...(input.metadata || {}),
          ...(semanticInput ? {
            semantic_input: semanticInput,
            content_trust: input.semanticContext?.contentTrust || 'unknown',
          } : {}),
        },
        p_event_context: input.eventContext || {},
      });
      if (error) {
        warn('recordQuestionEvent', error);
        const message = String((error as { message?: string; code?: string }).message || '').toLowerCase();
        const unavailable = (error as { code?: string }).code === 'PGRST202' || message.includes('record_learner_question_event');
        return { accepted: false, duplicate: false, mappedConcepts: 0, unavailable };
      }
      const result = data as { accepted?: boolean; duplicate?: boolean; mapped_concepts?: number; event_id?: string } | null;
      if (result?.accepted === true && result?.duplicate !== true && semanticInput?.question) {
        // Interpretation is deliberately asynchronous: answering a quiz must not
        // wait for a model. The immutable event already exists, so retries are safe
        // and identical content is reused from the server-side fingerprint cache.
        void supabase.functions.invoke('learner-event-interpreter', {
          body: { externalEventId: input.eventId },
        }).then(({ error: interpretationError }) => {
          if (interpretationError) warn('interpretQuestionEvent', interpretationError);
        }).catch((interpretationError) => warn('interpretQuestionEvent', interpretationError));
      }
      return { accepted: result?.accepted === true, duplicate: result?.duplicate === true, mappedConcepts: Number(result?.mapped_concepts || 0), unavailable: false };
    } catch (error) {
      warn('recordQuestionEvent', error);
      return { accepted: false, duplicate: false, mappedConcepts: 0, unavailable: false };
    }
  },

  async getMasterySummary(options: { limit?: number; dueOnly?: boolean } = {}): Promise<LearnerConceptSummary[]> {
    try {
      const { data, error } = await supabase.rpc('get_learner_mastery_summary', { p_limit: options.limit || 30, p_due_only: options.dueOnly === true });
      if (error || !Array.isArray(data)) { if (error) warn('getMasterySummary', error); return []; }
      return data.map((row: any) => ({ conceptId: row.concept_id, conceptKey: row.concept_key, name: row.name, state: row.state, masteryScore: Number(row.mastery_score || 0), confidenceBand: row.confidence_band, nextReviewAt: row.next_review_at, reason: row.reason || 'Based on your recorded attempts.', textbookReference: row.textbook_reference || null }));
    } catch (error) { warn('getMasterySummary', error); return []; }
  },

  async refreshRecoveryQueue(limit = 10) {
    try {
      const { data, error } = await supabase.rpc('ensure_learner_recovery_queue', { p_limit: limit });
      if (error) warn('refreshRecoveryQueue', error);
      return error ? 0 : Number(data || 0);
    } catch (error) { warn('refreshRecoveryQueue', error); return 0; }
  },

  async getRecoveryQueue(limit = 10): Promise<RecoveryTaskSummary[]> {
    try {
      const { data, error } = await supabase.rpc('get_recovery_queue', { p_limit: limit });
      if (error || !Array.isArray(data)) { if (error) warn('getRecoveryQueue', error); return []; }
      return data.map((row: any) => {
        const concept = row.concept || {};
        return {
          id: row.id,
          status: row.status,
          priority: Number(row.priority || 0),
          reason: row.reason || '',
          dueAt: row.due_at || row.dueAt,
          delayedRetestAt: row.delayed_retest_at || row.delayedRetestAt || null,
          taskPlan: row.task_plan || row.taskPlan || [],
          concept: {
            conceptId: concept.concept_id || concept.conceptId,
            conceptKey: concept.concept_key || concept.conceptKey,
            name: concept.name,
            state: concept.state,
            masteryScore: Number(concept.mastery_score ?? concept.masteryScore ?? 0),
            confidenceBand: concept.confidence_band || concept.confidenceBand,
            reason: concept.reason || 'Based on your recorded attempts.',
            textbookReference: concept.textbook_reference || concept.textbookReference || null,
          },
        } as RecoveryTaskSummary;
      });
    } catch (error) { warn('getRecoveryQueue', error); return []; }
  },

  /** Due delayed retention checks (status=retest_due; due_at / delayed_retest_at <= now). */
  async getDueRetentionChecks(limit = 20): Promise<RecoveryTaskSummary[]> {
    const now = Date.now();
    const queue = await this.getRecoveryQueue(Math.max(limit, 20));
    return queue.filter((task) => {
      if (task.status !== 'retest_due') return false;
      const due = Date.parse(task.delayedRetestAt || task.dueAt || '');
      return !Number.isFinite(due) || due <= now;
    }).slice(0, limit);
  },

  async startRecovery(taskId: string): Promise<RecoverySessionPayload | null> {
    try {
      const { data, error } = await supabase.rpc('start_recovery_session', { p_task_id: taskId });
      if (error || !data) { warn('startRecovery', error); return null; }
      return data as RecoverySessionPayload;
    } catch (error) { warn('startRecovery', error); return null; }
  },

  async submitRecovery(sessionId: string, answers: Record<string, number | null>): Promise<RecoveryResultPayload | null> {
    try {
      const cleaned: Record<string, number | null> = {};
      Object.entries(answers).forEach(([id, answer]) => { if (id) cleaned[id] = Number.isInteger(answer) ? Number(answer) : null; });
      const { data, error } = await supabase.rpc('submit_recovery_session', { p_session_id: sessionId, p_answers: cleaned });
      if (error || !data) { warn('submitRecovery', error); return null; }
      return data as RecoveryResultPayload;
    } catch (error) { warn('submitRecovery', error); return null; }
  },

  async startAdaptivePractice(conceptId: string, phase?: 'diagnostic' | 'immediate_retest' | 'delayed_retention'): Promise<AdaptivePracticeSessionPayload | null> {
    try {
      const { data, error } = await supabase.functions.invoke('adaptive-recovery-builder', {
        body: { conceptId, ...(phase ? { phase } : {}) },
      });
      if (error || !data?.session_id) { warn('startAdaptivePractice', error || data?.error || 'No adaptive session'); return null; }
      return data as AdaptivePracticeSessionPayload;
    } catch (error) { warn('startAdaptivePractice', error); return null; }
  },

  async submitAdaptivePractice(sessionId: string, answers: Record<string, number | null>): Promise<RecoveryResultPayload | null> {
    try {
      const cleaned: Record<string, number | null> = {};
      Object.entries(answers).forEach(([id, answer]) => { if (id) cleaned[id] = Number.isInteger(answer) ? Number(answer) : null; });
      const { data, error } = await supabase.rpc('submit_adaptive_practice_session', {
        p_session_id: sessionId,
        p_answers: cleaned,
      });
      if (error || !data) { warn('submitAdaptivePractice', error); return null; }
      return data as RecoveryResultPayload;
    } catch (error) { warn('submitAdaptivePractice', error); return null; }
  },

  async getPostMockDiagnosis(attemptId: string): Promise<PostMockDiagnosis | null> {
    try {
      await this.refreshRecoveryQueue(10);
      const { data, error } = await supabase.rpc('get_post_mock_diagnosis', { p_attempt_id: attemptId });
      if (error || !data) { warn('getPostMockDiagnosis', error); return null; }
      const row = data as any;
      return { attemptId: row.attempt_id, opportunities: (row.opportunities || []).map((item: any) => ({ conceptId: item.concept_id, conceptName: item.concept_name, marksLost: Number(item.marks_lost || 0), questionCount: Number(item.question_count || 0), previousErrorCount: Number(item.previous_error_count || 0), reason: item.reason, recoveryTaskId: item.recovery_task_id })), marksLostOnRepeatedConcepts: Number(row.marks_lost_on_repeated_concepts || 0), easyQuestionsMissed: row.easy_questions_missed == null ? null : Number(row.easy_questions_missed), timeLeakage: (row.time_leakage || []).map((item: any) => ({ subject: item.subject, percentSlower: Number(item.percent_slower), evidenceCount: Number(item.evidence_count) })) };
    } catch (error) { warn('getPostMockDiagnosis', error); return null; }
  },

  async confirmMistakeCategory(signalId: string, category: string) {
    try {
      const { data, error } = await supabase.rpc('confirm_mistake_category', { p_signal_id: signalId, p_category: category });
      if (error) warn('confirmMistakeCategory', error);
      return !error && data === true;
    } catch (error) { warn('confirmMistakeCategory', error); return false; }
  },

  async recordAction(input: {
    eventId: string;
    actionType: 'recommended' | 'accepted' | 'completed' | 'dismissed';
    recommendationKind: string;
    objectType?: string;
    objectId?: string;
    metadata?: Record<string, unknown>;
  }) {
    try {
      const { data, error } = await supabase.rpc('record_learner_action', {
        p_external_event_id: input.eventId,
        p_action_type: input.actionType,
        p_recommendation_kind: input.recommendationKind,
        p_object_type: input.objectType || null,
        p_object_id: input.objectId || null,
        p_metadata: input.metadata || {},
      });
      if (error) { warn('recordAction', error); return { accepted: false, duplicate: false }; }
      const result = data as { accepted?: boolean; duplicate?: boolean } | null;
      return { accepted: result?.accepted === true, duplicate: result?.duplicate === true };
    } catch (error) { warn('recordAction', error); return { accepted: false, duplicate: false }; }
  },

  async recordActivity(input: {
    eventId: string;
    eventType: 'LESSON_COMPLETED' | 'CONCEPT_REVIEWED';
    objectType: string;
    objectId: string;
    semanticContext?: SemanticLearningContext;
    contentTrust?: SemanticContentTrust;
    metadata?: Record<string, unknown>;
  }) {
    try {
      const { data, error } = await supabase.rpc('record_learner_activity_event', {
        p_external_event_id: input.eventId,
        p_event_type: input.eventType,
        p_object_type: input.objectType,
        p_object_id: input.objectId,
        p_metadata: {
          ...(input.metadata || {}),
          ...(input.semanticContext ? {
            semantic_input: boundedSemanticInput(input.semanticContext),
            content_trust: input.contentTrust || 'unknown',
          } : {}),
        },
      });
      if (error) { warn('recordActivity', error); return { accepted: false, duplicate: false }; }
      const result = data as { accepted?: boolean; duplicate?: boolean } | null;
      return { accepted: result?.accepted === true, duplicate: result?.duplicate === true };
    } catch (error) { warn('recordActivity', error); return { accepted: false, duplicate: false }; }
  },

  async recordSemanticInteraction(input: {
    eventId: string;
    eventType: 'QUESTION_ATTEMPTED' | 'CONCEPT_REVIEWED' | 'LESSON_COMPLETED' | 'RETENTION_CHECK_PASSED' | 'RETENTION_CHECK_FAILED';
    source: SemanticLearningSource;
    sessionId: string;
    result: 'correct' | 'incorrect' | 'skipped' | 'reviewed';
    semanticContext: SemanticLearningContext;
    contentTrust?: SemanticContentTrust;
    responseMs?: number;
    explicitConfidence?: ExplicitConfidence;
    metadata?: Record<string, unknown>;
    eventContext?: EventContext;
  }) {
    try {
      const { data, error } = await supabase.rpc('record_semantic_learning_event', {
        p_external_event_id: input.eventId,
        p_event_type: input.eventType,
        p_source: input.source,
        p_source_session_id: input.sessionId,
        p_result: input.result,
        p_semantic_input: boundedSemanticInput(input.semanticContext),
        p_content_trust: input.contentTrust || 'unknown',
        p_response_ms: input.responseMs ?? null,
        p_explicit_confidence: input.explicitConfidence || null,
        p_metadata: input.metadata || {},
        p_event_context: input.eventContext || {},
      });
      if (error) { warn('recordSemanticInteraction', error); return { accepted: false, duplicate: false, unavailable: true }; }
      const result = data as { accepted?: boolean; duplicate?: boolean; event_id?: string } | null;
      if (result?.accepted && !result.duplicate) {
        void supabase.functions.invoke('learner-event-interpreter', {
          body: { externalEventId: input.eventId },
        }).then(({ error: interpretationError }) => {
          if (interpretationError) warn('interpretSemanticInteraction', interpretationError);
        }).catch((interpretationError) => warn('interpretSemanticInteraction', interpretationError));
      }
      return { accepted: result?.accepted === true, duplicate: result?.duplicate === true, unavailable: false };
    } catch (error) {
      warn('recordSemanticInteraction', error);
      return { accepted: false, duplicate: false, unavailable: false };
    }
  },

  async registerLearningObject(input: {
    conceptId: string;
    objectType: 'LESSON' | 'STUDYLAB_ARTIFACT' | 'FLASHCARD' | 'MIGA_EXPLANATION';
    objectId: string;
    label: string;
    metadata?: Record<string, unknown>;
  }) {
    try {
      const { data, error } = await supabase.rpc('register_learning_object_reference', {
        p_concept_id: input.conceptId,
        p_object_type: input.objectType,
        p_object_id: input.objectId,
        p_label: input.label,
        p_metadata: input.metadata || {},
      });
      if (error) { warn('registerLearningObject', error); return null; }
      return typeof data === 'string' ? data : null;
    } catch (error) { warn('registerLearningObject', error); return null; }
  },

  /**
   * Canonical client entry for concept-scoped Miga learner context (RPC get_miga_learner_context).
   * Surface ranking / Home-NBA-equivalent claims live in ProgressiveLearnerContextService.get().
   * miga_stream injects private_resolve_progressive_context server-side — do not invent mastery in prompts.
   */
  async getMigaLearnerContext(conceptId?: string) {
    try {
      const { data, error } = await supabase.rpc('get_miga_learner_context', { p_concept_id: conceptId || null });
      if (error) { warn('getMigaLearnerContext', error); return null; }
      return data || null;
    } catch (error) { warn('getMigaLearnerContext', error); return null; }
  },

  /** @deprecated Prefer getMigaLearnerContext - same RPC. */
  async getMigaContext(conceptId?: string) {
    return LearnerIntelligenceService.getMigaLearnerContext(conceptId);
  },

  /**
   * @deprecated Prefer ProgressiveLearnerContextService.get() — single ranking brain
   * for Home / Quiz Hub / Daily Dose. get_daily_intelligence_queue remains for RPC
   * compatibility only; do not wire new product surfaces here.
   */
  async getNextActions(options: { limit?: number; timeBudgetMinutes?: number } = {}) {
    try {
      const { data, error } = await supabase.rpc('get_daily_intelligence_queue', { p_limit: options.limit || 5, p_time_budget_min: options.timeBudgetMinutes || 20 });
      if (error || !Array.isArray(data)) { if (error) warn('getNextActions', error); return []; }
      return data;
    } catch (error) { warn('getNextActions', error); return []; }
  },
};

export default LearnerIntelligenceService;
