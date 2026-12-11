import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabaseService';
import {
  type IntelligenceSurface,
  type ProgressiveLearnerContext,
  type ResolvedLearnerClaim,
  safeNeedsAttentionWording,
} from './learnerEvidenceResolver';
import { validateLearnerActions } from './learnerActionRegistry';
import { decideAdaptivePedagogy } from './adaptivePedagogyEngine';

const CACHE_PREFIX = 'phase4_progressive_context_v1:';
const CACHE_TTL_MS = 15 * 60_000;

const emptyToday = { questionsAttempted: 0, correct: 0, recoveriesCompleted: 0, lessonsCompleted: 0 };
const cacheKey = (userId: string, surface: IntelligenceSurface) => `${CACHE_PREFIX}${userId}:${surface}`;

function normalizeClaim(row: any): ResolvedLearnerClaim | null {
  const tier = Math.max(0, Math.min(5, Number(row?.evidence_tier ?? row?.evidenceTier) || 0)) as 0 | 1 | 2 | 3 | 4 | 5;
  const nodeId = String(row?.node_id || row?.nodeId || '').trim() || null;
  const claim: ResolvedLearnerClaim = {
    id: String(row?.id || `claim:${nodeId || tier}`),
    type: row?.type || (row?.state === 'DUE_FOR_REVIEW' ? 'due_review' : 'needs_attention'),
    subject: row?.subject || null,
    topic: row?.topic || null,
    concept: row?.concept || null,
    nodeId,
    state: row?.state || null,
    evidenceTier: tier,
    scope: row?.scope || (tier >= 5 ? 'longitudinal' : tier === 4 ? 'concept_verified' : tier === 3 ? 'concept_inferred' : tier === 2 ? 'topic' : tier === 1 ? 'subject' : 'cold_start'),
    confidence: Math.max(0, Math.min(1, Number(row?.confidence) || 0)),
    supportingEventIds: Array.isArray(row?.supporting_event_ids) ? row.supporting_event_ids.slice(0, 8).map(String) : [],
    wordingStrength: row?.wording_strength || (tier >= 5 ? 'longitudinal' : tier === 4 ? 'specific' : tier === 3 ? 'qualified' : tier >= 1 ? 'broad' : 'generic'),
    reason: String(row?.reason || ''),
    updatedAt: row?.updated_at || null,
    verifiedSource: row?.verified_source ? { label: String(row.verified_source.label || ''), objectId: String(row.verified_source.object_id || '') } : null,
  };
  if (!claim.reason) claim.reason = safeNeedsAttentionWording(claim);
  return claim;
}

async function readCache(userId: string, surface: IntelligenceSurface): Promise<ProgressiveLearnerContext | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(userId, surface));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.value || Date.now() - Number(parsed.savedAt || 0) > CACHE_TTL_MS) return null;
    return { ...parsed.value, source: 'cache' } as ProgressiveLearnerContext;
  } catch { return null; }
}

