/**
 * mockService.ts — assemble and score exam-accurate full-length mocks (Phase 1).
 *
 * assembleMock(examId) pulls questions from the live Redis pools per the exam's
 * MockConfig; scoreMock(paper, answers) grades it exactly like the real exam,
 * including per-exam negative marking and a section-wise breakdown. Pure logic —
 * the timed runner UI and the rank/percentile service build on top of these.
 */

import { RedisService } from './redisService';
import type { RedisQuestion } from './redisService';
import { getMockConfig, MockConfig, MockSection } from './mockConfig';
import { quotasForExamSection, perPoolFetchCounts } from './pyqMockQuotas';

export interface MockQuestion extends RedisQuestion {
  sectionId: string;
  /** Stable 0-based position across the whole paper, in section order. */
  index: number;
  /** Time Machine only: every option the official final key accepts. */
  accepted_indices?: number[];
  /** Time Machine only: the source PYQ row. */
  tm?: { pyqId: string; subject: string | null; topic: string | null; nullified: boolean };
}

export interface AssembledSection extends MockSection {
  questions: MockQuestion[];
}

export interface MockPaper {
  config: MockConfig;
  sections: AssembledSection[];
  questions: MockQuestion[]; // flat, in section order (index === position)
  totalQuestions: number;
  maxMarks: number;
  assembledAt: number;
}

/** answers[question.index] = selected option index, or null/undefined = skipped. */
export type MockAnswers = Record<number, number | null | undefined>;

export interface SectionResult {
  id: string;
  name: string;
  total: number;
  attempted: number;
  correct: number;
  wrong: number;
  skipped: number;
  score: number;
  maxMarks: number;
}

