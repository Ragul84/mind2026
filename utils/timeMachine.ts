/**
 * Time Machine: sit one real past paper (pyq_verified_clean) inside the existing mock runner.
 *
 * Rules
 * - Only papers whose exam pattern we know from the mock configs are offered; marking and
 *   duration come from that pattern, never invented per paper.
 * - A paper is offered only when at least 95% of its official question count is present and
 *   every offered question resolves to an answer option under the final key.
 * - Papers whose Supabase copy is known to be broken are excluded (see EXCLUDED).
 * - No cutoff is shown: we do not hold official cutoffs.
 */
import { supabase } from './supabaseService';
import PyqService, { PyqQuestion, WITHHELD_SOURCES } from './pyqService';
import { acceptedIndicesOf } from './pyqAnswer';
import { assembleFromSnapshot, MockPaper } from './mockService';
import { getMockConfig } from './mockConfig';

export interface TimeMachinePattern {
  key: string;
  exam: 'UPSC' | 'TNPSC';
  label: string;
  /** Matches pyq_verified_clean.source_id. */
  source: RegExp;
  officialCount: number;
  marksPerQuestion: number;
  negativeMark: number;
  durationMin: number;
  /** First year this pattern applies (UPSC GS-I moved to 100 questions in 2011). */
  fromYear: number;
  patternNote: string;
  /**
   * How the final key's nullified / "ALL" questions are scored.
   * - 'exclude': UPSC drops such questions from evaluation; the paper total shrinks (e.g. 2024 GS-I: 97 x 2 = 194).
   * - 'credit_if_attempted': TNPSC final keys mark them "ALL" (every option accepted). TNPSC has not published how
   *   unanswered candidates are treated, so we credit only an attempted answer and say so on the result screen.
   * Questions with two or three accepted options (e.g. "B/C") accept any of them in both cases.
   */
  nullifiedRule: 'exclude' | 'credit_if_attempted';
  /**
   * Papers the commission sets as ONE examination but we store as two source papers (TNPSC Group 2 / 4:
   * Part A General Tamil + Part B GS & Aptitude, 200 questions in one 3-hour sitting). `source` matches the
   * GS part; `companion` gives the Tamil part's source_id. Each part must itself be at least 95% complete.
   */
  companion?: { sourceFor: (gsSourceId: string) => string; partA: string; partB: string; partCount: number };
}

const upsc = getMockConfig('upsc');
const tnpscG1 = getMockConfig('tnpsc_group1');
const tnpscG4 = getMockConfig('tnpsc');
const tnpscG2 = getMockConfig('tnpsc_group2');

export const TIME_MACHINE_PATTERNS: TimeMachinePattern[] = [
  {
    key: 'upsc_gs1', exam: 'UPSC', label: 'UPSC Prelims · GS Paper I', source: /^upsc-cse-prelims-\d{4}-gs1(-fixed)?$/,
    officialCount: 100, marksPerQuestion: upsc?.marksPerQuestion ?? 2, negativeMark: upsc?.negativeMark ?? 0.66,
    durationMin: upsc?.durationMin ?? 120, fromYear: 2011, patternNote: '100 questions · 2 marks · one-third negative · 2 hours', nullifiedRule: 'exclude',
  },
  {
    key: 'upsc_csat', exam: 'UPSC', label: 'UPSC Prelims · CSAT (Paper II)', source: /^upsc-csat-paper2-\d{4}$/,
    officialCount: 80, marksPerQuestion: 2.5, negativeMark: 0.83, durationMin: 120, fromYear: 2011,
    patternNote: '80 questions · 2.5 marks · one-third negative · 2 hours · qualifying (33%)', nullifiedRule: 'exclude',
  },
  {
    key: 'tnpsc_g1', exam: 'TNPSC', label: 'TNPSC Group 1 Prelims', source: /^tnpsc-group1-prelims-\d{4}(-gs)?$/,
    officialCount: 200, marksPerQuestion: tnpscG1?.marksPerQuestion ?? 1.5, negativeMark: tnpscG1?.negativeMark ?? 0,
    durationMin: tnpscG1?.durationMin ?? 180, fromYear: 2011, patternNote: '200 questions · 1.5 marks · no negative marking · 3 hours', nullifiedRule: 'credit_if_attempted',
  },
  {
    key: 'tnpsc_g4', exam: 'TNPSC', label: 'TNPSC Group 4', source: /^tnpsc-group4-prelims-\d{4}-gs$/,
    officialCount: 200, marksPerQuestion: tnpscG4?.marksPerQuestion ?? 1.5, negativeMark: tnpscG4?.negativeMark ?? 0,
    durationMin: tnpscG4?.durationMin ?? 180, fromYear: 2011, nullifiedRule: 'credit_if_attempted',
    patternNote: 'Part A Tamil 100 + Part B GS & Aptitude 100 · 1.5 marks · no negative marking · 3 hours',
    companion: { sourceFor: (gs) => gs.replace(/-gs$/, '-tamil'), partA: 'Part A · General Tamil', partB: 'Part B · General Studies & Aptitude', partCount: 100 },
  },
  {
    // 2025 Group 4 is stored as one paper (Part A General English option + Part B GS & Aptitude), re-read from the
    // official booklet and checked against the final key (CCSE4GE/2025).
    key: 'tnpsc_g4_combined', exam: 'TNPSC', label: 'TNPSC Group 4 (General English option)', source: /^tnpsc-group4-prelims-\d{4}$/,
    officialCount: 200, marksPerQuestion: tnpscG4?.marksPerQuestion ?? 1.5, negativeMark: tnpscG4?.negativeMark ?? 0,
    durationMin: tnpscG4?.durationMin ?? 180, fromYear: 2025, nullifiedRule: 'credit_if_attempted',
    patternNote: 'Part A General English 100 + Part B GS & Aptitude 100 · 1.5 marks · no negative marking · 3 hours',
  },
  {
    key: 'tnpsc_g2', exam: 'TNPSC', label: 'TNPSC Group 2/2A Prelims', source: /^tnpsc-group2-prelims-\d{4}-gs(-v2)?$/,
    officialCount: 200, marksPerQuestion: tnpscG2?.marksPerQuestion ?? 1.5, negativeMark: tnpscG2?.negativeMark ?? 0,
    durationMin: tnpscG2?.durationMin ?? 180, fromYear: 2022, nullifiedRule: 'credit_if_attempted',
    patternNote: 'Part A Tamil 100 + Part B GS & Aptitude 100 · 1.5 marks · no negative marking · 3 hours',
    companion: { sourceFor: (gs) => gs.replace(/-gs(-v2)?$/, '-tamil'), partA: 'Part A · General Tamil', partB: 'Part B · General Studies & Aptitude', partCount: 100 },
  },
];

