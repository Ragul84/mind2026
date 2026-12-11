/**
 * Productize existing PYQ analytics views — no predictions.
 * Wording: "Frequently tested historically" / High|Medium|Low.
 */

import genome from '../assets/data/exam-genome.json';

export type PyqFrequencyBand = 'high' | 'medium' | 'low' | 'unknown';

export interface PyqTopicInsight {
  exam: string;
  subject: string;
  topic: string;
  question_count: number;
  years: number[];
  heat_score: number;
  band: PyqFrequencyBand;
  label: string; // safe copy
}

function bandFromHeat(heat: number, p33: number, p66: number): PyqFrequencyBand {
  if (heat <= 0) return 'unknown';
  if (heat >= p66) return 'high';
  if (heat >= p33) return 'medium';
  return 'low';
}

function labelFor(band: PyqFrequencyBand, count: number): string {
  if (band === 'high') return `High PYQ frequency · Matches ${count} official-key questions · Frequently tested historically.`;
  if (band === 'medium') return `Medium PYQ frequency · Matches ${count} official-key questions · Appears regularly.`;
  if (band === 'low') return `Low PYQ frequency · Matches ${count} official-key questions.`;
  return 'PYQ frequency unknown for this topic.';
}

export const PyqInsightsService = {
  /**
   * Topic frequency from the shipped official-key analysis (assets/data/exam-genome.json, the same numbers
   * mindgains.ai shows). The live pyq_topic_frequency view timed out (it aggregates all of pyq_questions through
   * is_verified_pyq_source() per request) and its get_topic_heatmap fallback is not readable by app users,
   * so every call used to wait for a timeout and return nothing.
   */
  async getTopicInsights(exam: string, subject?: string, limit = 40): Promise<PyqTopicInsight[]> {
    const e = (genome as any).exams.find((x: any) => String(x.exam).toLowerCase() === String(exam).toLowerCase());
    if (!e) return [];
    const subjWord = subject ? String(subject).toLowerCase().split(/[^a-z]+/).find((w) => w.length > 3) : undefined;
    const rows = e.topics
      .filter((t: any) => !subjWord || String(t.subject).toLowerCase().includes(subjWord) || subjWord.includes(String(t.subject).toLowerCase().slice(0, 5)))
      .map((t: any) => ({ exam: e.exam, subject: t.subject, topic: t.topic, question_count: t.count, years: t.years, heat_score: t.count }));
    return normalizeRows(e.exam, rows).slice(0, limit);
  },

  async getBandForTopic(exam: string, topic: string, subject?: string): Promise<PyqFrequencyBand> {
    const rows = await this.getTopicInsights(exam, subject, 200);
    const hit = rows.find((r) => r.topic.toLowerCase() === topic.toLowerCase());
    return hit?.band || 'unknown';
  },
};

function normalizeRows(exam: string, data: any[]): PyqTopicInsight[] {
  const heats = data.map((r) => Number(r.heat_score || 0)).sort((a, b) => a - b);
  const p33 = heats[Math.floor(heats.length * 0.33)] || 0;
  const p66 = heats[Math.floor(heats.length * 0.66)] || 0;
  return data.map((r) => {
    const count = Number(r.question_count || r.times_asked || 0);
    const heat = Number(r.heat_score || 0);
    const band = bandFromHeat(heat, p33, p66);
    // years_appeared in view is a COUNT; first_year/last_year are bounds.
    const years: number[] = Array.isArray(r.years)
      ? r.years.map(Number)
      : Array.isArray(r.recent_years)
        ? r.recent_years.map(Number)
        : [r.first_year, r.last_year].filter((y) => y != null).map(Number);
    return {
      exam: r.exam || exam,
      subject: r.subject || 'Unknown',
      topic: r.topic || 'Unclassified',
      question_count: count,
      years,
      heat_score: heat,
      band,
      label: labelFor(band, count),
    };
  });
}
