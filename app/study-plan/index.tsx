import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons, FontAwesome5 } from '@expo/vector-icons';
import { MotiView } from 'moti';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import HapticService from '@/utils/hapticService';
// Legacy topic-string SRS (weak_topics) - soft-fail shadow only for cold start.
// Product truth for weak areas is learner_concept_states + recovery_tasks.
import { weakAreasService, WeakTopic } from '@/services/weakAreasService';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';
import { ProgressiveLearnerContextService } from '@/utils/progressiveLearnerContextService';
import type { LearnerConceptSummary, RecoveryTaskSummary } from '@/utils/learnerIntelligenceTypes';
import type { ValidatedLearnerAction } from '@/utils/learnerEvidenceResolver';
import { getIndiaDateKey } from '@/utils/redisService';
import { EXAM_CALENDAR, getExam, getBranch, daysUntil } from '@/utils/examCalendar';

const SEL_KEY = 'study_plan_exam';
const checkedKey = (d: string) => `study_plan_checked:${d}`;

const WEAK_STATES = new Set(['WEAK', 'AT_RISK', 'DUE_FOR_REVIEW', 'DEVELOPING', 'LEARNING']);

type PlanTask = {
  id: string;
  icon: string;
  color: string;
  title: string;
  sub: string;
  route: string;
};

function isRetentionDue(task: RecoveryTaskSummary, now = Date.now()) {
  if (task.status !== 'retest_due') return false;
  const due = Date.parse(task.delayedRetestAt || task.dueAt || '');
  return !Number.isFinite(due) || due <= now;
}

function buildTasks(
  topRecovery: RecoveryTaskSummary | null,
  topConcept: LearnerConceptSummary | null,
  primaryAction: ValidatedLearnerAction | null,
): PlanTask[] {
  const fixRoute = topRecovery
    ? `/recovery/${topRecovery.id}`
    : topConcept
      ? `/adaptive-recovery/${topConcept.conceptId}`
      : (primaryAction?.route || '/quiz-hub');
  const fixSub = topRecovery
    ? `Fix: ${topRecovery.concept?.name || 'mapped concept'}`
    : topConcept
      ? `Focus: ${topConcept.name}`
      : primaryAction?.title || 'Re-attempt what you missed';

  return [
    {
      id: 'fix',
      icon: 'bullseye',
      color: '#EF4444',
      title: topRecovery || topConcept ? 'Fix your weak concepts' : 'Revise weak areas',
      sub: fixSub,
      route: fixRoute,
    },
    {
      id: 'test-series',
      icon: 'stopwatch',
      color: '#00B4A6',
      title: 'Open Test Series',
      sub: 'Curated series and exam-pattern papers',
      route: '/test-series',
    },
    {
      id: 'pyq',
      icon: 'history',
      color: '#0EA5E9',
      title: 'Practice a previous paper',
      sub: 'Verified previous-year questions',
      route: '/pyq',
    },
    {
      id: 'answer',
      icon: 'feather-alt',
      color: '#7C3AED',
      title: 'Write one answer',
      sub: 'MIGA scores it on a rubric',
      route: '/answer-eval',
    },
    {
      id: 'sprint',
      icon: 'bolt',
      color: '#FF9600',
      title: 'Quick sprint',
      sub: '10 rapid questions',
      route: '/quiz/reader?mode=quick-sprint',
    },
  ];
}

