/**
 * Question DNA: what sits behind one verified PYQ. Every field comes from data we can show evidence for:
 * - subject / topic: the PYQ row's own tags.
 * - historical frequency: the shipped official-key topic analysis (same numbers as mindgains.ai).
 * - related PYQs: verified PYQs with the same topic tag that also share at least two distinctive words with
 *   this question (topic tags are broad syllabus units, so the tag alone does not make questions related).
 * - learner mastery: the learner's own answer history for that topic (5+ answers), never estimated.
 * - textbook source: only from a reviewed mapping; until one exists this stays empty.
 */
import { supabase } from './supabaseService';
import { PyqInsightsService, PyqTopicInsight } from './pyqInsightsService';
import { TopicStrengthService, TopicStrengthRow } from './topicStrengthService';
import { WITHHELD_SOURCES } from './pyqService';
import verifiedRefs from '../assets/data/pyq-textbook-refs.json';

export interface RelatedPyq { id: string; exam: string; year: number; question_text: string }
export interface TextbookRef { board: string; class_level: number; book?: string; chapter: string; evidence?: string; reviewed: string }
export interface QuestionDna {
  id: string;
  exam: string;
  year: number;
  subject: string | null;
  topic: string | null;
  frequency: PyqTopicInsight | null;
  related: RelatedPyq[];
  mastery: TopicStrengthRow | null;
  textbook: TextbookRef | null;
}

const lc = (s?: string | null) => String(s || '').toLowerCase();
const COMMON = new Set('which following statement statements correct incorrect given above below select answer using code codes consider only both neither none with from that this these those were have been their there about other most more many some each pairs pair matched match list among india indian'.split(' '));
/** Words of 5+ letters that are not question boilerplate. */
const distinctive = (t?: string | null) => [...new Set((lc(t).match(/[a-z]{5,}/g) || []).filter((w) => !COMMON.has(w)))];
/** Genome topic for a PYQ topic tag: every significant word of the genome topic must appear in the tag. */
function genomeMatch(tag: string | null, rows: PyqTopicInsight[]): PyqTopicInsight | null {
  if (!tag) return null;
  return rows.find((r) => {
    const words = lc(r.topic).replace(/&|\band\b/g, ' ').split(/\s+/).filter((w) => w.length > 3);
    return words.length > 0 && words.every((w) => lc(tag).includes(w));
  }) ?? null;
}

export async function loadQuestionDna(pyqId: string): Promise<QuestionDna | null> {
  const { data: row, error } = await supabase.from('pyq_verified_clean')
    .select('id,source_id,exam,year,subject,topic,question_text').eq('id', pyqId).maybeSingle();
  if (error || !row || WITHHELD_SOURCES[row.source_id]) return null;

  const [freqRows, related, strength] = await Promise.all([
    PyqInsightsService.getTopicInsights(row.exam, undefined, 200),
    row.topic
      ? supabase.from('pyq_verified_clean').select('id,source_id,exam,year,question_text')
          .eq('topic', row.topic).neq('id', row.id).order('year', { ascending: false }).limit(300)
          .then(({ data }) => {
            const mine = distinctive(row.question_text);
            return (data || [])
              .filter((r: any) => !WITHHELD_SOURCES[r.source_id])
              .map((r: any) => ({ r, shared: distinctive(r.question_text).filter((w) => mine.includes(w)).length }))
              .filter((x) => x.shared >= 2)
              .sort((a, b) => b.shared - a.shared || b.r.year - a.r.year)
              .slice(0, 5).map((x) => x.r as RelatedPyq);
          })
      : Promise.resolve([] as RelatedPyq[]),
    TopicStrengthService.computeForUser(row.exam, 200).catch(() => [] as TopicStrengthRow[]),
  ]);

  const mastery = row.topic ? strength.find((s) => s.n >= 5 && lc(s.topic) === lc(row.topic)) ?? null : null;
  const textbook = ((verifiedRefs as any).refs || {})[row.id] ?? null;
  return { id: row.id, exam: row.exam, year: Number(row.year), subject: row.subject, topic: row.topic, frequency: genomeMatch(row.topic, freqRows), related, mastery, textbook };
}
