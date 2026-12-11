/** Fail-closed editorial validation for publishing a Test Series version. */

import { distributionTargets } from './testBlueprintEngine';
import type { FrozenQuestion, MarkingRules, TestBlueprintDef } from './testSeriesTypes';

export interface PublishValidationInput {
  creationMode: 'frozen' | 'blueprint';
  questionCount: number;
  durationMin: number;
  marking: MarkingRules;
  questions?: FrozenQuestion[];
  blueprint?: TestBlueprintDef | null;
  requireExplanations?: boolean;
  minQaStatus?: string;
  duplicateFamilyLimit?: number;
  quarantinedIds?: Set<string>;
}

export interface PublishValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  metrics: Record<string, unknown>;
}

const QA_RANK: Record<string, number> = {
  quarantined: 0,
  rejected: 0,
  draft: 0,
  legacy_unverified: 1,
  validated: 2,
  verified: 3,
  gold: 4,
};

const norm = (value: unknown) => String(value || '').trim().toLowerCase();
const family = (q: FrozenQuestion) => q.familyKey
  ? norm(q.familyKey)
  : norm(q.question).replace(/\d+/g, '#').replace(/\s+/g, ' ').slice(0, 80);

function checkDistribution(
  name: string,
  distribution: Record<string, number> | undefined,
  questions: FrozenQuestion[],
  read: (question: FrozenQuestion) => unknown,
  total: number,
  errors: string[],
) {
  const target = distributionTargets(distribution, total);
  for (const [key, required] of Object.entries(target)) {
    const actual = questions.filter((q) => norm(read(q)) === key).length;
    if (actual !== required) errors.push(`${name}.${key}: expected ${required}, got ${actual}`);
  }
}

