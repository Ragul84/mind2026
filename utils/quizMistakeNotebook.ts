import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseService';
import { LearnerIntelligenceService } from './learnerIntelligenceService';
import type { RecoveryTaskSummary } from './learnerIntelligenceTypes';

export type QuizMistakeEntry = {
  id?: string;
  question: string;
  options: string[];
  explanation?: string;
  selected_index: number;
  correct_index: number;
  difficulty?: string;
  timed_out?: boolean;
  sourceTitle?: string;
  sourceType?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  attempts: number;
};

export type QuizMistakeSession = {
  id: string;
  createdAt: string;
  title: string;
  mistakes: QuizMistakeEntry[];
};

const MAX_MISTAKES = 250;
const sessionKey = (sessionId: string) => `quiz_mistakes:${sessionId}`;
const notebookKey = (userId?: string | null) => `quiz_mistake_notebook:${userId || 'guest'}`;

const stableKey = (entry: Pick<QuizMistakeEntry, 'id' | 'question'>) =>
  String(entry.id || entry.question || '').trim().toLowerCase();

/**
 * TNPSC Group 1 2025 and Group 4 2025 were replaced on 2026-12-03 with rows matching the official final keys.
 * Notebook entries saved before then carry the old garbled text and wrong correct_index, so they are dropped
 * (the learner meets the corrected question again in the paper). Old->new Group 1 ids are kept in
 * scripts/exam-intelligence/reconcile/g1-2025-id-map.json; no server learner rows used them.
 */
const REPLACED_PYQ_SOURCES = /^tnpsc-group(1|4)-prelims-2025-/;
const REPLACED_AT = Date.parse('2026-12-03T09:00:00Z');
const isStaleReplacedPyq = (e: { id?: string; lastSeenAt?: string }) =>
  REPLACED_PYQ_SOURCES.test(String(e?.id || '')) && Date.parse(e?.lastSeenAt || '') < REPLACED_AT;

export const QuizMistakeNotebook = {
  async saveSession(params: {
    userId?: string | null;
    sessionId: string;
    title: string;
    sourceType?: string;
    mistakes: Omit<QuizMistakeEntry, 'firstSeenAt' | 'lastSeenAt' | 'attempts' | 'sourceTitle' | 'sourceType'>[];
  }) {
    const now = new Date().toISOString();
    const normalized: QuizMistakeEntry[] = params.mistakes.map((item) => ({
      ...item,
      sourceTitle: params.title,
      sourceType: params.sourceType,
      firstSeenAt: now,
      lastSeenAt: now,
      attempts: 1,
    }));

    const session: QuizMistakeSession = {
      id: params.sessionId,
      createdAt: now,
      title: params.title,
      mistakes: normalized,
    };

    await AsyncStorage.setItem(sessionKey(params.sessionId), JSON.stringify(session));

    const existing = await this.getNotebook(params.userId);
    const byId = new Map<string, QuizMistakeEntry>();
    existing.forEach((item) => byId.set(stableKey(item), item));
    normalized.forEach((item) => {
      const key = stableKey(item);
      const previous = byId.get(key);
      byId.set(key, previous
        ? {
            ...previous,
            ...item,
            firstSeenAt: previous.firstSeenAt,
            lastSeenAt: now,
            attempts: (previous.attempts || 1) + 1,
          }
        : item
      );
    });

    const next = [...byId.values()]
      .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt))
      .slice(0, MAX_MISTAKES);
    await AsyncStorage.setItem(notebookKey(params.userId), JSON.stringify(next));

    // Local notebook is UX-only. Product truth for weak areas is
    // learner_concept_states + recovery_tasks (via recordQuestionEvent on
    // assessment producers). Never invent concepts from session titles.
    // legacy weak_topics remains for Sprint soft-fail / manual topics only.
    return session;
  },

  async getSession(sessionId: string): Promise<QuizMistakeSession | null> {
    const raw = await AsyncStorage.getItem(sessionKey(sessionId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as QuizMistakeSession;
    } catch {
      return null;
    }
  },

  async getNotebook(userId?: string | null): Promise<QuizMistakeEntry[]> {
    const raw = await AsyncStorage.getItem(notebookKey(userId));
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((e) => !isStaleReplacedPyq(e)) : [];
    } catch {
      return [];
    }
  },

  async clearNotebook(userId?: string | null) {
    await AsyncStorage.removeItem(notebookKey(userId));
  },
};

export type MistakeMasteryLink = {
  questionId: string;
  conceptId: string | null;
  conceptName: string | null;
  recoveryTaskId: string | null;
  route: string | null;
  /** True when no verified mapping / recovery / mastery concept is available. */
  deviceOnly: boolean;
};

/**
 * Resolve notebook question IDs to recovery/mastery deep-links when verified
 * question_concept_mappings exist. Soft-fails to device-only badges.
 */
export async function resolveMistakeMasteryLinks(
  questionIds: Array<string | undefined | null>,
): Promise<Map<string, MistakeMasteryLink>> {
  const ids = [...new Set(questionIds.map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 80);
  const out = new Map<string, MistakeMasteryLink>();
  ids.forEach((questionId) => {
    out.set(questionId, {
      questionId,
      conceptId: null,
      conceptName: null,
      recoveryTaskId: null,
      route: null,
      deviceOnly: true,
    });
  });
  if (!ids.length) return out;

  try {
    const [queue, mastery, mappingResult] = await Promise.all([
      LearnerIntelligenceService.getRecoveryQueue(30).catch(() => [] as RecoveryTaskSummary[]),
      LearnerIntelligenceService.getMasterySummary({ limit: 50 }).catch(() => []),
      supabase
        .from('question_concept_mappings')
        .select('question_id, concept_id, mapping_status, confidence')
        .in('question_id', ids)
        .eq('mapping_status', 'verified')
        .order('confidence', { ascending: false }),
    ]);

    const taskByConcept = new Map<string, RecoveryTaskSummary>();
    (queue || []).forEach((task) => {
      const cid = task.concept?.conceptId;
      if (cid && !taskByConcept.has(cid)) taskByConcept.set(cid, task);
    });
    const nameByConcept = new Map<string, string>();
    (mastery || []).forEach((c: any) => {
      if (c?.conceptId && c?.name) nameByConcept.set(String(c.conceptId), String(c.name));
    });
    (queue || []).forEach((task) => {
      const cid = task.concept?.conceptId;
      if (cid && task.concept?.name) nameByConcept.set(cid, task.concept.name);
    });

    const rows = Array.isArray(mappingResult?.data) ? mappingResult.data : [];
    for (const row of rows as any[]) {
      const qid = String(row.question_id || '').trim();
      if (!qid || !out.has(qid)) continue;
      const existing = out.get(qid)!;
      if (existing.conceptId) continue;

      const conceptId = String(row.concept_id || '').trim() || null;
      const conceptName = conceptId ? (nameByConcept.get(conceptId) || null) : null;
      const task = conceptId ? taskByConcept.get(conceptId) : undefined;
      const recoveryTaskId = task?.id || null;
      const route = recoveryTaskId
        ? `/recovery/${recoveryTaskId}`
        : conceptId
          ? `/adaptive-recovery/${conceptId}`
          : null;

      out.set(qid, {
        questionId: qid,
        conceptId,
        conceptName,
        recoveryTaskId,
        route: route || (conceptId ? '/mastery' : null),
        deviceOnly: !conceptId,
      });
    }
  } catch {
    /* soft-fail - leave device-only badges */
  }

  return out;
}

