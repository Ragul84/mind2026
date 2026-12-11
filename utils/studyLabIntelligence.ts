import type { ProgressiveLearnerContext, ResolvedLearnerClaim } from './learnerEvidenceResolver';

export type StudyLabCandidateStatus = 'new_or_unknown' | 'needs_work' | 'likely_strong';
export interface StudyLabConceptCandidate { label: string; canonicalNodeId?: string | null; mappingStatus: 'verified' | 'inferred' | 'unresolved'; confidence: number }
export interface ResolvedStudyLabCandidate extends StudyLabConceptCandidate { status: StudyLabCandidateStatus; learnerClaim?: ResolvedLearnerClaim }

const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function resolveStudyLabCandidates(candidates: StudyLabConceptCandidate[], context: ProgressiveLearnerContext): ResolvedStudyLabCandidate[] {
  return candidates.slice(0, 20).map((candidate) => {
    const match = context.claims.find((claim) => (candidate.canonicalNodeId && claim.nodeId === candidate.canonicalNodeId) || [claim.concept, claim.topic, claim.subject].some((value) => value && key(value) === key(candidate.label)));
    if (!match || candidate.mappingStatus === 'unresolved' || candidate.confidence < 0.75) return { ...candidate, status: 'new_or_unknown' };
    const needsWork = ['WEAK', 'AT_RISK', 'DUE_FOR_REVIEW', 'LEARNING'].includes(String(match.state));
    const strong = ['PROFICIENT', 'MASTERED'].includes(String(match.state)) && match.evidenceTier >= 4;
    return { ...candidate, status: needsWork ? 'needs_work' : strong ? 'likely_strong' : 'new_or_unknown', learnerClaim: match };
  });
}

export function studyLabEvidenceWeight(mappingStatus: StudyLabConceptCandidate['mappingStatus'], trust: 'generated' | 'validated' | 'verified') {
  if (mappingStatus === 'verified' && trust === 'verified') return 1;
  if (mappingStatus !== 'unresolved' && trust === 'validated') return 0.45;
  return 0;
}

