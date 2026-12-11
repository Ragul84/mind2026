'use strict';

const { subjectDistributionForExam, bandScoreBoost } = require('./pyq-mock-quotas.cjs');

const QA_RANK = { quarantined: 0, rejected: 0, draft: 0, legacy_unverified: 1, validated: 2, verified: 3, gold: 4 };
const norm = (value) => String(value || '').trim().toLowerCase();
const familyOf = (q) => q.familyKey ? norm(q.familyKey) : norm(q.question).replace(/\d+/g, '#').replace(/\s+/g, ' ').slice(0, 80);
const isPyq = (q) => q.is_pyq === true || /(^|[_ -])pyq($|[_ -])/.test(norm(q.source_type));
const isCurrent = (q) => q.is_current_affairs === true || norm(q.source_type).includes('current');
const verifiedSource = (q) => (['verified', 'gold'].includes(norm(q.trust_status)) || norm(q.source_tier) === 'verified') && !!(q.textbook_citation || q.source_refs?.length || q.source_type);

function distributionTargets(distribution, total) {
  if (!distribution || !Object.keys(distribution).length || total <= 0) return {};
  const rows = Object.entries(distribution).filter(([, value]) => Number.isFinite(value) && value >= 0);
  const fractional = rows.every(([, value]) => value <= 1) && rows.reduce((sum, [, value]) => sum + value, 0) <= 1.001;
  if (!fractional) return Object.fromEntries(rows.map(([key, value]) => [norm(key), Math.max(0, Math.round(value))]));
  const raw = rows.map(([key, value]) => ({ key: norm(key), raw: value * total }));
  const target = Object.fromEntries(raw.map((row) => [row.key, Math.floor(row.raw)]));
  let remaining = Math.min(total, Math.round(rows.reduce((sum, [, value]) => sum + value, 0) * total)) - Object.values(target).reduce((sum, value) => sum + value, 0);
  raw.sort((a, b) => (b.raw - Math.floor(b.raw)) - (a.raw - Math.floor(a.raw)));
  for (const row of raw) { if (remaining <= 0) break; target[row.key]++; remaining--; }
  return target;
}

function metric(q, dimension) {
  if (dimension === 'subject') return norm(q.subject);
  if (dimension === 'topic') return norm(q.topic);
  if (dimension === 'difficulty') return norm(q.difficulty || 'medium');
  return norm(q.format || q.question_type || 'mcq');
}

function eligible(q, bp, excludedIds, excludedFamilies) {
  if (!q.id || excludedIds.has(q.id) || !q.question || !Array.isArray(q.options) || q.options.length < 2) return false;
  if (!Number.isInteger(q.answer_index) || q.answer_index < 0 || q.answer_index >= q.options.length) return false;
  if ((QA_RANK[norm(q.trust_status || 'legacy_unverified')] || 0) < (QA_RANK[norm(bp.min_qa_status || 'legacy_unverified')] || 1)) return false;
  if (excludedFamilies.has(familyOf(q))) return false;
  if ((bp.exclusion_rules?.source_types || []).map(norm).includes(norm(q.source_type))) return false;
  if (bp.provenance_requirements?.require_explanations && !(q.explanation || q.explanation_why)) return false;
  if (bp.provenance_requirements?.require_verified_source && !verifiedSource(q)) return false;
  const allowed = (bp.provenance_requirements?.allowed_source_types || []).map(norm);
  return !allowed.length || allowed.includes(norm(q.source_type));
}