export interface MockResult {
  sections: SectionResult[];
  total: number;
  attempted: number;
  correct: number;
  wrong: number;
  skipped: number;
  /** Net score after negative marking. */
  score: number;
  maxMarks: number;
  /** correct / attempted, 0–1 (0 when nothing attempted). */
  accuracy: number;
  /** score / maxMarks, 0–1. */
  percentage: number;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const scorable = (q: RedisQuestion): boolean =>
  typeof q.answer_index === 'number' && Array.isArray(q.options) && q.options.length >= 2;

/** Build a full mock paper for an exam from its live pools. Returns null if the
 *  exam has no configured pattern. */
export async function assembleMock(examId: string): Promise<MockPaper | null> {
  const config = getMockConfig(examId);
  if (!config) return null;

  const sections: AssembledSection[] = [];
  const flat: MockQuestion[] = [];
  let cursor = 0;

  // Fetch sections and their independent subject pools concurrently. The old
  // implementation awaited hundreds of individual Redis HTTP calls serially,
  // which could leave the runner on its loading screen for minutes.
  const assembledPools = await Promise.all(config.sections.map(async (sec) => {
    const quotas = sec.poolQuotas || quotasForExamSection(config.examId, sec.id) || undefined;
    const fetchCounts = perPoolFetchCounts(sec.count, sec.pools, quotas, 1.6);
    const seen = new Set<string>();
    const byPool = new Map<string, RedisQuestion[]>();

    const poolResults = await Promise.all(
      sec.pools.map(async (pool) => ({
        pool,
        qs: await RedisService.getQuestions(pool, fetchCounts[pool] || Math.ceil(sec.count * 1.6)),
      }))
    );
    for (const { pool, qs } of poolResults) {
      const bucket: RedisQuestion[] = [];
      for (const q of qs) {
        if (!scorable(q)) continue;
        const key = (q.question || q.question_text || q.prompt || '').trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        bucket.push(q);
      }
      byPool.set(pool, shuffle(bucket));
    }

    const chosen: RedisQuestion[] = [];
    const chosenKeys = new Set<string>();
    if (quotas) {
      for (const pool of sec.pools) {
        let need = quotas[pool] || 0;
        const bucket = byPool.get(pool) || [];
        for (const q of bucket) {
          if (need <= 0) break;
          const key = (q.question || q.question_text || q.prompt || '').trim().toLowerCase();
          if (chosenKeys.has(key)) continue;
          chosen.push(q);
          chosenKeys.add(key);
          need -= 1;
        }
      }
      // fill shortfall from any leftover
      if (chosen.length < sec.count) {
        const leftovers = shuffle(
          [...byPool.values()].flat().filter((q) => {
            const key = (q.question || q.question_text || q.prompt || '').trim().toLowerCase();
            return key && !chosenKeys.has(key);
          })
        );
        for (const q of leftovers) {
          if (chosen.length >= sec.count) break;
          const key = (q.question || q.question_text || q.prompt || '').trim().toLowerCase();
          chosen.push(q);
          chosenKeys.add(key);
        }
      }
    } else {
      const gathered = shuffle([...byPool.values()].flat());
      for (const q of gathered) {
        if (chosen.length >= sec.count) break;
        chosen.push(q);
      }
    }
    return { sec, chosen: chosen.slice(0, sec.count) };
  }));

  for (const { sec, chosen } of assembledPools) {
    const withMeta: MockQuestion[] = chosen.map((q) => {
      const mq: MockQuestion = { ...q, sectionId: sec.id, index: cursor++ };
      flat.push(mq);
      return mq;
    });
    sections.push({ ...sec, questions: withMeta });
  }

  const totalQuestions = flat.length;
  return {
    config,
    sections,
    questions: flat,
    totalQuestions,
    maxMarks: totalQuestions * config.marksPerQuestion,
    assembledAt: Date.now(),
  };
}

/** Grade a submitted mock with the exam's real marking scheme. */
/** Time Machine papers carry every option the final key accepts (nullified / multi-answer). */
export function isMockAnswerCorrect(q: { answer_index?: number; accepted_indices?: number[] }, given: number): boolean {
  return q.accepted_indices?.length ? q.accepted_indices.includes(given) : given === q.answer_index;
}

export function scoreMock(paper: MockPaper, answers: MockAnswers): MockResult {
  const { marksPerQuestion: marks, negativeMark: neg } = paper.config;

  const sections: SectionResult[] = paper.sections.map((sec) => {
    let correct = 0, wrong = 0, skipped = 0;
    for (const q of sec.questions) {
      const a = answers[q.index];
      if (a === null || a === undefined) { skipped++; continue; }
      if (isMockAnswerCorrect(q, a)) correct++;
      else wrong++;
    }
    const attempted = correct + wrong;
    return {
      id: sec.id,
      name: sec.name,
      total: sec.questions.length,
      attempted,
      correct,
      wrong,
      skipped,
      score: correct * marks - wrong * neg,
      maxMarks: sec.questions.length * marks,
    };
  });

  const agg = sections.reduce(
    (t, s) => ({
      total: t.total + s.total,
      attempted: t.attempted + s.attempted,
      correct: t.correct + s.correct,
      wrong: t.wrong + s.wrong,
      skipped: t.skipped + s.skipped,
      score: t.score + s.score,
      maxMarks: t.maxMarks + s.maxMarks,
    }),
    { total: 0, attempted: 0, correct: 0, wrong: 0, skipped: 0, score: 0, maxMarks: 0 },
  );

  return {
    sections,
    ...agg,
    accuracy: agg.attempted > 0 ? agg.correct / agg.attempted : 0,
    percentage: agg.maxMarks > 0 ? agg.score / agg.maxMarks : 0,
  };
}

/** Build a MockPaper from a frozen question_snapshot (Phase 2 Test Series). */
export function assembleFromSnapshot(
  questions: (RedisQuestion & { sectionId?: string; id?: string })[],
  marking: {
    marks_per_question: number;
    negative_mark: number;
    max_marks?: number;
    sectional_timing?: boolean;
    sections?: MockSection[];
    examId?: string;
    name?: string;
    duration_min?: number;
  },
): MockPaper {
  const sectionDefs: MockSection[] =
    marking.sections?.length
      ? marking.sections
      : [{ id: 'main', name: 'Main', count: questions.length, pools: [] }];

  const bySec = new Map<string, MockQuestion[]>();
  let cursor = 0;
  const flat: MockQuestion[] = [];
  for (const raw of questions) {
    const sectionId = raw.sectionId || sectionDefs[0].id;
    const mq: MockQuestion = {
      ...(raw as RedisQuestion),
      sectionId,
      index: cursor++,
    };
    flat.push(mq);
    const list = bySec.get(sectionId) || [];
    list.push(mq);
    bySec.set(sectionId, list);
  }

  const sections: AssembledSection[] = sectionDefs.map((sec) => ({
    ...sec,
    questions: bySec.get(sec.id) || [],
  }));

  // orphan questions whose sectionId wasn't in defs
  for (const [sid, qs] of bySec) {
    if (!sectionDefs.find((s) => s.id === sid)) {
      sections.push({ id: sid, name: sid, count: qs.length, pools: [], questions: qs });
    }
  }

  const config: MockConfig = {
    examId: marking.examId || 'series',
    name: marking.name || 'Test Series Paper',
    sections: sectionDefs,
    durationMin: marking.duration_min || 60,
    marksPerQuestion: marking.marks_per_question,
    negativeMark: marking.negative_mark,
    sectionalTiming: !!marking.sectional_timing,
    source: 'test_series_frozen_snapshot',
  };

  return {
    config,
    sections,
    questions: flat,
    totalQuestions: flat.length,
    maxMarks: marking.max_marks ?? flat.length * marking.marks_per_question,
    assembledAt: Date.now(),
  };
}

