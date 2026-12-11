/**
 * Assessment V2 — question bookmarks (Supabase question_bookmarks).
 * Soft-fails when migration is not applied yet.
 */
import { supabase } from './supabaseService';

export interface QuestionBookmark {
  user_id: string;
  question_id: string;
  exam?: string | null;
  subject?: string | null;
  topic?: string | null;
  redis_key?: string | null;
  created_at?: string;
}

let tablesAvailableCache: boolean | null = null;

export class QuizBookmarksService {
  static async checkTablesAvailable(): Promise<boolean> {
    if (tablesAvailableCache !== null) return tablesAvailableCache;
    try {
      const { error } = await supabase.from('question_bookmarks').select('question_id').limit(1);
      if (error) {
        console.warn('[QuizBookmarksService] tables unavailable:', error.message);
        tablesAvailableCache = false;
        return false;
      }
      tablesAvailableCache = true;
      return true;
    } catch (e: any) {
      console.warn('[QuizBookmarksService] tables check failed:', e?.message || e);
      tablesAvailableCache = false;
      return false;
    }
  }

  static async list(userId: string): Promise<QuestionBookmark[]> {
    if (!(await this.checkTablesAvailable())) return [];
    const { data, error } = await supabase
      .from('question_bookmarks')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) {
      console.warn('[QuizBookmarksService.list]', error.message);
      return [];
    }
    return (data || []) as QuestionBookmark[];
  }

  static async listIds(userId: string): Promise<string[]> {
    const rows = await this.list(userId);
    return rows.map((r) => r.question_id).filter(Boolean);
  }

  static async isBookmarked(userId: string, questionId: string): Promise<boolean> {
    if (!(await this.checkTablesAvailable()) || !questionId) return false;
    const { data, error } = await supabase
      .from('question_bookmarks')
      .select('question_id')
      .eq('user_id', userId)
      .eq('question_id', questionId)
      .maybeSingle();
    if (error) {
      console.warn('[QuizBookmarksService.isBookmarked]', error.message);
      return false;
    }
    return !!data;
  }

  static async add(
    userId: string,
    questionId: string,
    meta?: Partial<Pick<QuestionBookmark, 'exam' | 'subject' | 'topic' | 'redis_key'>>,
  ): Promise<{ success: boolean; error?: unknown }> {
    if (!(await this.checkTablesAvailable())) return { success: false, error: 'unavailable' };
    const { error } = await supabase.from('question_bookmarks').upsert(
      {
        user_id: userId,
        question_id: questionId,
        exam: meta?.exam ?? null,
        subject: meta?.subject ?? null,
        topic: meta?.topic ?? null,
        redis_key: meta?.redis_key ?? null,
      },
      { onConflict: 'user_id,question_id' },
    );
    if (error) {
      console.warn('[QuizBookmarksService.add]', error.message);
      return { success: false, error };
    }
    return { success: true };
  }

  static async remove(userId: string, questionId: string): Promise<{ success: boolean }> {
    if (!(await this.checkTablesAvailable())) return { success: false };
    const { error } = await supabase
      .from('question_bookmarks')
      .delete()
      .eq('user_id', userId)
      .eq('question_id', questionId);
    if (error) {
      console.warn('[QuizBookmarksService.remove]', error.message);
      return { success: false };
    }
    return { success: true };
  }

  static async toggle(
    userId: string,
    questionId: string,
    meta?: Partial<Pick<QuestionBookmark, 'exam' | 'subject' | 'topic' | 'redis_key'>>,
  ): Promise<{ success: boolean; bookmarked: boolean }> {
    const currently = await this.isBookmarked(userId, questionId);
    if (currently) {
      const r = await this.remove(userId, questionId);
      return { success: r.success, bookmarked: false };
    }
    const r = await this.add(userId, questionId, meta);
    return { success: r.success, bookmarked: r.success };
  }
}

export default QuizBookmarksService;