function assembleFromBlueprint(opts) {
  const bp = opts.blueprint;
  const rng = opts.rng || Math.random;
  const excludedIds = new Set([...(opts.excludeIds || []), ...(bp.exclusion_rules?.question_ids || [])]);
  const excludedFamilies = new Set((bp.exclusion_rules?.family_keys || []).map(norm));
  const used = new Set();
  const families = new Map();
  const dimensions = ['subject', 'topic', 'difficulty', 'format'];
  const configuredCurrentShare = bp.current_affairs_share ?? bp.static_vs_current?.current ?? bp.static_vs_current?.current_affairs;
  const target = {
    subject: distributionTargets(
      bp.subject_distribution && Object.keys(bp.subject_distribution).length
        ? bp.subject_distribution
        : (subjectDistributionForExam(bp.exam || opts.exam) || bp.subject_distribution),
      bp.question_count
    ),
    topic: distributionTargets(bp.topic_distribution, bp.question_count),
    difficulty: distributionTargets(bp.difficulty_distribution, bp.question_count),
    format: distributionTargets(bp.format_distribution, bp.question_count),
    share: {
      ...(bp.pyq_inspired_share == null ? {} : { pyq: Math.round(bp.pyq_inspired_share * bp.question_count) }),
      ...(configuredCurrentShare == null ? {} : { current: Math.round(configuredCurrentShare * bp.question_count) }),
    },
  };
  const actual = { subject: {}, topic: {}, difficulty: {}, format: {}, share: { pyq: 0, current: 0 } };
  const selected = [], sectionsOut = [], warnings = [];
  const sections = bp.sections?.length ? bp.sections : [{ id: 'main', name: 'Main', count: bp.question_count, pools: Object.keys(opts.pools) }];
  const score = (q) => {
    let value = 0;
    for (const d of dimensions) {
      const key = metric(q, d), wanted = target[d][key];
      if (wanted != null) value += wanted - (actual[d][key] || 0) > 0 ? 100 : -25;
    }
    if (isPyq(q) && target.share.pyq != null) value += actual.share.pyq < target.share.pyq ? 70 : -10;
    if (isCurrent(q) && target.share.current != null) value += actual.share.current < target.share.current ? 70 : -10;
    if (bp.historical_weighting && opts.pyqHeat) value += Math.min(30, opts.pyqHeat[norm(q.topic)] || 0);
    // Soft prefer real provenance when present — never invent citations.
    const provenanceBoost = verifiedSource(q) ? 45
      : (['verified', 'gold', 'validated'].includes(norm(q.trust_status)) ? 25 : 0)
      + ((q.textbook_citation || (Array.isArray(q.source_refs) && q.source_refs.length)) ? 20 : 0);
    value += provenanceBoost;
    value += bandScoreBoost(bp.exam || opts.exam || '', q.topic);
    return value;
  };
  const withinConfiguredCeilings = (q) => {
    for (const d of dimensions) {
      const configured = target[d]; if (!Object.keys(configured).length) continue;
      const key = metric(q, d), quota = configured[key];
      const exhaustive = Object.values(configured).reduce((sum, count) => sum + count, 0) === bp.question_count;
      if (exhaustive && quota == null) return false;
      if (quota != null && (actual[d][key] || 0) >= quota) return false;
    }
    if (isPyq(q) && target.share.pyq != null && actual.share.pyq >= target.share.pyq) return false;
    if (isCurrent(q) && target.share.current != null && actual.share.current >= target.share.current) return false;
    return true;
  };
  for (const section of sections) {
    const keys = section.pools?.length ? section.pools : Object.keys(opts.pools);
    let candidates = keys.flatMap((key) => opts.pools[key] || []).map((item) => ({ item, order: rng() })).sort((a, b) => a.order - b.order).map(({ item }) => item).filter((q) => eligible(q, bp, excludedIds, excludedFamilies));
    if (section.subject) candidates = candidates.filter((q) => metric(q, 'subject') === norm(section.subject) || metric(q, 'topic').includes(norm(section.subject)));
    const picked = [];
    while (picked.length < section.count) {
      const q = candidates.filter((item) => !used.has(item.id) && (families.get(familyOf(item)) || 0) < (bp.duplicate_family_limit || 2) && withinConfiguredCeilings(item)).sort((a, b) => score(b) - score(a))[0];
      if (!q) break;
      used.add(q.id); families.set(familyOf(q), (families.get(familyOf(q)) || 0) + 1);
      const item = { ...q, sectionId: section.id, subject: q.subject || section.subject || section.name };
      picked.push(item); selected.push(item);
      for (const d of dimensions) { const key = metric(item, d); actual[d][key] = (actual[d][key] || 0) + 1; }
      if (isPyq(item)) actual.share.pyq++; if (isCurrent(item)) actual.share.current++;
    }
    if (picked.length < section.count) warnings.push(`Section ${section.name} has ${picked.length}/${section.count} eligible questions.`);
    sectionsOut.push({ id: section.id, name: section.name, count: picked.length, questionIds: picked.map((q) => q.id) });
  }
  const violations = [];
  for (const [d, wanted] of Object.entries(target)) for (const [key, count] of Object.entries(wanted)) {
    const got = actual[d]?.[key] || 0; if (got !== count) violations.push(`${d}.${key}: expected ${count}, got ${got}`);
  }
  const shortfall = Math.max(0, bp.question_count - selected.length);
  if (shortfall) violations.unshift(`paper size: expected ${bp.question_count}, got ${selected.length}`);
  const totalTargets = Object.values(target).flatMap(Object.values).reduce((sum, value) => sum + value, 0);
  const totalError = Object.entries(target).reduce((sum, [d, wanted]) => sum + Object.entries(wanted).reduce((n, [key, count]) => n + Math.abs(count - (actual[d]?.[key] || 0)), 0), 0);
  const fidelity = totalTargets ? Math.max(0, Math.round((1 - totalError / totalTargets) * 100)) : (shortfall ? 0 : 100);
  return { questions: selected.slice(0, bp.question_count), sections: sectionsOut, warnings: [...new Set([...warnings, ...violations])], shortfall, constraintReport: { target, actual, violations, fidelity } };
}

module.exports = { assembleFromBlueprint, distributionTargets };