function normalizeContext(data: any, surface: IntelligenceSurface, source: 'live' | 'cold_start'): ProgressiveLearnerContext {
  const claims = (Array.isArray(data?.claims) ? data.claims : []).map(normalizeClaim).filter(Boolean) as ResolvedLearnerClaim[];
  const candidates = [data?.primary_action, ...(Array.isArray(data?.secondary_actions) ? data.secondary_actions : []), ...(Array.isArray(data?.unfinished) ? data.unfinished : [])]
    .filter(Boolean)
    .map((row: any) => ({
      id: row.id, type: row.type, title: row.title, reason: row.reason,
      estimatedMinutes: row.estimated_minutes ?? row.estimatedMinutes,
      evidenceTier: row.evidence_tier ?? row.evidenceTier,
      target: row.target || {},
    }));
  const actions = validateLearnerActions(candidates, 10);
  const primaryId = String(data?.primary_action?.id || '');
  const unfinishedIds = new Set((Array.isArray(data?.unfinished) ? data.unfinished : []).map((row: any) => String(row.id || '')));
  const primaryAction = actions.find((action) => action.id === primaryId) || actions[0] || null;
  const normalized: ProgressiveLearnerContext = {
    schemaVersion: 'progressive_learner_context_v1',
    generatedAt: String(data?.generated_at || new Date().toISOString()),
    surface,
    identity: {
      exam: data?.identity?.exam || null,
      curriculum: data?.identity?.curriculum || null,
      classLevel: data?.identity?.class_level == null ? null : Number(data.identity.class_level),
      language: data?.identity?.language || null,
      studyGoal: data?.identity?.study_goal || null,
      dailyTimeBudgetMinutes: data?.identity?.daily_time_budget_minutes == null ? null : Number(data.identity.daily_time_budget_minutes),
    },
    claims,
    primaryAction,
    secondaryActions: actions.filter((action) => action.id !== primaryAction?.id && !unfinishedIds.has(action.id)).slice(0, 3),
    unfinished: actions.filter((action) => unfinishedIds.has(action.id)).slice(0, 3),
    today: {
      questionsAttempted: Number(data?.today?.questions_attempted || 0),
      correct: Number(data?.today?.correct || 0),
      recoveriesCompleted: Number(data?.today?.recoveries_completed || 0),
      lessonsCompleted: Number(data?.today?.lessons_completed || 0),
    },
    week: {
      questionsAttempted: Number(data?.week?.questions_attempted || 0),
      correct: Number(data?.week?.correct || 0),
      recoveriesCompleted: Number(data?.week?.recoveries_completed || 0),
      lessonsCompleted: Number(data?.week?.lessons_completed || 0),
    },
    recentAssessment: data?.recent_assessment || null,
    source,
  };
  const decision = decideAdaptivePedagogy(normalized);
  normalized.primaryAction = decision.primaryAction;
  normalized.pedagogy = {
    strategy: decision.strategy,
    rationale: decision.rationale,
    evidenceTier: decision.evidenceTier,
    personalizationStrength: decision.personalizationStrength,
    requiresRetrievalEvidence: decision.requiresRetrievalEvidence,
    mayUpdateMastery: decision.mayUpdateMastery,
  };
  return normalized;
}

async function coldStartContext(surface: IntelligenceSurface): Promise<ProgressiveLearnerContext> {
  const { data: { user } } = await supabase.auth.getUser();
  let identity: any = {};
  if (user) {
    const [{ data: study }, { data: profile }] = await Promise.all([
      supabase.from('user_study_context').select('primary_exam,primary_curriculum,class_level').eq('user_id', user.id).maybeSingle(),
      supabase.from('user_profiles').select('preferred_language,target_exam').eq('id', user.id).maybeSingle(),
    ]);
    identity = { ...(study || {}), preferred_language: profile?.preferred_language || null, goal: profile?.target_exam || null };
  }
  const exam = String(identity.primary_exam || '').toLowerCase();
  const action = validateLearnerActions([{
    id: `cold-start:${exam || 'general'}`,
    type: 'START_QUICK_SPRINT',
    title: exam ? `Start a ${exam.toUpperCase()} Quick Sprint` : 'Start a Quick Sprint',
    reason: 'Build your first learning signal while covering the syllabus.',
    estimatedMinutes: 5,
    evidenceTier: 0,
    target: { examId: exam || undefined },
  }])[0] || null;
  return {
    schemaVersion: 'progressive_learner_context_v1', generatedAt: new Date().toISOString(), surface,
    identity: { exam: exam || null, curriculum: identity.primary_curriculum || null, classLevel: identity.class_level || null, language: identity.preferred_language || null, studyGoal: identity.goal || null, dailyTimeBudgetMinutes: null },
    claims: [], primaryAction: action, secondaryActions: [], unfinished: [], today: emptyToday, week: emptyToday, recentAssessment: null, source: 'cold_start',
  };
}

export const ProgressiveLearnerContextService = {
  async get(surface: IntelligenceSurface, options: { limit?: number; preferCache?: boolean } = {}): Promise<ProgressiveLearnerContext> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return coldStartContext(surface);
    if (options.preferCache) {
      const cached = await readCache(user.id, surface);
      if (cached) return cached;
    }
    try {
      const { data, error } = await supabase.rpc('get_progressive_learner_context', { p_surface: surface, p_limit: Math.max(1, Math.min(10, options.limit || 5)) });
      if (error || !data) throw error || new Error('Empty learner context');
      const value = normalizeContext(data, surface, 'live');
      await AsyncStorage.setItem(cacheKey(user.id, surface), JSON.stringify({ savedAt: Date.now(), value })).catch(() => {});
      return value;
    } catch (error) {
      console.warn('[ProgressiveLearnerContext] live resolver unavailable', error);
      return (await readCache(user.id, surface)) || coldStartContext(surface);
    }
  },

  async invalidate() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(`${CACHE_PREFIX}${user.id}:`)));
  },
};

export default ProgressiveLearnerContextService;
