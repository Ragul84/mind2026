'use strict';
const { distributionTargets } = require('./test-blueprint-engine.cjs');
const QA_RANK = { quarantined: 0, rejected: 0, draft: 0, legacy_unverified: 1, validated: 2, verified: 3, gold: 4 };
const norm = (value) => String(value || '').trim().toLowerCase();
const family = (q) => q.familyKey ? norm(q.familyKey) : norm(q.question).replace(/\d+/g, '#').replace(/\s+/g, ' ').slice(0, 80);

function validateForPublish(input) {
  const errors = [], warnings = [], qs = input.questions || [];
  if (!Number.isInteger(input.questionCount) || input.questionCount < 1) errors.push('question_count must be a positive integer');
  if (!Number.isFinite(input.durationMin) || input.durationMin < 1) errors.push('duration_min must be at least 1');
  if (!input.marking || !Number.isFinite(input.marking.marks_per_question) || input.marking.marks_per_question <= 0) errors.push('marking_rules.marks_per_question must be positive');
  if (!Number.isFinite(input.marking?.negative_mark) || input.marking.negative_mark < 0) errors.push('negative_mark cannot be negative');
  const expectedMax = input.questionCount * Number(input.marking?.marks_per_question || 0);
  if (Math.abs(Number(input.marking?.max_marks || 0) - expectedMax) > 0.001) errors.push(`max_marks must equal question_count x marks_per_question (${expectedMax})`);
  const sections = input.marking?.sections || [];
  if (sections.length) {
    if (new Set(sections.map((s) => norm(s.id))).size !== sections.length) errors.push('sections require unique non-empty IDs');
    const sum = sections.reduce((n, s) => n + Number(s.count || 0), 0); if (sum !== input.questionCount) errors.push(`sections count sum ${sum} != question_count ${input.questionCount}`);
    if (input.marking.sectional_timing) {
      if (sections.some((s) => !s.durationMin || s.durationMin <= 0)) errors.push('every section needs a positive durationMin when sectional timing is enabled');
      else if (sections.reduce((n, s) => n + s.durationMin, 0) !== input.durationMin) errors.push('section duration sum differs from duration_min');
    }
  } else if (input.marking?.sectional_timing) errors.push('sectional timing requires sections');
  if (input.creationMode === 'blueprint') {
    if (!input.blueprint) errors.push('blueprint mode requires a blueprint definition');
    if (input.blueprint && input.blueprint.question_count !== input.questionCount) errors.push('test.question_count differs from blueprint.question_count');
    return { ok: !errors.length, errors: [...new Set(errors)], warnings, metrics: { questionCount: 0 } };
  }
  if (qs.length !== input.questionCount) errors.push(`frozen paper size ${qs.length} != required ${input.questionCount}`);
  const ids = qs.map((q) => q.id).filter(Boolean);
  if (ids.length !== qs.length) errors.push('every frozen question needs a stable ID');
  if (new Set(ids).size !== ids.length) errors.push('duplicate stable question IDs in frozen paper');
  const minimum = norm(input.minQaStatus || input.blueprint?.min_qa_status || 'legacy_unverified');
  const requireExplanation = !!(input.requireExplanations || input.blueprint?.provenance_requirements?.require_explanations);
  const requireSource = !!input.blueprint?.provenance_requirements?.require_verified_source;
  const allowedSources = (input.blueprint?.provenance_requirements?.allowed_source_types || []).map(norm);
  const sectionIds = new Set(sections.map((s) => norm(s.id)));
  let explanationCount = 0, verifiedSourceCount = 0;
  for (const q of qs) {
    const id = q.id || '<missing-id>';
    if (!q.question?.trim()) errors.push(`missing stem for ${id}`);
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.some((o) => !String(o).trim())) errors.push(`invalid options for ${id}`);
    if (!Number.isInteger(q.answer_index) || q.answer_index < 0 || q.answer_index >= (q.options?.length || 0)) errors.push(`invalid answer_index for ${id}`);
    if (input.quarantinedIds?.has(id) || ['quarantined','rejected'].includes(norm(q.trust_status))) errors.push(`quarantined/rejected question ${id}`);
    if ((QA_RANK[norm(q.trust_status || 'legacy_unverified')] || 0) < (QA_RANK[minimum] || 1)) errors.push(`QA status below ${minimum} for ${id}`);
    const hasExplanation = !!(q.explanation || q.explanation_why); if (hasExplanation) explanationCount++;
    if (requireExplanation && !hasExplanation) errors.push(`missing explanation for ${id}`);
    const sourceVerified = ['verified','gold'].includes(norm(q.trust_status)) || norm(q.source_tier) === 'verified';
    const hasSource = !!(q.textbook_citation || q.source_refs?.length || q.source_type); if (sourceVerified && hasSource) verifiedSourceCount++;
    if (requireSource && !(sourceVerified && hasSource)) errors.push(`missing verified provenance for ${id}`);
    if (allowedSources.length && !allowedSources.includes(norm(q.source_type))) errors.push(`disallowed source type for ${id}`);
    if (sections.length && !sectionIds.has(norm(q.sectionId))) errors.push(`unknown section ${q.sectionId || '<missing>'} for ${id}`);
  }
  const famLimit = input.duplicateFamilyLimit ?? input.blueprint?.duplicate_family_limit ?? 2;
  const families = new Map(); for (const q of qs) families.set(family(q), (families.get(family(q)) || 0) + 1);
  for (const [key, count] of families) if (key && count > famLimit) errors.push(`duplicate family concentration ${count} > ${famLimit}`);
  const dimensions = [['subject','subject'],['topic','topic'],['difficulty','difficulty'],['format','format']];
  for (const [name, field] of dimensions) {
    const targets = distributionTargets(input.blueprint?.[`${name}_distribution`], input.questionCount);
    for (const [key, required] of Object.entries(targets)) {
      const actual = qs.filter((q) => norm(q[field] || (name === 'difficulty' ? 'medium' : name === 'format' ? q.question_type || 'mcq' : '')) === key).length;
      if (actual !== required) errors.push(`${name}.${key}: expected ${required}, got ${actual}`);
    }
  }
  return { ok: !errors.length, errors: [...new Set(errors)], warnings, metrics: { questionCount: qs.length, uniqueQuestionCount: new Set(ids).size, explanationCoverage: qs.length ? explanationCount/qs.length : 0, verifiedSourceCoverage: qs.length ? verifiedSourceCount/qs.length : 0 } };
}
module.exports = { validateForPublish };
