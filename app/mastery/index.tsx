import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';
import type { LearnerConceptSummary, RecoveryTaskSummary } from '@/utils/learnerIntelligenceTypes';
import { shareFixedThisWeek } from '@/utils/journeyMemoryService';

const label: Record<string, string> = {
  UNSEEN: 'Not started',
  INTRODUCED: 'Introduced',
  LEARNING: 'Learning',
  WEAK: 'Needs work',
  DEVELOPING: 'Developing',
  PROFICIENT: 'Strong',
  MASTERED: 'Mastered',
  DUE_FOR_REVIEW: 'Due for revision',
  AT_RISK: 'Needs a check',
};
const color: Record<string, string> = {
  WEAK: '#DC2626',
  AT_RISK: '#DC2626',
  DUE_FOR_REVIEW: '#D97706',
  LEARNING: '#7C3AED',
  INTRODUCED: '#64748B',
  DEVELOPING: '#2563EB',
  PROFICIENT: '#0F766E',
  MASTERED: '#15803D',
};

function isRetentionDue(task: RecoveryTaskSummary, now = Date.now()) {
  if (task.status !== 'retest_due') return false;
  const due = Date.parse(task.delayedRetestAt || task.dueAt || '');
  return !Number.isFinite(due) || due <= now;
}

export default function MasteryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [concepts, setConcepts] = useState<LearnerConceptSummary[]>([]);
  const [tasks, setTasks] = useState<RecoveryTaskSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    await LearnerIntelligenceService.refreshRecoveryQueue();
    const [c, t] = await Promise.all([
      LearnerIntelligenceService.getMasterySummary({ limit: 50 }),
      LearnerIntelligenceService.getRecoveryQueue(20),
    ]);
    setConcepts(c);
    setTasks(t);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openRecovery = (taskId: string, kind: 'recovery_quiz' | 'retention_check') => {
    void LearnerIntelligenceService.recordAction({
      eventId: `mastery:${taskId}:${kind}:accepted`,
      actionType: 'accepted',
      recommendationKind: kind === 'retention_check' ? 'retention_check' : 'recovery_quiz',
      objectType: 'RECOVERY_QUIZ',
      objectId: taskId,
      metadata: { surface: 'mastery', kind },
    });
    router.push(`/recovery/${taskId}`);
  };

  const retentionTasks = useMemo(() => tasks.filter((task) => isRetentionDue(task)), [tasks]);
  const recoveryTasks = useMemo(() => tasks.filter((task) => task.status !== 'retest_due'), [tasks]);
  const taskByConcept = useMemo(() => new Map(recoveryTasks.map((task) => [task.concept.conceptId, task])), [recoveryTasks]);
  const due = concepts.filter((item) => ['WEAK', 'AT_RISK', 'DUE_FOR_REVIEW'].includes(item.state));
  const dueCount = due.length + retentionTasks.length;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={styles.back} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Your learning map</Text>
          <Text style={styles.headerSub}>Evidence, not guesswork</Text>
        </View>
        <TouchableOpacity
          style={styles.shareHeader}
          onPress={() => void shareFixedThisWeek()}
          accessibilityLabel="Share what you fixed this week"
        >
          <Ionicons name="share-social-outline" size={18} color="#0F766E" />
        </TouchableOpacity>
      </View>
      {loading && !concepts.length ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#0F766E" />
          <Text style={styles.emptyCopy}>Building your concept model…</Text>
        </View>
      ) : (
        <ScrollView
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#0F766E" />}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        >
          <LinearGradient colors={['#0F766E', '#0E7490']} style={styles.hero}>
            <Text style={styles.eyebrow}>DUE TODAY</Text>
            <Text style={styles.heroNumber}>{dueCount}</Text>
            <Text style={styles.heroCopy}>
              {dueCount
                ? 'Weak concepts plus spaced retention checks scheduled after successful recovery.'
                : 'Nothing is overdue. Keep learning and MindGains will adapt.'}
            </Text>
          </LinearGradient>

          {retentionTasks.length ? (
            <>
              <Text style={styles.section}>Spaced retention checks</Text>
              <Text style={styles.sectionHint}>Prove the fix stuck — scheduled via delayed_retest_at after a passed recovery retest.</Text>
              <View style={styles.list}>
                {retentionTasks.map((task) => (
                  <View key={task.id} style={styles.card}>
                    <View style={[styles.stateLine, { backgroundColor: '#D97706' }]} />
                    <View style={styles.cardBody}>
                      <View style={styles.cardTop}>
                        <View style={styles.cardCopy}>
                          <Text style={styles.name}>{task.concept?.name || 'Concept'}</Text>
                          <Text style={[styles.badge, { color: '#D97706' }]}>Retention due</Text>
                        </View>
                        <TouchableOpacity style={styles.fix} onPress={() => openRecovery(task.id, 'retention_check')}>
                          <Text style={styles.fixText}>Check now</Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.reason}>{task.reason || 'Spaced check after your last successful recovery.'}</Text>
                      {task.dueAt ? (
                        <Text style={styles.meta}>Due {new Date(task.delayedRetestAt || task.dueAt).toLocaleDateString()}</Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {!concepts.length ? (
            <View style={styles.empty}>
              <Ionicons name="analytics-outline" size={30} color="#94A3B8" />
              <Text style={styles.emptyTitle}>Your model starts with real attempts</Text>
              <Text style={styles.emptyCopy}>
                Complete mapped Quiz Hub questions or a Test Series paper. MindGains will never invent a weakness from missing data.
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.section}>Weak & due concepts</Text>
              <View style={styles.list}>
                {due.map((item) => (
                  <ConceptCard key={item.conceptId} item={item} task={taskByConcept.get(item.conceptId)} onFix={(id) => openRecovery(id, 'recovery_quiz')} />
                ))}
              </View>
              <Text style={styles.section}>All recorded concepts</Text>
              <View style={styles.list}>
                {concepts
                  .filter((item) => !due.includes(item))
                  .map((item) => (
                    <ConceptCard key={item.conceptId} item={item} task={taskByConcept.get(item.conceptId)} onFix={(id) => openRecovery(id, 'recovery_quiz')} />
                  ))}
              </View>
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function ConceptCard({
  item,
  task,
  onFix,
}: {
  item: LearnerConceptSummary;
  task?: RecoveryTaskSummary;
  onFix: (id: string) => void;
}) {
  const accent = color[item.state] || '#64748B';
  return (
    <View style={styles.card}>
      <View style={[styles.stateLine, { backgroundColor: accent }]} />
      <View style={styles.cardBody}>
        <View style={styles.cardTop}>
          <View style={styles.cardCopy}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={[styles.badge, { color: accent }]}>
              {label[item.state] || item.state} ·{' '}
              {item.confidenceBand === 'established'
                ? 'well established evidence'
                : item.confidenceBand === 'emerging'
                  ? 'growing evidence'
                  : 'limited evidence'}
            </Text>
          </View>
          {task ? (
            <TouchableOpacity style={styles.fix} onPress={() => onFix(task.id)}>
              <Text style={styles.fixText}>Fix this</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={styles.reason}>{item.reason}</Text>
        {item.textbookReference?.verified ? (
          <View style={styles.source}>
            <Ionicons name="shield-checkmark-outline" size={13} color="#0F766E" />
            <Text style={styles.sourceText} numberOfLines={1}>
              {item.textbookReference.label}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F6F9FC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5EDF3',
  },
  back: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  shareHeader: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0FDFA', borderWidth: 1, borderColor: '#99F6E4' },
  headerTitle: { fontFamily: 'Poppins-Bold', fontSize: 18, color: '#0F172A' },
  headerSub: { fontFamily: 'Inter-Medium', fontSize: 10.5, color: '#64748B' },
  content: { padding: 16 },
  hero: { padding: 20, borderRadius: 24 },
  eyebrow: { fontFamily: 'Poppins-Bold', fontSize: 9.5, letterSpacing: 1.2, color: '#99F6E4' },
  heroNumber: { fontFamily: 'Poppins-Bold', fontSize: 42, color: '#FFFFFF' },
  heroCopy: { maxWidth: 290, fontFamily: 'Inter-Medium', fontSize: 11.5, lineHeight: 17, color: '#D5FAF5' },
  section: { marginTop: 22, marginBottom: 9, fontFamily: 'Poppins-Bold', fontSize: 16, color: '#0F172A' },
  sectionHint: { marginTop: -4, marginBottom: 9, fontFamily: 'Inter-Medium', fontSize: 11, lineHeight: 16, color: '#64748B' },
  list: { gap: 9 },
  card: { overflow: 'hidden', flexDirection: 'row', borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  stateLine: { width: 4 },
  cardBody: { flex: 1, padding: 14 },
  cardTop: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  cardCopy: { flex: 1 },
  name: { fontFamily: 'Poppins-Bold', fontSize: 13.5, color: '#0F172A' },
  badge: { marginTop: 1, fontFamily: 'Inter-SemiBold', fontSize: 9.5 },
  reason: { marginTop: 7, fontFamily: 'Inter-Medium', fontSize: 10.5, lineHeight: 16, color: '#64748B' },
  meta: { marginTop: 6, fontFamily: 'Inter-SemiBold', fontSize: 9.5, color: '#92400E' },
  fix: { paddingHorizontal: 12, height: 36, borderRadius: 11, justifyContent: 'center', backgroundColor: '#0F766E' },
  fixText: { fontFamily: 'Poppins-Bold', fontSize: 10.5, color: '#FFFFFF' },
  source: { marginTop: 8, flexDirection: 'row', gap: 5, alignItems: 'center' },
  sourceText: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 9.5, color: '#0F766E' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 30 },
  empty: { marginTop: 16, alignItems: 'center', padding: 25, borderRadius: 20, backgroundColor: '#FFFFFF' },
  emptyTitle: { marginTop: 9, fontFamily: 'Poppins-Bold', fontSize: 15, color: '#0F172A' },
  emptyCopy: { marginTop: 5, fontFamily: 'Inter-Medium', fontSize: 11, lineHeight: 17, color: '#64748B', textAlign: 'center' },
});