/** Composite papers are addressed as "<tamil source>+<gs source>". */
export const splitSource = (sourceId: string) => sourceId.split('+');

/** Supabase copies known to disagree with the official key (see PyqService.WITHHELD_SOURCES). */
const EXCLUDED = WITHHELD_SOURCES;

export interface TimeMachinePaperSummary {
  sourceId: string;
  exam: 'UPSC' | 'TNPSC';
  year: number;
  pattern: TimeMachinePattern;
  available: number;
}

export function patternFor(sourceId: string, year: number): TimeMachinePattern | null {
  const gs = splitSource(sourceId).at(-1)!;
  return TIME_MACHINE_PATTERNS.find((p) => p.source.test(gs) && year >= p.fromYear) ?? null;
}

/** `partCounts` = questions available per stored part (one entry, or Tamil then GS for composites). */
export function isOfferable(sourceId: string, year: number, partCounts: number[]): boolean {
  const p = patternFor(sourceId, year);
  if (!p || splitSource(sourceId).some((s) => EXCLUDED[s])) return false;
  const per = p.companion ? p.companion.partCount : p.officialCount;
  if (partCounts.length !== (p.companion ? 2 : 1)) return false;
  return partCounts.every((n) => n >= Math.ceil(per * 0.95) && n <= per);
}

let catalogueCache: TimeMachinePaperSummary[] | null = null;

/** Papers that can be sat as a Time Machine exam, newest first. */
export async function listTimeMachinePapers(): Promise<TimeMachinePaperSummary[]> {
  if (catalogueCache) return catalogueCache;
  const counts = new Map<string, { exam: 'UPSC' | 'TNPSC'; year: number; n: number }>();
  for (let start = 0; ; start += 1000) {
    const { data, error } = await supabase.from('pyq_verified_clean')
      .select('source_id,exam,year').in('exam', ['UPSC', 'TNPSC']).order('id').range(start, start + 999);
    if (error) throw error;
    for (const r of data || []) {
      const c = counts.get(r.source_id) || { exam: r.exam, year: Number(r.year), n: 0 };
      c.n++; counts.set(r.source_id, c);
    }
    if (!data || data.length < 1000) break;
  }
  const entries: TimeMachinePaperSummary[] = [];
  for (const [sid, c] of counts) {
    const p = patternFor(sid, c.year);
    if (!p) continue;
    if (p.companion) {
      const tamil = counts.get(p.companion.sourceFor(sid));
      const id = `${p.companion.sourceFor(sid)}+${sid}`;
      if (tamil && isOfferable(id, c.year, [tamil.n, c.n])) entries.push({ sourceId: id, exam: c.exam, year: c.year, pattern: p, available: tamil.n + c.n });
    } else if (isOfferable(sid, c.year, [c.n])) entries.push({ sourceId: sid, exam: c.exam, year: c.year, pattern: p, available: c.n });
  }
  catalogueCache = entries
    .sort((a, b) => b.year - a.year || a.pattern.label.localeCompare(b.pattern.label));
  return catalogueCache;
}

