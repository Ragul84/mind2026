/**
 * Server-authoritative Test Series attempt client.
 * The app sends answer choices and timing telemetry only. PostgreSQL computes
 * correctness, marks, analytics, AIR and percentile from the private snapshot.
 */

import { supabase } from './supabaseService';
import type {
  TestAnswerDetail,
  TestAttemptResultPayload,
  TestAttemptSession,
  TestReviewQuestion,
} from './testSeriesTypes';

type AnswerMap = Record<string, TestAnswerDetail>;

function cleanAnswers(answers: AnswerMap): AnswerMap {
  const clean: AnswerMap = {};
  for (const [questionId, detail] of Object.entries(answers)) {
    if (!questionId || !detail || typeof detail !== 'object') continue;
    clean[questionId] = {
      selected: Number.isInteger(detail.selected) ? Number(detail.selected) : null,
      marked: detail.marked === true,
      response_ms:
        Number.isFinite(detail.response_ms) && Number(detail.response_ms) >= 0
          ? Math.min(86_400_000, Math.round(Number(detail.response_ms)))
          : null,
      changed_count:
        Number.isFinite(detail.changed_count) && Number(detail.changed_count) >= 0
          ? Math.min(100, Math.round(Number(detail.changed_count)))
          : 0,
    };
  }
  return clean;
}

function warn(scope: string, error: unknown) {
  const message = error && typeof error === 'object' && 'message' in error
    ? String((error as { message?: unknown }).message || '')
    : String(error || 'unknown error');
  console.warn(`[TestAttemptService.${scope}] ${message}`);
}

export const TestAttemptService = {
  async start(testId: string): Promise<TestAttemptSession | null> {
    try {
      const { data, error } = await supabase.rpc('start_test_series_attempt', {
        p_test_id: testId,
      });
      if (error || !data) {
        warn('start', error);
        return null;
      }
      return data as TestAttemptSession;
    } catch (error) {
      warn('start', error);
      return null;
    }
  },

  async getSession(attemptId: string): Promise<TestAttemptSession | null> {
    try {
      const { data, error } = await supabase.rpc('get_test_series_attempt', {
        p_attempt_id: attemptId,
      });
      if (error || !data) {
        warn('getSession', error);
        return null;
      }
      return data as TestAttemptSession;
    } catch (error) {
      warn('getSession', error);
      return null;
    }
  },

  async saveProgress(input: {
    attemptId: string;
    answers: AnswerMap;
    currentQuestionIndex: number;
    markedQuestionIds: string[];
  }): Promise<boolean> {
    try {
      const { data, error } = await supabase.rpc('save_test_series_progress', {
        p_attempt_id: input.attemptId,
        p_answers: cleanAnswers(input.answers),
        p_current_question_index: Math.max(0, Math.round(input.currentQuestionIndex)),
        p_marked_question_ids: [...new Set(input.markedQuestionIds.filter(Boolean))],
      });
      if (error) {
        warn('saveProgress', error);
        return false;
      }
      return Boolean((data as { saved?: boolean } | null)?.saved);
    } catch (error) {
      warn('saveProgress', error);
      return false;
    }
  },

  async submit(input: {
    attemptId: string;
    answers: AnswerMap;
    auto?: boolean;
  }): Promise<TestAttemptResultPayload | null> {
    try {
      const { data, error } = await supabase.rpc('submit_test_series_attempt', {
        p_attempt_id: input.attemptId,
        p_answers: cleanAnswers(input.answers),
        p_auto: input.auto === true,
      });
      if (error || !data) {
        warn('submit', error);
        return null;
      }
      return data as TestAttemptResultPayload;
    } catch (error) {
      warn('submit', error);
      return null;
    }
  },

  async advanceSection(attemptId: string, expectedSectionIndex: number): Promise<{
    done: boolean;
    active_section_index: number;
    section_deadline_at?: string | null;
    locked_section_ids?: string[];
  } | null> {
    try {
      const { data, error } = await supabase.rpc('advance_test_series_section', {
        p_attempt_id: attemptId,
        p_expected_section_index: expectedSectionIndex,
      });
      if (error || !data) {
        warn('advanceSection', error);
        return null;
      }
      return data as {
        done: boolean;
        active_section_index: number;
        section_deadline_at?: string | null;
        locked_section_ids?: string[];
      };
    } catch (error) {
      warn('advanceSection', error);
      return null;
    }
  },

  async getResult(attemptId: string): Promise<TestAttemptResultPayload | null> {
    try {
      const { data, error } = await supabase.rpc('get_test_series_attempt_result', {
        p_attempt_id: attemptId,
      });
      if (error || !data) {
        warn('getResult', error);
        return null;
      }
      return data as TestAttemptResultPayload;
    } catch (error) {
      warn('getResult', error);
      return null;
    }
  },

  async getReview(attemptId: string): Promise<TestReviewQuestion[]> {
    try {
      const { data, error } = await supabase.rpc('get_test_series_attempt_review', {
        p_attempt_id: attemptId,
      });
      if (error || !Array.isArray(data)) {
        warn('getReview', error);
        return [];
      }
      return data as TestReviewQuestion[];
    } catch (error) {
      warn('getReview', error);
      return [];
    }
  },

  async listAttempts(testId: string) {
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return [];
      const { data, error } = await supabase
        .from('test_attempts')
        .select('id,attempt_number,net_score,max_marks,percentage,accuracy,duration_sec,status,submitted_at,is_rank_counting,version')
        .eq('user_id', auth.user.id)
        .eq('test_id', testId)
        .in('status', ['submitted', 'auto_submitted'])
        .order('attempt_number', { ascending: false });
      if (error) {
        warn('listAttempts', error);
        return [];
      }
      return data || [];
    } catch (error) {
      warn('listAttempts', error);
      return [];
    }
  },
};

export default TestAttemptService;
