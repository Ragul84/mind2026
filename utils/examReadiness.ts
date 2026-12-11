/**
 * Exam Readiness + The Paper That Never Ends.
 *
 * Readiness is a record of demonstrated preparation, never a selection prediction:
 *   - papers completed (Time Machine / follow-up attempts, stored on this device),
 *   - subject accuracy from those attempts,
 *   - concepts in recovery and retention checks due (existing learner engine),
 *   - next actions (due checks first, then the weakest subject's follow-up paper, then an unsat real paper).
 *
 * The follow-up paper is built only from verified PYQs (pyq_verified_clean, official keys), weighted towards
 * the learner's weakest subjects and re-asking a few earlier misses. It is always labelled as a generated
 * practice paper, never an official paper or a prediction.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseService';
import PyqService, { WITHHELD_SOURCES } from './pyqService';
import { assembleFromSnapshot, MockPaper, isMockAnswerCorrect } from './mockService';
import { toTimeMachineQuestions, TIME_MACHINE_PATTERNS } from './timeMachine';

const HISTORY_KEY = 'exam-intelligence:history:v1';

export interface PaperAttempt {
  id: string;
  kind: 'time-machine' | 'follow-up';
  exam: 'UPSC' | 'TNPSC';
  name: string;
  sourceId?: string;
  at: string;
  score: number;
  maxMarks: number;
  subjects: Record<string, { attempted: number; correct: number }>;
  missedPyqIds: string[];
  seenPyqIds: string[];
}

export async function getHistory(): Promise<PaperAttempt[]> {
  try { return JSON.parse((await AsyncStorage.getItem(HISTORY_KEY)) || '[]'); } catch { return []; }
}

/** Saves one finished Time Machine / follow-up paper. Idempotent on attempt id. */
export async function savePaperAttempt(paper: MockPaper, answers: Record<number, number | null | undefined>, score: number, kind: PaperAttempt['kind'], sourceId?: string) {
  const subjects: PaperAttempt['subjects'] = {};
  const missed: string[] = []; const seen: string[] = [];
  let exam: PaperAttempt['exam'] = 'UPSC';
  for (const q of paper.questions as any[]) {
    const tm = q.tm; if (!tm) continue;
    if (tm.exam) exam = String(tm.exam).toUpperCase() as PaperAttempt['exam'];
    seen.push(tm.pyqId);
    const a = answers[q.index]; if (a == null) continue;
    const s = (subjects[tm.subject || 'Other'] ||= { attempted: 0, correct: 0 });
    s.attempted++;
    if (isMockAnswerCorrect(q, a)) s.correct++; else missed.push(tm.pyqId);
  }
  const attempt: PaperAttempt = { id: `${kind}-${paper.assembledAt}`, kind, exam, name: paper.config.name, sourceId, at: new Date().toISOString(), score, maxMarks: paper.maxMarks, subjects, missedPyqIds: missed, seenPyqIds: seen };
  const history = (await getHistory()).filter((h) => h.id !== attempt.id);
  history.unshift(attempt);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 60)));
  return attempt;
}

export interface SubjectStanding { subject: string; attempted: number; correct: number; accuracy: number }

export function subjectStandings(history: PaperAttempt[], exam: PaperAttempt['exam']): SubjectStanding[] {
  const agg: Record<string, { attempted: number; correct: number }> = {};
  history.filter((h) => h.exam === exam).forEach((h) => Object.entries(h.subjects).forEach(([s, v]) => {
    const a = (agg[s] ||= { attempted: 0, correct: 0 }); a.attempted += v.attempted; a.correct += v.correct;
  }));
  return Object.entries(agg).map(([subject, v]) => ({ subject, ...v, accuracy: v.attempted ? v.correct / v.attempted : 0 }))
    .sort((a, b) => a.accuracy - b.accuracy);
}

const FOLLOW_UP_SIZE = 50;
const RETEST_SLOTS = 10;