export function validateForPublish(input: PublishValidationInput): PublishValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const questions = input.questions || [];
  if (!Number.isInteger(input.questionCount) || input.questionCount < 1) errors.push('question_count must be a positive integer');
  if (!Number.isFinite(input.durationMin) || input.durationMin < 1) errors.push('duration_min must be at least 1');
  if (!input.marking || !Number.isFinite(input.marking.marks_per_question) || input.marking.marks_per_question <= 0) {
    errors.push('marking_rules.marks_per_question must be positive');
  }
  if (!Number.isFinite(input.marking?.negative_mark) || input.marking.negative_mark < 0) errors.push('negative_mark cannot be negative');
  const expectedMax = input.questionCount * Number(input.marking?.marks_per_question || 0);
  if (Math.abs(Number(input.marking?.max_marks || 0) - expectedMax) > 0.001) {
    errors.push(`max_marks must equal question_count x marks_per_question (${expectedMax})`);
  }

  const sections = input.marking?.sections || [];
  if (sections.length) {
    const ids = sections.map((section) => norm(section.id));
    if (ids.some((id) => !id) || new Set(ids).size !== ids.length) errors.push('sections require unique non-empty IDs');
    const sum = sections.reduce((count, section) => count + Number(section.count || 0), 0);
    if (sum !== input.questionCount) errors.push(`sections count sum ${sum} != question_count ${input.questionCount}`);
    if (input.marking.sectional_timing) {
      const timed = sections.reduce((minutes, section) => minutes + Number(section.durationMin || 0), 0);
      if (sections.some((section) => !section.durationMin || section.durationMin <= 0)) {
        errors.push('every section needs a positive durationMin when sectional timing is enabled');
      } else if (timed !== input.durationMin) {
        errors.push(`section duration sum ${timed} != duration_min ${input.durationMin}`);
      }
    }
  } else if (input.marking?.sectional_timing) {
    errors.push('sectional timing requires sections');
  }

  if (input.creationMode === 'blueprint') {
    if (!input.blueprint) errors.push('blueprint mode requires a blueprint definition');
    if (input.blueprint && input.blueprint.question_count !== input.questionCount) {
      errors.push('test.question_count differs from blueprint.question_count');
    }
    return { ok: errors.length === 0, errors: [...new Set(errors)], warnings, metrics: { questionCount: 0 } };
  }

  if (questions.length !== input.questionCount) errors.push(`frozen paper size ${questions.length} != required ${input.questionCount}`);
  const ids = questions.map((q) => q.id).filter(Boolean);
  if (ids.length !== questions.length) errors.push('every frozen question needs a stable ID');
  if (new Set(ids).size !== ids.length) errors.push('duplicate stable question IDs in frozen paper');

  const minimumQa = norm(input.minQaStatus || input.blueprint?.min_qa_status || 'legacy_unverified');
  const requireExplanation = Boolean(input.requireExplanations || input.blueprint?.provenance_requirements?.require_explanations);
  const requireVerifiedSource = Boolean(input.blueprint?.provenance_requirements?.require_verified_source);
  const allowedSourceTypes = (input.blueprint?.provenance_requirements?.allowed_source_types || []).map(norm);
  const sectionIds = new Set(sections.map((section) => norm(section.id)));
  let explanationCount = 0;
  let verifiedSourceCount = 0;

  for (const q of questions) {
    const id = q.id || '<missing-id>';
    if (!q.question?.trim()) errors.push(`missing stem for ${id}`);
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.some((option) => !String(option).trim())) {
      errors.push(`invalid options for ${id}`);
    }
    if (!Number.isInteger(q.answer_index) || q.answer_index < 0 || q.answer_index >= (q.options?.length || 0)) {
      errors.push(`invalid answer_index for ${id}`);
    }
    if (input.quarantinedIds?.has(id) || ['quarantined', 'rejected'].includes(norm(q.trust_status))) {
      errors.push(`quarantined/rejected question ${id}`);
    }
    if ((QA_RANK[norm(q.trust_status || 'legacy_unverified')] || 0) < (QA_RANK[minimumQa] || 1)) {
      errors.push(`QA status below ${minimumQa} for ${id}`);
    }
    const hasExplanation = Boolean(q.explanation || q.explanation_why);
    if (hasExplanation) explanationCount += 1;
    if (requireExplanation && !hasExplanation) errors.push(`missing explanation for ${id}`);
    const sourceVerified = ['verified', 'gold'].includes(norm(q.trust_status)) || norm(q.source_tier) === 'verified';
    const hasSource = Boolean(q.textbook_citation || q.source_refs?.length || q.source_type);
    if (sourceVerified && hasSource) verifiedSourceCount += 1;
    if (requireVerifiedSource && !(sourceVerified && hasSource)) errors.push(`missing verified provenance for ${id}`);
    if (allowedSourceTypes.length && !allowedSourceTypes.includes(norm(q.source_type))) errors.push(`disallowed source type for ${id}`);
    if (sections.length && !sectionIds.has(norm(q.sectionId))) errors.push(`unknown section ${q.sectionId || '<missing>'} for ${id}`);
  }

  const familyLimit = input.duplicateFamilyLimit ?? input.blueprint?.duplicate_family_limit ?? 2;
  const families = new Map<string, number>();
  for (const q of questions) families.set(family(q), (families.get(family(q)) || 0) + 1);
  for (const [key, count] of families) {
    if (key && count > familyLimit) errors.push(`duplicate family concentration ${count} > ${familyLimit}: ${key.slice(0, 32)}`);
  }

  const bp = input.blueprint;
  if (bp) {
    checkDistribution('subject', bp.subject_distribution, questions, (q) => q.subject, input.questionCount, errors);
    checkDistribution('topic', bp.topic_distribution, questions, (q) => q.topic, input.questionCount, errors);
    checkDistribution('difficulty', bp.difficulty_distribution, questions, (q) => q.difficulty || 'medium', input.questionCount, errors);
    checkDistribution('format', bp.format_distribution, questions, (q) => q.format || q.question_type || 'mcq', input.questionCount, errors);
    if (bp.pyq_inspired_share != null) {
      const expected = Math.round(bp.pyq_inspired_share * input.questionCount);
      const actual = questions.filter((q) => norm(q.source_type).includes('pyq') || q.is_pyq === true).length;
      if (actual !== expected) errors.push(`pyq share: expected ${expected}, got ${actual}`);
    }
    if (bp.current_affairs_share != null) {
      const expected = Math.round(bp.current_affairs_share * input.questionCount);
      const actual = questions.filter((q) => norm(q.source_type).includes('current') || q.is_current_affairs === true).length;
      if (actual !== expected) errors.push(`current-affairs share: expected ${expected}, got ${actual}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
    metrics: {
      questionCount: questions.length,
      uniqueQuestionCount: new Set(ids).size,
      explanationCoverage: questions.length ? explanationCount / questions.length : 0,
      verifiedSourceCoverage: questions.length ? verifiedSourceCount / questions.length : 0,
    },
  };
}
