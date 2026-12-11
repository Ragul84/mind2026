/**
 * Editorial Test Blueprint engine.
 *
 * It never invents an exam distribution. Every quota comes from persisted
 * editorial configuration. Assembly is deterministic when a seeded RNG is
 * supplied and returns a measurable fidelity report instead of silently
 * pretending a short or off-blueprint paper is valid.
 */

import type { BlueprintSection, FrozenQuestion, TestBlueprintDef } from './testSeriesTypes';

export interface PoolQuestion extends FrozenQuestion {
  is_pyq?: boolean;
  is_current_affairs?: boolean;
}

export interface BlueprintAssembleOpts {
  blueprint: TestBlueprintDef;
  pools: Record<string, PoolQuestion[]>;
  excludeIds?: Set<string>;
  pyqHeat?: Record<string, number>;
  rng?: () => number;
}

export interface BlueprintConstraintReport {
  target: Record<string, Record<string, number>>;
  actual: Record<string, Record<string, number>>;
  violations: string[];
  fidelity: number;
}

export interface BlueprintAssembleResult {
  questions: FrozenQuestion[];
  sections: { id: string; name: string; count: number; questionIds: string[] }[];
  warnings: string[];
  shortfall: number;
  constraintReport: BlueprintConstraintReport;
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

function normalize(value: unknown): string {
  return String(value || '').trim().toLowerCase();
}

function familyOf(q: PoolQuestion): string {
  if (q.familyKey) return normalize(q.familyKey);
  return normalize(q.question).replace(/\d+/g, '#').replace(/\s+/g, ' ').slice(0, 80);
}

function isPyq(q: PoolQuestion): boolean {
  return q.is_pyq === true || /(^|[_ -])pyq($|[_ -])/.test(normalize(q.source_type));
}

function isCurrent(q: PoolQuestion): boolean {
  return q.is_current_affairs === true || normalize(q.source_type).includes('current');
}

function hasVerifiedSource(q: PoolQuestion): boolean {
  const verified = ['verified', 'gold'].includes(normalize(q.trust_status)) || normalize(q.source_tier) === 'verified';
  return verified && Boolean(q.textbook_citation || q.source_refs?.length || q.source_type);
}

/** Converts either fractional shares or absolute counts to exact integer quotas. */
export function distributionTargets(
  distribution: Record<string, number> | undefined,
  total: number,
): Record<string, number> {
  if (!distribution || !Object.keys(distribution).length || total <= 0) return {};
  const rows = Object.entries(distribution).filter(([, value]) => Number.isFinite(value) && value >= 0);
  if (!rows.length) return {};
  const fractional = rows.every(([, value]) => value <= 1) && rows.reduce((sum, [, value]) => sum + value, 0) <= 1.001;
  if (!fractional) {
    return Object.fromEntries(rows.map(([key, value]) => [normalize(key), Math.max(0, Math.round(value))]));
  }
  const raw = rows.map(([key, value]) => ({ key: normalize(key), raw: value * total }));
  const target = Object.fromEntries(raw.map((row) => [row.key, Math.floor(row.raw)]));
  let remaining = Math.min(total, Math.round(rows.reduce((sum, [, value]) => sum + value, 0) * total))
    - Object.values(target).reduce((sum, value) => sum + value, 0);
  raw.sort((a, b) => (b.raw - Math.floor(b.raw)) - (a.raw - Math.floor(a.raw)));
  for (const row of raw) {
    if (remaining <= 0) break;
    target[row.key] += 1;
    remaining -= 1;
  }
  return target;
}

function metric(q: PoolQuestion, dimension: string): string {
  if (dimension === 'subject') return normalize(q.subject);
  if (dimension === 'topic') return normalize(q.topic);
  if (dimension === 'difficulty') return normalize(q.difficulty || 'medium');
  return normalize(q.format || q.question_type || 'mcq');
}

function shuffled<T>(items: T[], rng: () => number): T[] {
  return items.map((item) => ({ item, order: rng() })).sort((a, b) => a.order - b.order).map(({ item }) => item);
}

function eligible(q: PoolQuestion, bp: TestBlueprintDef, excludedIds: Set<string>, excludedFamilies: Set<string>): boolean {
  if (!q.id || excludedIds.has(q.id)) return false;
  if (!q.question || !Array.isArray(q.options) || q.options.length < 2) return false;
  if (!Number.isInteger(q.answer_index) || q.answer_index < 0 || q.answer_index >= q.options.length) return false;
  if ((QA_RANK[normalize(q.trust_status || 'legacy_unverified')] || 0) < (QA_RANK[normalize(bp.min_qa_status || 'legacy_unverified')] || 1)) return false;
  if (excludedFamilies.has(familyOf(q))) return false;
  const excludedSources = new Set((bp.exclusion_rules?.source_types || []).map(normalize));
  if (excludedSources.has(normalize(q.source_type))) return false;
  if (bp.provenance_requirements?.require_explanations && !(q.explanation || q.explanation_why)) return false;
  if (bp.provenance_requirements?.require_verified_source && !hasVerifiedSource(q)) return false;
  const allowed = bp.provenance_requirements?.allowed_source_types?.map(normalize) || [];
  if (allowed.length && !allowed.includes(normalize(q.source_type))) return false;
  return true;
}

export function assembleFromBlueprint(opts: BlueprintAssembleOpts): BlueprintAssembleResult {
  const bp = opts.blueprint;
  const rng = opts.rng || Math.random;
  const excludedIds = new Set([...(opts.excludeIds || []), ...(bp.exclusion_rules?.question_ids || [])]);
  const excludedFamilies = new Set((bp.exclusion_rules?.family_keys || []).map(normalize));
  const used = new Set<string>();
  const familyCounts = new Map<string, number>();
  const familyLimit = bp.duplicate_family_limit ?? 2;
  const dimensions = ['subject', 'topic', 'difficulty', 'format'] as const;
  const configuredCurrentShare = bp.current_affairs_share
    ?? bp.static_vs_current?.current
    ?? bp.static_vs_current?.current_affairs;
  const target: BlueprintConstraintReport['target'] = {
    subject: distributionTargets(bp.subject_distribution, bp.question_count),
    topic: distributionTargets(bp.topic_distribution, bp.question_count),
    difficulty: distributionTargets(bp.difficulty_distribution, bp.question_count),
    format: distributionTargets(bp.format_distribution, bp.question_count),
    share: {
      ...(bp.pyq_inspired_share == null ? {} : { pyq: Math.round(bp.pyq_inspired_share * bp.question_count) }),
      ...(configuredCurrentShare == null ? {} : { current: Math.round(configuredCurrentShare * bp.question_count) }),
    },
  };
  const actual: BlueprintConstraintReport['actual'] = {
    subject: {}, topic: {}, difficulty: {}, format: {}, share: { pyq: 0, current: 0 },
  };
  const warnings: string[] = [];
  const selected: FrozenQuestion[] = [];
  const sectionsOut: BlueprintAssembleResult['sections'] = [];
  const sections: BlueprintSection[] = bp.sections?.length
    ? bp.sections
    : [{ id: 'main', name: 'Main', count: bp.question_count, pools: Object.keys(opts.pools) }];

  const score = (q: PoolQuestion): number => {
    let value = 0;
    for (const dimension of dimensions) {
      const key = metric(q, dimension);
      const wanted = target[dimension][key];
      if (wanted == null) continue;
      const deficit = wanted - (actual[dimension][key] || 0);
      value += deficit > 0 ? 100 + deficit : -25;
    }
    if (isPyq(q) && target.share.pyq != null) value += actual.share.pyq < target.share.pyq ? 70 : -10;
    if (isCurrent(q) && target.share.current != null) value += actual.share.current < target.share.current ? 70 : -10;
    if (bp.historical_weighting && opts.pyqHeat) value += Math.min(30, opts.pyqHeat[normalize(q.topic)] || 0);
    return value;
  };

  const withinConfiguredCeilings = (q: PoolQuestion): boolean => {
    for (const dimension of dimensions) {
      const configured = target[dimension];
      if (!Object.keys(configured).length) continue;
      const key = metric(q, dimension);
      const quota = configured[key];
      const exhaustive = Object.values(configured).reduce((sum, count) => sum + count, 0) === bp.question_count;
      if (exhaustive && quota == null) return false;
      if (quota != null && (actual[dimension][key] || 0) >= quota) return false;
    }
    if (isPyq(q) && target.share.pyq != null && actual.share.pyq >= target.share.pyq) return false;
    if (isCurrent(q) && target.share.current != null && actual.share.current >= target.share.current) return false;
    return true;
  };

  for (const section of sections) {
    const poolKeys = section.pools?.length ? section.pools : Object.keys(opts.pools);
    let candidates = shuffled(poolKeys.flatMap((key) => opts.pools[key] || []), rng)
      .filter((q) => eligible(q, bp, excludedIds, excludedFamilies));
    if (section.subject) {
      const subject = normalize(section.subject);
      candidates = candidates.filter((q) => metric(q, 'subject') === subject || metric(q, 'topic').includes(subject));
    }
    const picked: FrozenQuestion[] = [];
    while (picked.length < section.count) {
      const candidate = candidates
        .filter((q) => !used.has(q.id) && (familyCounts.get(familyOf(q)) || 0) < familyLimit && withinConfiguredCeilings(q))
        .sort((a, b) => score(b) - score(a))[0];
      if (!candidate) break;
      used.add(candidate.id);
      familyCounts.set(familyOf(candidate), (familyCounts.get(familyOf(candidate)) || 0) + 1);
      const item = { ...candidate, sectionId: section.id, subject: candidate.subject || section.subject || section.name };
      picked.push(item);
      selected.push(item);
      for (const dimension of dimensions) {
        const key = metric(item, dimension);
        actual[dimension][key] = (actual[dimension][key] || 0) + 1;
      }
      if (isPyq(item)) actual.share.pyq += 1;
      if (isCurrent(item)) actual.share.current += 1;
    }
    if (picked.length < section.count) warnings.push(`Section ${section.name} has ${picked.length}/${section.count} eligible questions.`);
    sectionsOut.push({ id: section.id, name: section.name, count: picked.length, questionIds: picked.map((q) => q.id) });
  }

  const violations: string[] = [];
  for (const [dimension, wanted] of Object.entries(target)) {
    for (const [key, count] of Object.entries(wanted)) {
      const got = actual[dimension]?.[key] || 0;
      if (got !== count) violations.push(`${dimension}.${key}: expected ${count}, got ${got}`);
    }
  }
  const shortfall = Math.max(0, bp.question_count - selected.length);
  if (shortfall) violations.unshift(`paper size: expected ${bp.question_count}, got ${selected.length}`);
  const totalTargets = Object.values(target).flatMap(Object.values).reduce((sum, value) => sum + value, 0);
  const totalError = Object.entries(target).reduce((sum, [dimension, wanted]) => sum + Object.entries(wanted)
    .reduce((inner, [key, count]) => inner + Math.abs(count - (actual[dimension]?.[key] || 0)), 0), 0);
  const fidelity = totalTargets ? Math.max(0, Math.round((1 - totalError / totalTargets) * 100)) : (shortfall ? 0 : 100);
  warnings.push(...violations);

  return {
    questions: selected.slice(0, bp.question_count),
    sections: sectionsOut,
    warnings: [...new Set(warnings)],
    shortfall,
    constraintReport: { target, actual, violations, fidelity },
  };
}

export function markingFromBlueprint(bp: TestBlueprintDef) {
  return {
    marks_per_question: bp.marks_per_question,
    negative_mark: bp.negative_mark,
    max_marks: bp.question_count * bp.marks_per_question,
    sectional_timing: Boolean(bp.sectional_timing),
    sections: bp.sections || [],
  };
}