export interface TimeMachineQuestionMeta {
  pyqId: string;
  exam?: string;
  year?: number;
  subject: string | null;
  topic: string | null;
  nullified: boolean;
}

/** Converts verified PYQ rows into mock questions. Rows without a resolvable key are dropped. */
export function toTimeMachineQuestions(rows: PyqQuestion[], rule: TimeMachinePattern['nullifiedRule'] = 'credit_if_attempted') {
  return rows.flatMap((r) => {
    if (r.nullified && rule === 'exclude') return []; // dropped from evaluation by the commission
    if (r.images?.length) return []; // figure questions need the paper reader's image layout
    const accepted = [...acceptedIndicesOf(r.options, r.accepted_answers)];
    if (!accepted.length || r.options.length < 2) return [];
    return [{
      id: `tm-${r.id}`,
      question: r.question_text,
      options: r.options,
      answer_index: accepted[0],
      accepted_indices: accepted,
      explanation: '',
      trust_status: 'verified',
      sectionId: 'paper',
      tm: { pyqId: r.id, subject: r.subject, topic: r.topic, nullified: r.nullified } as TimeMachineQuestionMeta,
    }];
  });
}

export async function buildTimeMachinePaper(exam: string, year: number, sourceId: string): Promise<MockPaper | null> {
  const pattern = patternFor(sourceId, year);
  if (!pattern || splitSource(sourceId).some((s) => EXCLUDED[s])) return null;
  const parts = splitSource(sourceId);
  const partQs = await Promise.all(parts.map(async (sid, i) => {
    const rows = await PyqService.getPaper(exam, year, sid);
    const sectionId = pattern.companion ? (i === 0 ? 'partA' : 'partB') : 'paper';
    return toTimeMachineQuestions(rows, pattern.nullifiedRule).map((q) => ({ ...q, sectionId, tm: { ...q.tm, exam, year } }));
  }));
  if (!isOfferable(sourceId, year, partQs.map((q) => q.length))) return null;
  const questions = partQs.flat();
  const sections = pattern.companion
    ? [{ id: 'partA', name: pattern.companion.partA, count: partQs[0].length, pools: [] }, { id: 'partB', name: pattern.companion.partB, count: partQs[1].length, pools: [] }]
    : [{ id: 'paper', name: `${year} paper`, count: questions.length, pools: [] }];
  const paper = assembleFromSnapshot(questions as any, {
    examId: 'time-machine',
    name: `${pattern.label} · ${year}`,
    marks_per_question: pattern.marksPerQuestion,
    negative_mark: pattern.negativeMark,
    duration_min: pattern.durationMin,
    sections,
  });
  // Shown on the result: questions the commission set that this paper could not include (e.g. 2025 Group 4 Q94,
  // whose reading passage is not printed in the booklet; figure questions). They are not scored either way.
  (paper.config as any).officialCount = pattern.officialCount;
  return paper;
}

/**
 * Reverse Learning hook: records each answered Time Machine question as a verified-PYQ learner event,
 * exactly as the PYQ paper reader does, so misses flow into the existing interpreter -> recovery tasks ->
 * adaptive plans -> 7-day retention checks. Only single-answer, non-nullified questions count towards
 * mastery (same rule as the reader). Sent one at a time so a 200-question paper does not burst the backend.
 */
export async function recordTimeMachineAnswers(
  paper: MockPaper,
  answers: Record<number, number | null | undefined>,
  record: (input: any) => Promise<unknown>,
): Promise<number> {
  const sessionId = `time-machine-${paper.config.name}-${paper.assembledAt}`.replace(/\s+/g, '-');
  let sent = 0;
  for (const q of paper.questions as any[]) {
    const given = answers[q.index];
    const tm = q.tm as TimeMachineQuestionMeta | undefined;
    if (given == null || !tm || tm.nullified || (q.accepted_indices?.length || 1) !== 1) continue;
    const correct = q.accepted_indices?.length ? q.accepted_indices.includes(given) : given === q.answer_index;
    await record({
      eventId: `${sessionId}:${tm.pyqId}`,
      questionId: tm.pyqId,
      source: 'pyq',
      sessionId,
      result: correct ? 'correct' : 'incorrect',
      exam: tm.exam || '',
      subject: tm.subject || undefined,
      topic: tm.topic || undefined,
      semanticContext: { question: q.question, options: q.options, exam: tm.exam || '', subject: tm.subject || undefined, topic: tm.topic || undefined, contentType: 'pyq', contentTrust: 'official_pyq' },
      metadata: { year: tm.year, verified_pyq: true, selected_index: given, scorer_version: 2, time_machine: true },
      eventContext: { provenance: { kind: 'VERIFIED_PYQ', examId: tm.exam || '', year: tm.year, trusted: true } },
    }).catch(() => undefined);
    sent++;
  }
  return sent;
}
