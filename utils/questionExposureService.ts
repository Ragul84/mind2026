/**
 * Assessment V2 — question exposure / unseen / incorrect tracking.
 * Soft-fails when migration is not applied yet.
 */
import { supabase } from './supabaseService';

export interface QuestionExposure {
  user_id: string;
  question_id: string;
  exam?: string | null;
  subject?: string | null;
  topic?: string | null;
  redis_key?: string | null;
  first_seen_at?: string;
  last_seen_at?: string;
  attempt_count?: number;
  correct_count?: number;
  incorrect_count?: number;
  last_result?: string | null;
  last_response_ms?: number | null;
  difficulty?: string | null;
  updated_at?: string;
}

export type ExposureResult = 'correct' | 'incorrect' | 'skipped' | 'seen';

export interface ExposureRecordPayload {
  exam?: string;
  subject?: string;
  topic?: string;
  redis_key?: string;
  result?: ExposureResult;
  response_ms?: number;
  difficulty?: string;
}

let tablesAvailableCache: boolean | null = null;

export class QuestionExposureService {
  static async checkTablesAvailable(): Promise<boolean> {
    if (tablesAvailableCache !== null) return tablesAvailableCache;
    try {
      const { error } = await supabase.from('question_exposures').select('question_id').limit(1);
      if (error) {
        console.warn('[QuestionExposureService] tables unavailable:', error.message);
        tablesAvailableCache = false;
        return false;
      }
      tablesAvailableCache = true;
      return true;
    } catch (e: any) {
      console.warn('[QuestionExposureService] tables check failed:', e?.message || e);
      tablesAvailableCache = false;
      return false;
    }
  }

  static async getSeenIds(userId: string, limit = 5000): Promise<string[]> {
    if (!(await this.checkTablesAvailable())) return [];
    const { data, error } = await supabase
      .from('question_exposures')
      .select('question_id')
      .eq('user_id', userId)
      .limit(limit);
    if (error) {
      console.warn('[QuestionExposureService.getSeenIds]', error.message);
      return [];
    }
    return (data || []).map((r: { question_id: string }) => r.question_id);
  }

  static async getIncorrectIds(userId: string, limit = 2000): Promise<string[]> {
    if (!(await this.checkTablesAvailable())) return [];
    const { data, error } = await supabase
      .from('question_exposures')
      .select('question_id')
      .eq('user_id', userId)
      .or('last_result.eq.incorrect,incorrect_count.gt.0')
      .limit(limit);
    if (error) {
      console.warn('[QuestionExposureService.getIncorrectIds]', error.message);
      return [];
    }
    return (data || []).map((r: { question_id: string }) => r.question_id);
  }

  static async record(
    userId: string,
    questionId: string,
    payload: ExposureRecordPayload = {},
  ): Promise<{ success: boolean; error?: unknown }> {
    if (!(await this.checkTablesAvailable()) || !questionId) {
      return { success: false, error: 'unavailable' };
    }
    const now = new Date().toISOString();
    const isCorrect = payload.result === 'correct';
    const isIncorrect = payload.result === 'incorrect';

    const { data: existing } = await supabase
      .from('question_exposures')
      .select('attempt_count, correct_count, incorrect_count, first_seen_at')
      .eq('user_id', userId)
      .eq('question_id', questionId)
      .maybeSingle();

    const attempt_count =
      (existing?.attempt_count || 0) + (payload.result && payload.result !== 'seen' ? 1 : 0);
    const correct_count = (existing?.correct_count || 0) + (isCorrect ? 1 : 0);
    const incorrect_count = (existing?.incorrect_count || 0) + (isIncorrect ? 1 : 0);

    const row = {
      user_id: userId,
      question_id: questionId,
      exam: payload.exam ?? null,
      subject: payload.subject ?? null,
      topic: payload.topic ?? null,
      redis_key: payload.redis_key ?? null,
      first_seen_at: existing?.first_seen_at || now,
      last_seen_at: now,
      attempt_count,
      correct_count,
      incorrect_count,
      last_result: payload.result ?? null,
      last_response_ms: payload.response_ms ?? null,
      difficulty: payload.difficulty ?? null,
      updated_at: now,
    };

    const { error } = await supabase
      .from('question_exposures')
      .upsert(row, { onConflict: 'user_id,question_id' });

    if (error) {
      console.warn('[QuestionExposureService.record]', error.message);
      return { success: false, error };
    }
    return { success: true };
  }

  /** Batch upsert from finishQuiz — soft-fail per row. */
  static async recordBatch(
    userId: string,
    entries: Array<{ questionId: string; payload?: ExposureRecordPayload }>,
  ): Promise<{ success: number; failed: number }> {
    let success = 0;
    let failed = 0;
    for (const entry of entries) {
      const r = await this.record(userId, entry.questionId, entry.payload || {});
      if (r.success) success += 1;
      else failed += 1;
    }
    return { success, failed };
  }
}

export default QuestionExposureService;
