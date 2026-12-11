import type { ConceptMappingStatus, LearningNodeKind } from './learnerIntelligenceTypes';

const ALIASES: Record<string, string> = {
  'fundamental-right': 'fundamental-rights',
  'fundamental-rights': 'fundamental-rights',
  'fundamental-rights-indian-constitution': 'fundamental-rights',
  'constitutional-remedy': 'constitutional-remedies',
  'constitutional-remedies': 'constitutional-remedies',
  'article-32': 'article-32-constitutional-remedies',
  'art-32': 'article-32-constitutional-remedies',
  'right-to-constitutional-remedies': 'article-32-constitutional-remedies',
};

export function normalizeLearningKey(value: unknown): string {
  const normalized = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-');
  return ALIASES[normalized] || normalized;
}

export function stableLearningNodeKey(input: {
  kind: LearningNodeKind;
  name: string;
  parentKey?: string | null;
}): string {
  const leaf = normalizeLearningKey(input.name);
  const parent = input.parentKey ? normalizeLearningKey(input.parentKey) : '';
  if (!leaf) throw new Error('Learning node name is required');
  return [input.kind, parent, leaf].filter(Boolean).join(':');
}

export function mappingCanDriveMastery(status: ConceptMappingStatus, confidence: number): boolean {
  if (status === 'verified') return true;
  return status === 'inferred' && Number.isFinite(confidence) && confidence >= 0.75;
}

export function mappingCanAutoRecover(status: ConceptMappingStatus, confidence: number): boolean {
  return status === 'verified' && Number.isFinite(confidence) && confidence >= 0.9;
}