export default function StudyPlan() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = getIndiaDateKey();

  const [loading, setLoading] = useState(true);
  const [weakConcepts, setWeakConcepts] = useState<LearnerConceptSummary[]>([]);
  const [recoveryTasks, setRecoveryTasks] = useState<RecoveryTaskSummary[]>([]);
  const [retentionTasks, setRetentionTasks] = useState<RecoveryTaskSummary[]>([]);
  const [primaryAction, setPrimaryAction] = useState<ValidatedLearnerAction | null>(null);
  const [legacyShadow, setLegacyShadow] = useState<WeakTopic[]>([]);
  const [sel, setSel] = useState<{ examId: string; branchId: string } | null>(null);
  const [pickerExam, setPickerExam] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    const [selStr, chk] = await Promise.all([
      AsyncStorage.getItem(SEL_KEY),
      AsyncStorage.getItem(checkedKey(today)),
    ]);

    // Speed: the recovery-queue rebuild used to block the whole screen before anything else loaded,
    // and no call had a timeout, so one slow database call could hold Study Plan for up to a minute.
    // Now everything loads in parallel, each call gives up after 8 s, and the rebuild runs in the background.
    const within = <T,>(p: Promise<T>, fallback: T, ms = 8000) =>
      Promise.race([p.catch(() => fallback), new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);
    const rebuild = LearnerIntelligenceService.refreshRecoveryQueue(10).catch(() => 0);

    const [mastery, queue, progressive, legacyDue] = await Promise.all([
      within(LearnerIntelligenceService.getMasterySummary({ limit: 40 }), [] as LearnerConceptSummary[]),
      within(LearnerIntelligenceService.getRecoveryQueue(20), [] as RecoveryTaskSummary[]),
      within(ProgressiveLearnerContextService.get('home', { limit: 5, preferCache: true }), null),
      within(weakAreasService.getDueTopics(4), [] as WeakTopic[]),
    ]);
    // once the rebuild finishes, refresh just the task lists (no spinner)
    void rebuild.then(async (n) => {
      if (!n) return;
      const fresh = await within(LearnerIntelligenceService.getRecoveryQueue(20), null as RecoveryTaskSummary[] | null);
      if (!fresh) return;
      setRecoveryTasks(fresh.filter((t) => t.status !== 'retest_due' && t.status !== 'completed' && t.status !== 'dismissed').slice(0, 6));
      setRetentionTasks(fresh.filter((t) => isRetentionDue(t)).slice(0, 4));
    });

    const weakish = mastery.filter((c) => WEAK_STATES.has(c.state));
    const retention = queue.filter((t) => isRetentionDue(t));
    const activeRecovery = queue.filter((t) => t.status !== 'retest_due' && t.status !== 'completed' && t.status !== 'dismissed');

    setWeakConcepts(weakish.slice(0, 8));
    setRecoveryTasks(activeRecovery.slice(0, 6));
    setRetentionTasks(retention.slice(0, 4));
    setPrimaryAction(progressive?.primaryAction || null);

    // Soft-fail shadow: only surface legacy topic strings when brain is empty (cold start).
    const brainEmpty = weakish.length === 0 && activeRecovery.length === 0 && retention.length === 0;
    setLegacyShadow(brainEmpty ? legacyDue : []);

    const parsed = selStr ? JSON.parse(selStr) : null;
    setSel(parsed);
    if (parsed && !parsed.branchId) setPickerExam(parsed.examId);
    setChecked(new Set(chk ? JSON.parse(chk) : []));
    setLoading(false);
  }, [today]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const toggle = async (id: string) => {
    HapticService.selection();
    const next = new Set(checked);
    next.has(id) ? next.delete(id) : next.add(id);
    setChecked(next);
    await AsyncStorage.setItem(checkedKey(today), JSON.stringify([...next]));
  };

  const pick = async (examId: string, branchId: string) => {
    HapticService.medium();
    const v = { examId, branchId };
    setSel(v);
    setPickerExam(null);
    await AsyncStorage.setItem(SEL_KEY, JSON.stringify(v));
  };
  const clearSel = async () => {
    setSel(null);
    await AsyncStorage.removeItem(SEL_KEY);
  };

  const openRecovery = (taskId: string, kind: 'recovery' | 'retention') => {
    HapticService.medium();
    void LearnerIntelligenceService.recordAction({
      eventId: `study-plan:${taskId}:${kind}:accepted`,
      actionType: 'accepted',
      recommendationKind: kind === 'retention' ? 'retention_check' : 'recovery_quiz',
      objectType: 'RECOVERY_QUIZ',
      objectId: taskId,
      metadata: { surface: 'study_plan', kind },
    });
    router.push(`/recovery/${taskId}` as any);
  };

  const branch = sel ? getBranch(sel.examId, sel.branchId) : undefined;
  const exam = sel ? getExam(sel.examId) : undefined;
  const dLeft = daysUntil(branch?.date);
  const tasks = useMemo(
    () => buildTasks(recoveryTasks[0] ?? null, weakConcepts[0] ?? null, primaryAction),
    [recoveryTasks, weakConcepts, primaryAction],
  );
  const doneCount = tasks.filter((t) => checked.has(t.id)).length;
  const hasBrainFocus = recoveryTasks.length > 0 || retentionTasks.length > 0 || weakConcepts.length > 0;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={styles.circleClose} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={20} color="#475569" />
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.headerKicker}>TODAY</Text>
          <Text style={styles.headerTitle}>Study Plan</Text>
        </View>
        <TouchableOpacity style={styles.headerMark} onPress={() => router.push('/mastery' as any)} accessibilityLabel="Open mastery map">
          <FontAwesome5 name="graduation-cap" size={14} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
      <View style={styles.headerSep} />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        {sel && branch ? (
          <View style={styles.countCard}>
            <View style={styles.countLeft}>
              <Text style={styles.countBig}>{dLeft != null ? dLeft : '-'}</Text>
              <Text style={styles.countUnit}>{dLeft != null ? 'days' : 'TBA'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.countTitle}>{exam?.name}</Text>
              <Text style={styles.countSub}>
                {branch.label}
                {dLeft != null
                  ? ` - ${new Date(branch.date! + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
                  : ' - date not announced yet'}
                {branch.tentative && branch.date ? ' (tentative)' : ''}
              </Text>
            </View>
            <TouchableOpacity onPress={clearSel} hitSlop={8}>
              <Ionicons name="pencil" size={15} color="#94A3B8" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.setCard}>
            <Text style={styles.setLabel}>Which exam are you preparing for?</Text>
            <View style={styles.chipRow}>
              {EXAM_CALENDAR.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  style={[styles.chip, pickerExam === e.id && styles.chipOn]}
                  onPress={() => {
                    HapticService.selection();
                    setPickerExam(pickerExam === e.id ? null : e.id);
                  }}
                >
                  <FontAwesome5 name={e.icon} size={12} color={pickerExam === e.id ? '#0F766E' : e.color} />
                  <Text style={[styles.chipText, pickerExam === e.id && styles.chipTextOn]}>{e.name.split(' ')[0]}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {pickerExam && (
              <>
                <Text style={styles.branchLabel}>Pick your paper</Text>
                <View style={styles.chipRow}>
                  {getExam(pickerExam)?.branches.map((b) => (
                    <TouchableOpacity key={b.id} style={styles.branchChip} onPress={() => pick(pickerExam, b.id)}>
                      <Text style={styles.branchChipText}>{b.label}</Text>
                      {b.date && (
                        <Text style={styles.branchChipDate}>
                          {new Date(b.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          {b.tentative ? '*' : ''}
                        </Text>
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
          </View>
        )}

        {primaryAction ? (
          <TouchableOpacity
            style={styles.nbaCard}
            activeOpacity={0.88}
            onPress={() => {
              HapticService.medium();
              router.push(primaryAction.route as any);
            }}
          >
            <View style={styles.nbaEyebrow}>
              <Ionicons name="sparkles" size={12} color="#0F766E" />
              <Text style={styles.nbaEyebrowText}>WHAT TO FIX NEXT</Text>
            </View>
            <Text style={styles.nbaTitle}>{primaryAction.title}</Text>
            <Text style={styles.nbaSub} numberOfLines={2}>{primaryAction.reason}</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.planHead}>
          <Text style={styles.sectionLabel}>TODAY'S PLAN</Text>
          <Text style={styles.progress}>{doneCount}/{tasks.length} done</Text>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#00AFA5" style={{ marginTop: 30 }} />
        ) : (
          tasks.map((t, i) => {
            const done = checked.has(t.id);
            return (
              <MotiView
                key={t.id}
                from={{ opacity: 0, translateY: 8 }}
                animate={{ opacity: 1, translateY: 0 }}
                transition={{ type: 'timing', duration: 200, delay: i * 40 }}
              >
                <View style={[styles.task, done && styles.taskDone]}>
                  <TouchableOpacity onPress={() => toggle(t.id)} hitSlop={8}>
                    <View style={[styles.check, done && styles.checkOn]}>
                      {done && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.taskBody}
                    activeOpacity={0.8}
                    onPress={() => {
                      HapticService.medium();
                      router.push(t.route as any);
                    }}
                  >
                    <View style={[styles.taskIcon, { backgroundColor: t.color + '18' }]}>
                      <FontAwesome5 name={t.icon} size={15} color={t.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.taskTitle, done && styles.taskTitleDone]}>{t.title}</Text>
                      <Text style={styles.taskSub}>{t.sub}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
                  </TouchableOpacity>
                </View>
              </MotiView>
            );
          })
        )}

        {/* Mastery brain focus - learner_concept_states + recovery_tasks */}
        {!loading && hasBrainFocus && (
          <View style={styles.focusCard}>
            <View style={styles.focusHead}>
              <Ionicons name="flame" size={14} color="#EF4444" />
              <Text style={styles.focusTitle}>Weak & developing concepts</Text>
            </View>
            <Text style={styles.focusHint}>From your mastery map - not topic-string guesses.</Text>

            {retentionTasks.map((task) => (
              <TouchableOpacity key={`ret-${task.id}`} style={styles.focusRow} onPress={() => openRecovery(task.id, 'retention')} activeOpacity={0.85}>
                <View style={[styles.focusDot, { backgroundColor: '#D97706' }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.focusRowTitle}>{task.concept?.name || 'Concept'}</Text>
                  <Text style={styles.focusRowSub}>Retention due - spaced check</Text>
                </View>
                <Text style={styles.focusCta}>Check</Text>
              </TouchableOpacity>
            ))}

            {recoveryTasks.map((task) => (
              <TouchableOpacity key={`rec-${task.id}`} style={styles.focusRow} onPress={() => openRecovery(task.id, 'recovery')} activeOpacity={0.85}>
                <View style={[styles.focusDot, { backgroundColor: '#DC2626' }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.focusRowTitle}>{task.concept?.name || 'Concept'}</Text>
                  <Text style={styles.focusRowSub} numberOfLines={1}>{task.reason || task.concept?.state || 'Recovery queued'}</Text>
                </View>
                <Text style={styles.focusCta}>Fix</Text>
              </TouchableOpacity>
            ))}

            {weakConcepts
              .filter((c) => !recoveryTasks.some((t) => t.concept?.conceptId === c.conceptId))
              .slice(0, 4)
              .map((c) => (
                <TouchableOpacity
                  key={c.conceptId}
                  style={styles.focusRow}
                  onPress={() => {
                    HapticService.medium();
                    router.push(`/adaptive-recovery/${c.conceptId}` as any);
                  }}
                  activeOpacity={0.85}
                >
                  <View style={[styles.focusDot, { backgroundColor: c.state === 'DEVELOPING' ? '#2563EB' : '#DC2626' }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.focusRowTitle}>{c.name}</Text>
                    <Text style={styles.focusRowSub}>{c.state.replace(/_/g, ' ').toLowerCase()}</Text>
                  </View>
                  <Text style={styles.focusCta}>Practice</Text>
                </TouchableOpacity>
              ))}

            <TouchableOpacity style={styles.focusBtn} onPress={() => router.push('/mastery' as any)}>
              <Text style={styles.focusBtnText}>Open mastery map</Text>
              <Ionicons name="arrow-forward" size={14} color="#0F766E" />
            </TouchableOpacity>
          </View>
        )}

        {/* Legacy weak_topics shadow - cold start only, clearly labeled */}
        {!loading && !hasBrainFocus && legacyShadow.length > 0 && (
          <View style={styles.legacyCard}>
            <View style={styles.focusHead}>
              <Ionicons name="information-circle" size={14} color="#64748B" />
              <Text style={styles.legacyTitle}>Legacy topic hints</Text>
            </View>
            <Text style={styles.legacyHint}>
              Device/topic SRS only - not in mastery yet. Finish mapped Quiz Hub or Test Series questions to build real concept states.
            </Text>
            <View style={styles.focusChips}>
              {legacyShadow.map((w) => (
                <View key={w.id} style={styles.legacyChip}>
                  <Text style={styles.legacyChipText}>{w.topic}</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity style={styles.focusBtn} onPress={() => router.push('/quiz/mistakes' as any)}>
              <Text style={styles.focusBtnText}>Open mistake notebook</Text>
              <Ionicons name="arrow-forward" size={14} color="#0F766E" />
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 16, paddingBottom: 8 },
  circleClose: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E8EEF6',
  },
  headerInfo: { flex: 1 },
  headerKicker: { fontSize: 10, fontFamily: 'Poppins-Bold', color: '#00AFA3', letterSpacing: 1.1 },
  headerTitle: { fontSize: 18, fontFamily: 'Poppins-Bold', color: '#0F172A', marginTop: -1 },
  headerMark: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSep: { height: 1, backgroundColor: '#EBEFF4', marginHorizontal: 16, marginBottom: 4 },

  scroll: { paddingHorizontal: 18, paddingTop: 16 },

  countCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#F0FDFC',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#CCFBF1',
    marginBottom: 16,
  },
  countLeft: { alignItems: 'center', minWidth: 52 },
  countBig: { fontSize: 30, fontFamily: 'Poppins-Bold', color: '#0F766E', letterSpacing: -1, lineHeight: 33 },
  countUnit: { fontSize: 11, fontFamily: 'Poppins-Bold', color: '#0F766E', opacity: 0.7 },
  countTitle: { fontSize: 14.5, fontFamily: 'Poppins-Bold', color: '#0B2540' },
  countSub: { fontSize: 11.5, fontFamily: 'Inter-Medium', color: '#64748B', marginTop: 2 },

  setCard: { backgroundColor: '#F8FAFC', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#E7EEF4', marginBottom: 16 },
  setLabel: { fontSize: 14, fontFamily: 'Poppins-Bold', color: '#0F172A', marginBottom: 12 },
  branchLabel: { fontSize: 12, fontFamily: 'Poppins-Bold', color: '#64748B', marginTop: 14, marginBottom: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E7EEF4',
  },
  chipOn: { backgroundColor: '#F0FDFC', borderColor: '#00D4C7' },
  chipText: { fontSize: 12.5, fontFamily: 'Poppins-Bold', color: '#334155' },
  chipTextOn: { color: '#0F766E' },
  branchChip: {
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E7EEF4',
  },
  branchChipText: { fontSize: 12.5, fontFamily: 'Poppins-Bold', color: '#0B2540' },
  branchChipDate: { fontSize: 10, fontFamily: 'Inter-SemiBold', color: '#94A3B8', marginTop: 1 },

  nbaCard: {
    backgroundColor: '#F0FDFC',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#99F6E4',
    marginBottom: 16,
  },
  nbaEyebrow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  nbaEyebrowText: { fontSize: 10, fontFamily: 'Poppins-Bold', color: '#0F766E', letterSpacing: 1 },
  nbaTitle: { marginTop: 4, fontSize: 15, fontFamily: 'Poppins-Bold', color: '#0B2540' },
  nbaSub: { marginTop: 2, fontSize: 12, fontFamily: 'Inter-Medium', color: '#64748B', lineHeight: 17 },

  planHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 },
  sectionLabel: {
    fontSize: 12.5,
    fontFamily: 'Poppins-Bold',
    color: '#334155',
    letterSpacing: 1.35,
    textTransform: 'uppercase',
    opacity: 0.92,
    marginLeft: 4,
  },
  progress: { fontSize: 12, fontFamily: 'Poppins-Bold', color: '#94A3B8' },

  task: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: '#E7EEF4',
    borderBottomWidth: 4,
    borderBottomColor: '#DCE5EE',
  },
  taskDone: { backgroundColor: '#F8FAFC', borderBottomColor: '#E7EEF4' },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: '#10B981', borderColor: '#10B981' },
  taskBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  taskIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  taskTitle: { fontSize: 14.5, fontFamily: 'Poppins-Bold', color: '#0B2540' },
  taskTitleDone: { color: '#94A3B8', textDecorationLine: 'line-through' },
  taskSub: { fontSize: 11.5, fontFamily: 'Inter-Medium', color: '#64748B', marginTop: 1 },

  focusCard: {
    backgroundColor: '#FEF7F7',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    marginTop: 12,
  },
  focusHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  focusTitle: { fontSize: 13, fontFamily: 'Poppins-Bold', color: '#B91C1C' },
  focusHint: { fontSize: 11, fontFamily: 'Inter-Medium', color: '#94A3B8', marginBottom: 10 },
  focusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 11,
    marginBottom: 7,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  focusDot: { width: 8, height: 8, borderRadius: 4 },
  focusRowTitle: { fontSize: 13, fontFamily: 'Poppins-SemiBold', color: '#0F172A' },
  focusRowSub: { fontSize: 11, fontFamily: 'Inter-Medium', color: '#64748B', marginTop: 1 },
  focusCta: { fontSize: 12, fontFamily: 'Poppins-Bold', color: '#0F766E' },
  focusChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  focusBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#F0FDFC',
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  focusBtnText: { fontSize: 13, fontFamily: 'Poppins-Bold', color: '#0F766E' },

  legacyCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 12,
  },
  legacyTitle: { fontSize: 13, fontFamily: 'Poppins-Bold', color: '#475569' },
  legacyHint: { fontSize: 11.5, fontFamily: 'Inter-Medium', color: '#64748B', lineHeight: 17, marginBottom: 10 },
  legacyChip: {
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  legacyChipText: { fontSize: 11.5, fontFamily: 'Poppins-SemiBold', color: '#64748B' },
});
