/**
 * Published Test Series catalog + progress helpers.
 * Soft-fails to [] when Phase 2 migration not applied.
 */

import { supabase } from './supabaseService';
import { TEST_TYPE_LABELS, type TestType } from './testSeriesTypes';

export interface SeriesRow {
  id: string;
  exam: string;
  target_year: number | null;
  title: string;
  description: string;
  series_type: string;
  language: string;
  test_count: number;
  total_duration_min: number;
  is_free: boolean;
  sort_order: number;
  metadata?: Record<string, unknown> | null;
}

export interface TestRow {
  id: string;
  series_id: string;
  slug: string;
  title: string;
  description: string;
  instructions: string;
  test_type: TestType;
  test_type_label: string;
  sort_order: number;
  creation_mode: 'frozen' | 'blueprint';
  question_count: number;
  duration_min: number;
  max_marks: number;
  marks_per_question: number;
  negative_mark: number;
  sectional_timing: boolean;
  sections_layout?: { id: string; name: string; count: number; durationMin?: number }[];
  rank_eligible: boolean;
  rank_policy: string;
  published_version: number | null;
  ca_cadence?: string | null;
  status: string;
}

export interface SeriesProgress {
  completed: number;
  total: number;
  averageScore: number | null;
  bestPercentile: number | null;
}

export const TestSeriesService = {
  async listPublished(exam?: string): Promise<SeriesRow[]> {
    try {
      let q = supabase
        .from('test_series')
        .select(
          'id,exam,target_year,title,description,series_type,language,test_count,total_duration_min,is_free,sort_order,metadata',
        )
        .eq('status', 'published')
        .order('sort_order', { ascending: true });
      if (exam) q = q.eq('exam', exam);
      const { data, error } = await q;
      if (error || !data) return [];
      return (data as SeriesRow[]).filter((row) => !/DEMO/i.test(row.title) && /COMPLETE/i.test(row.title));
    } catch {
      return [];
    }
  },

  async getSeries(seriesId: string): Promise<SeriesRow | null> {
    try {
      const { data, error } = await supabase
        .from('test_series')
        .select(
          'id,exam,target_year,title,description,series_type,language,test_count,total_duration_min,is_free,sort_order,metadata',
        )
        .eq('id', seriesId)
        .maybeSingle();
      if (error || !data) return null;
      return data as SeriesRow;
    } catch {
      return null;
    }
  },

  async listTests(seriesId: string): Promise<TestRow[]> {
    try {
      const { data, error } = await supabase
        .from('tests')
        .select(
          'id,series_id,slug,title,description,instructions,test_type,sort_order,creation_mode,question_count,duration_min,max_marks,marks_per_question,negative_mark,sectional_timing,sections_layout,rank_eligible,rank_policy,published_version,ca_cadence,status',
        )
        .eq('series_id', seriesId)
        .eq('status', 'published')
        .order('sort_order', { ascending: true });
      if (error || !data) return [];
      return (data as any[]).map((t) => ({
        ...t,
        test_type_label: TEST_TYPE_LABELS[t.test_type as TestType] || t.test_type,
      }));
    } catch {
      return [];
    }
  },

  async getTest(testId: string): Promise<TestRow | null> {
    try {
      const { data, error } = await supabase
        .from('tests')
        .select(
          'id,series_id,slug,title,description,instructions,test_type,sort_order,creation_mode,question_count,duration_min,max_marks,marks_per_question,negative_mark,sectional_timing,sections_layout,rank_eligible,rank_policy,published_version,ca_cadence,status',
        )
        .eq('id', testId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        ...(data as any),
        test_type_label: TEST_TYPE_LABELS[(data as any).test_type as TestType] || (data as any).test_type,
      };
    } catch {
      return null;
    }
  },

  async getProgress(seriesId: string): Promise<SeriesProgress> {
    const empty: SeriesProgress = { completed: 0, total: 0, averageScore: null, bestPercentile: null };
    try {
      const { data, error } = await supabase.rpc('get_test_series_progress', { p_series_id: seriesId });
      if (error || !data) return empty;
      const row = data as Record<string, unknown>;
      return {
        completed: Number(row.completed || 0),
        total: Number(row.total || 0),
        averageScore: row.average_score == null ? null : Number(row.average_score),
        bestPercentile: row.best_percentile == null ? null : Number(row.best_percentile),
      };
    } catch {
      return empty;
    }
  },
};

