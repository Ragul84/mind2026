import type { ExplicitConfidence, MistakeCategory, MistakeSource } from './learnerIntelligenceTypes';

export interface MistakeSignalInput {
  result: 'correct' | 'incorrect' | 'skipped';
  explicitConfidence?: ExplicitConfidence | null;
  learnerCategory?: MistakeCategory | null;
  timedOut?: boolean;
  repeatedWrongCount?: number;
  responseMs?: number | null;
  comparisonMedianMs?: number | null;
}

export interface MistakeSignal {
  category: MistakeCategory;
  source: MistakeSource;
  confidence: number;
  signalType: 'MISTAKE' | 'HIGH_CONFIDENCE_ERROR' | 'POSSIBLE_REPEAT_CONFUSION';
  displayLanguage: string;
}

export function classifyMistakeSignal(input: MistakeSignalInput): MistakeSignal | null {
  if (input.result !== 'incorrect') return null;
  if (input.learnerCategory) {
    return { category: input.learnerCategory, source: 'learner_selected', confidence: 1, signalType: input.explicitConfidence === 'sure' ? 'HIGH_CONFIDENCE_ERROR' : 'MISTAKE', displayLanguage: `You marked this as ${input.learnerCategory.toLowerCase().replace(/_/g, ' ')}.` };
  }
  if (input.explicitConfidence === 'guess') {
    return { category: 'GUESS', source: 'deterministic', confidence: 1, signalType: 'MISTAKE', displayLanguage: 'You marked this answer as a guess.' };
  }
  if (input.explicitConfidence === 'sure') {
    return { category: 'UNKNOWN', source: 'deterministic', confidence: 1, signalType: 'HIGH_CONFIDENCE_ERROR', displayLanguage: 'A confidently selected answer was incorrect; review the underlying distinction.' };
  }
  if ((input.repeatedWrongCount || 0) >= 2) {
    return { category: 'CONCEPT_CONFUSION', source: 'rule_based', confidence: 0.7, signalType: 'POSSIBLE_REPEAT_CONFUSION', displayLanguage: 'Likely concept confusion based on repeated misses.' };
  }
  if (input.timedOut) {
    return { category: 'TIME_PRESSURE', source: 'rule_based', confidence: 0.6, signalType: 'MISTAKE', displayLanguage: 'Time pressure may have contributed.' };
  }
  // Speed alone is deliberately not interpreted as confidence or carelessness.
  return { category: 'UNKNOWN', source: 'deterministic', confidence: 1, signalType: 'MISTAKE', displayLanguage: 'This answer was missed; the reason is not established.' };
}