/** Shuffle with a seed so a paper rebuilt for resume keeps the same order. */
function seeded<T>(xs: T[], seed: number): T[] {
  const a = xs.slice(); let s = seed || 1;
  for (let i = a.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export interface FollowUpPlan { exam: PaperAttempt['exam']; weights: { subject: string; slots: number; accuracy: number }[]; retest: number }

/** Plans slots per subject from demonstrated accuracy (subjects with 3+ answers); weaker subjects get more. */
export function planFollowUp(history: PaperAttempt[], exam: PaperAttempt['exam']): FollowUpPlan | null {
  const standings = subjectStandings(history, exam).filter((s) => s.attempted >= 3);
  if (!standings.length) return null;
  const missed = new Set(history.filter((h) => h.exam === exam).flatMap((h) => h.missedPyqIds));
  const retest = Math.min(RETEST_SLOTS, missed.size);
  const fresh = FOLLOW_UP_SIZE - retest;
  const need = standings.map((s) => ({ ...s, w: 1.15 - s.accuracy })); // a strong subject still gets a few
  const total = need.reduce((t, s) => t + s.w, 0);
  let left = fresh;
  const weights = need.map((s, i) => {
    const slots = i === need.length - 1 ? left : Math.max(1, Math.round((s.w / total) * fresh));
    left -= slots; return { subject: s.subject, slots: Math.max(0, slots), accuracy: s.accuracy };
  });
  return { exam, weights, retest };
}

/** Builds the generated follow-up paper from verified PYQs the learner has not seen in a Time Machine paper. */
export async function buildFollowUpPaper(exam: PaperAttempt['exam'], seed = Date.now()): Promise<MockPaper | null> {
  const history = await getHistory();
  const plan = planFollowUp(history, exam);
  if (!plan) return null;
  const seen = new Set(history.flatMap((h) => h.seenPyqIds));
  const missed = [...new Set(history.filter((h) => h.exam === exam).flatMap((h) => h.missedPyqIds))];
  const pattern = TIME_MACHINE_PATTERNS.find((p) => p.exam === exam)!;

  const picked: any[] = [];
  for (const w of plan.weights) {
    if (!w.slots) continue;
    const { data } = await supabase.from('pyq_verified_clean')
      .select('id,source_id,year,question_number,question_text,options,answer_text,subject,topic,nullified,accepted_answers,answer_source,images')
      .eq('exam', exam).eq('subject', w.subject).order('year', { ascending: false }).limit(400);
    const pool = (data || []).filter((r: any) => !WITHHELD_SOURCES[r.source_id] && !seen.has(r.id));
    const rows = PyqService.normalizeRows(pool);
    const qs = toTimeMachineQuestions(rows, pattern.nullifiedRule).map((q) => ({ ...q, sectionId: 'fresh', tm: { ...q.tm, exam, year: (pool.find((r: any) => r.id === q.tm.pyqId) as any)?.year } }));
    picked.push(...seeded(qs, seed + picked.length).slice(0, w.slots));
  }
  if (plan.retest && missed.length) {
    const { data } = await supabase.from('pyq_verified_clean')
      .select('id,source_id,year,question_number,question_text,options,answer_text,subject,topic,nullified,accepted_answers,answer_source,images')
      .in('id', seeded(missed, seed).slice(0, plan.retest));
    const rows = PyqService.normalizeRows((data || []).filter((r: any) => !WITHHELD_SOURCES[r.source_id]));
    picked.push(...toTimeMachineQuestions(rows, pattern.nullifiedRule).map((q) => ({ ...q, sectionId: 'retest', tm: { ...q.tm, exam } })));
  }
  if (picked.length < 20) return null;
  const fresh = picked.filter((q) => q.sectionId === 'fresh'); const retest = picked.filter((q) => q.sectionId === 'retest');
  // Time scaled from the exam's own pace (official minutes per question), rounded up to 5 minutes.
  const minutes = Math.max(10, Math.ceil(((pattern.durationMin / pattern.officialCount) * picked.length) / 5) * 5);
  return assembleFromSnapshot([...fresh, ...retest] as any, {
    examId: 'follow-up',
    name: `Your next ${exam} practice paper (generated)`,
    marks_per_question: pattern.marksPerQuestion,
    negative_mark: pattern.negativeMark,
    duration_min: minutes,
    sections: [
      { id: 'fresh', name: 'Weak subjects · real PYQs you have not sat', count: fresh.length, pools: [] },
      ...(retest.length ? [{ id: 'retest', name: 'Your earlier misses', count: retest.length, pools: [] }] : []),
    ],
  });
}
