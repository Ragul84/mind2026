/** Verified previous-year questions and their exam, year and paper groupings. */
import { supabase } from './supabaseService';
import { paperAnswerKeys } from './pyqAnswer';

export interface PyqExam {
  exam: string;
  total_questions: number;
  available_questions?: number;
  from_year: number | null;
  to_year: number | null;
  years_covered: number;
  subjects_covered: number;
}

export interface PyqYear {
  year: number;
  question_count: number;
  source?: string;
  archived?: boolean;
}

export interface PyqQuestion {
  images: { url: string; caption?: string }[];
  id: string;
  question_number: string | number | null;
  question_text: string;
  options: string[];
  answer_text: string;
  subject: string | null;
  topic: string | null;
  /** True when TNPSC officially nullified this question (multi-correct or grace). */
  nullified: boolean;
  /** All options TNPSC accepts as correct. For a normal question this is just [answer_text]. */
  accepted_answers: string[];
  /** Where the answer came from; used to show an "About this answer" note on corrected / compiled rows. */
  answer_source: string | null;
}

const PAGE_SIZE = 500;

type Page<T> = { data: T[] | null; error: unknown };
async function readPages<T>(page: (start: number, end: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const { data, error } = await page(start, start + PAGE_SIZE - 1);
    if (error || !data) throw error || new Error('Could not load previous-year questions.');
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

// JSON arrays are the storage contract. The same filter feeds the catalogue and reader.
const withFigures = 'needs_figure.eq.false,images.neq.[]';

export function paperSourceTitle(source?: string) {
  if (!source) return '';
  if (source === 'examside-jee-main') return 'Main';
  if (source === 'examside-jee-advanced') return 'Advanced';
  const paper = source.match(/jee-advanced-.*paper-(\d+)/i);
  return paper ? `Advanced - Paper ${paper[1]}` : source.replace(/[-_]/g, ' ');
}

/**
 * Supabase copies withheld from learners because they disagree with the commission's official final key
 * (checked question by question on 2026-12-03). Corrected rows, validated against the official keys, are
 * staged in scripts/exam-intelligence/reconcile/staging-tnpsc-2025.json and wait for an approved migration.
 * Remove an entry once its corrected rows are live.
 */
export const WITHHELD_SOURCES: Record<string, string> = {
  // 2026-12-03: TNPSC Group 1 2025 and Group 4 2025 replaced with rows validated against the official
  // final keys (scripts/exam-intelligence/reconcile/apply-staging-2025.cjs); nothing is withheld now.
};

export const PyqService = {
  /** Exams that have verified PYQs, most first. */
  async getExams(): Promise<PyqExam[]> {
    try {
      const { data, error } = await supabase
        .from('pyq_exam_summary')
        .select('exam,total_questions,from_year,to_year,years_covered,subjects_covered')
        .order('total_questions', { ascending: false });
      if (error || !data) return [];
      const exams = data as PyqExam[];
      try {
        const hidden = await readPages<{exam: string}>((start, end) => supabase
          .from('pyq_verified_clean').select('exam').eq('needs_figure', true)
          .eq('images', '[]').order('id').range(start, end));
        const counts = new Map<string, number>();
        for (const row of hidden) counts.set(row.exam, (counts.get(row.exam) ?? 0) + 1);
        return exams.map(row => ({ ...row, available_questions: row.total_questions - (counts.get(row.exam) ?? 0) }));
      } catch {
        // Guests can read the aggregate archive catalogue before signing in.
        return exams;
      }
    } catch { return []; }
  },

  /** Years (papers) available for an exam, newest first, with question counts. */
  async getYears(exam: string): Promise<PyqYear[]> {
    try {
      const rows = await readPages<{year: number; source_id: string}>((start, end) => supabase
        .from('pyq_verified_clean').select('year,source_id').eq('exam', exam)
        .or(withFigures).order('id').range(start, end));
      const groups = new Map<string, PyqYear>();
      for (const row of rows) {
        if (WITHHELD_SOURCES[row.source_id]) continue;
        const source = exam === 'JEE' ? row.source_id : undefined;
        const key = JSON.stringify([row.year, source]);
        const group = groups.get(key) ?? { year: row.year, source, question_count: 0 };
        group.question_count++;
        groups.set(key, group);
      }
      return [...groups.values()].sort((a, b) => b.year - a.year || (a.source || '').localeCompare(b.source || ''));
    } catch (error) {
      if ((error as { code?: string })?.code !== '42501') throw error;
      const { data, error: archiveError } = await supabase.from('pyq_year_distribution')
        .select('year,question_count').eq('exam', exam);
      if (archiveError) throw archiveError;
      const totals = new Map<number, number>();
      for (const row of data || []) totals.set(row.year, (totals.get(row.year) ?? 0) + Number(row.question_count));
      return [...totals].map(([year, question_count]) => ({ year, question_count, archived: true }))
        .sort((a, b) => b.year - a.year);
    }
  },

  /** Normalises raw pyq_verified_clean rows (images, accepted answers) exactly as the paper reader shows them. */
  normalizeRows(data: any[]): PyqQuestion[] {
    return (data as any[]).map((r) => ({
      images: (Array.isArray(r.images) ? r.images : []).flatMap((image: any) => {
        if (typeof image === 'string') return [{ url: image }];
        return image?.url ? [image] : [];
      }),
      id: r.id,
      question_number: r.question_number,
      question_text: r.question_text,
      options: Array.isArray(r.options) ? r.options : [],
      answer_text: r.answer_text,
      subject: r.subject,
      topic: r.topic,
      nullified: !!r.nullified,
      // Normal questions accept only the single answer; nullified ones accept the full set.
      // JEE Advanced multiple-correct rows store every correct option joined with " | ".
      accepted_answers: paperAnswerKeys(r.options, r.answer_text, r.accepted_answers),
      answer_source: r.answer_source ?? null,
    }));
  },

  /** All verified questions for an exam + year, in paper order. */
  async getPaper(exam: string, year: number, source?: string): Promise<PyqQuestion[]> {
    const data = await readPages<PyqQuestion>((start, end) => {
      let query = supabase.from('pyq_verified_clean')
        .select('id,question_number,question_text,options,answer_text,subject,topic,nullified,accepted_answers,answer_source,images')
        .eq('exam', exam).eq('year', year).or(withFigures);
      if (Object.keys(WITHHELD_SOURCES).length) query = query.not('source_id', 'in', `(${Object.keys(WITHHELD_SOURCES).join(',')})`);
      if (source) query = query.eq('source_id', source);
      return query.order('question_number').order('id').range(start, end);
    });
    const order = new Intl.Collator('en', { numeric: true });
    data.sort((a, b) => {
      if (a.question_number == null) return b.question_number == null ? 0 : 1;
      if (b.question_number == null) return -1;
      return order.compare(String(a.question_number), String(b.question_number));
    });
    return PyqService.normalizeRows(data);
  },
};

export default PyqService;
