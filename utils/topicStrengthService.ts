/** Evidence-based weak and strong topic signals. No mastery/readiness claim. */

import { supabase } from './supabaseService';
import { strongTopicCheck, weakTopicScore } from './testAnalyticsService';

export interface TopicStrengthRow {
  topic: string;
  exam?: string | null;
  n: number;
  recentAccuracy: number;
  repeatErrorRate: number;
  weakScore: number | null;
  weakLabel: string;
  strong: boolean;
  reason: string;
}

const DIFFICULTY: Record<string, number> = { easy: 0.25, medium: 0.5, hard: 0.85 };

export const TopicStrengthService = {
  async computeForUser(exam?: string, limit = 30): Promise<TopicStrengthRow[]> {
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return [];
      let exposureQuery = supabase
        .from('question_exposures')
        .select('question_id,topic,exam,attempt_count,correct_count,incorrect_count,last_result,last_seen_at,difficulty')
        .eq('user_id', auth.user.id)
        .order('last_seen_at', { ascending: false })
        .limit(2000);
      if (exam) exposureQuery = exposureQuery.ilike('exam', exam);
      let responseQuery = supabase
        .from('test_attempt_question_responses')
        .select('question_id,topic,is_correct,is_skipped,created_at,test_attempts!inner(user_id,series_id,test_series!inner(exam))')
        .eq('test_attempts.user_id', auth.user.id)
        .order('created_at', { ascending: false })
        .limit(2000);
      if (exam) responseQuery = responseQuery.ilike('test_attempts.test_series.exam', exam);
      const [{ data, error }, { data: responseRows }] = await Promise.all([exposureQuery, responseQuery]);
      if (error || !data?.length) return [];

      type Aggregate = {
        topic: string;
        exam?: string | null;
        attempts: number;
        correct: number;
        wrong: number;
        repeatWrong: number;
        weightedDifficulty: number;
        lastAt: number;
        recent: { correct: boolean }[];
      };
      const topics = new Map<string, Aggregate>();
      for (const row of data as Record<string, unknown>[]) {
        const topic = String(row.topic || 'Unclassified');
        const attempts = Math.max(0, Number(row.attempt_count || 0));
        const correct = Math.max(0, Number(row.correct_count || 0));
        const wrong = Math.max(0, Number(row.incorrect_count || 0));
        const item = topics.get(topic) || { topic, exam: row.exam as string | null, attempts: 0, correct: 0, wrong: 0, repeatWrong: 0, weightedDifficulty: 0, lastAt: 0, recent: [] };
        item.attempts += attempts; item.correct += correct; item.wrong += wrong;
        item.repeatWrong += Math.max(0, wrong - 1);
        item.weightedDifficulty += (DIFFICULTY[String(row.difficulty || '').toLowerCase()] || 0.5) * Math.max(1, attempts);
        item.lastAt = Math.max(item.lastAt, new Date(String(row.last_seen_at || 0)).getTime());
        topics.set(topic, item);
      }

      // Detailed submitted-test rows provide real recent ordering. Exposure
      // counters remain the non-duplicated lifetime source of truth.
      for (const row of (responseRows || []) as Record<string, unknown>[]) {
        if (row.is_skipped || typeof row.is_correct !== 'boolean') continue;
        const topic = String(row.topic || 'Unclassified');
        const item = topics.get(topic);
        if (item && item.recent.length < 20) item.recent.push({ correct: row.is_correct });
      }

      const now = Date.now();
      return [...topics.values()].map((item) => {
        const recentAccuracy = item.recent.length
          ? item.recent.filter((row) => row.correct).length / item.recent.length
          : item.correct / Math.max(1, item.attempts);
        const repeatErrorRate = item.wrong ? item.repeatWrong / item.wrong : 0;
        const ageDays = Math.max(0, now - item.lastAt) / 86_400_000;
        const weak = weakTopicScore({
          recentAccuracy,
          repeatErrorRate,
          n: item.attempts,
          avgDifficulty01: item.weightedDifficulty / Math.max(1, item.attempts),
          recencyWeight01: ageDays <= 7 ? 1 : ageDays <= 30 ? 0.6 : 0.3,
        });
        const strong = strongTopicCheck({ recentAccuracy, repeatErrorRate, n: item.attempts });
        return { topic: item.topic, exam: item.exam, n: item.attempts, recentAccuracy, repeatErrorRate, weakScore: weak.score, weakLabel: weak.label, strong: strong.strong, reason: strong.strong ? strong.reason : weak.reason };
      }).sort((a, b) => (b.weakScore ?? -1) - (a.weakScore ?? -1)).slice(0, limit);
    } catch (error) {
      console.warn('[TopicStrengthService] unavailable', error);
      return [];
    }
  },
};
