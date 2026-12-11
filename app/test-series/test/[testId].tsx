import React, { useCallback, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthContext } from '@/components/AuthProvider';
import { showBrandAlert } from '@/components/ui/BrandAlert';
import { UnifiedLoader } from '@/components/ui/UnifiedLoader';
import { HapticService } from '@/utils/hapticService';
import { TestAttemptService } from '@/utils/testAttemptService';
import { TestSeriesService, type TestRow } from '@/utils/testSeriesService';
import ProgressiveLearnerContextService from '@/utils/progressiveLearnerContextService';
import { buildPreTestWarmup } from '@/utils/phase4ProductIntelligence';
import type { ValidatedLearnerAction } from '@/utils/learnerEvidenceResolver';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';

type AttemptRow = {
  id: string;
  attempt_number: number;
  net_score: number;
  max_marks: number;
  percentage: number;
  accuracy: number;
  duration_sec: number;
  submitted_at: string;
  is_rank_counting: boolean;
  version: number;
};

const value = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const duration = (seconds: number) => `${Math.floor(seconds / 60)}m ${seconds % 60}s`;

function accentFor(exam: string) {
  if (exam === 'ssc') return '#6366F1';
  if (exam === 'tnpsc') return '#D97706';
  return '#00AFA5';
}

export default function TestInstructions() {
  const { testId } = useLocalSearchParams<{ testId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuthContext();
  const [test, setTest] = useState<TestRow | null>(null);
  const [exam, setExam] = useState('');
  const [attempts, setAttempts] = useState<AttemptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [warmup, setWarmup] = useState<{
    visible: boolean;
    title: string;
    details: string[];
    action: ValidatedLearnerAction | null;
  } | null>(null);

  const load = useCallback(async () => {
    const id = String(testId || '');
    const [row, history, learnerContext] = await Promise.all([
      TestSeriesService.getTest(id),
      TestAttemptService.listAttempts(id),
      ProgressiveLearnerContextService.get('test_series', { limit: 5, preferCache: true }),
    ]);
    setTest(row);
    setAttempts(history as AttemptRow[]);
    setWarmup(buildPreTestWarmup(learnerContext));
    if (row?.series_id) {
      const series = await TestSeriesService.getSeries(row.series_id);
      setExam(series?.exam || '');
    } else {
      setExam('');
    }
    setLoading(false);
  }, [testId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const start = () => {
    HapticService.medium();
    if (!user) {
      showBrandAlert({
        title: 'Sign in to start',
        message: 'Test attempts, resume state and results are saved securely to your account.',
        icon: 'person-circle-outline',
        buttons: [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign in', onPress: () => router.push('/auth') },
        ],
      });
      return;
    }
    router.push(`/test-series/runner/${String(testId)}`);
  };

  const accent = accentFor(exam);

  if (loading) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <UnifiedLoader fullScreen context="quiz" message="Loading test rules..." />
      </View>
    );
  }

  if (!test) {
    return (
      <View style={[styles.container, styles.center]}>
        <StatusBar barStyle="dark-content" />
        <Text style={styles.emptyText}>This test is unavailable.</Text>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.link}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const firstAttemptUsed = attempts.some((attempt) => attempt.is_rank_counting);
  const chronological = [...attempts].reverse();
  const improvement =
    chronological.length > 1
      ? Math.round((chronological[chronological.length - 1].percentage - chronological[0].percentage) * 100)
      : 0;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.bandTop} pointerEvents="none" />
      <View style={styles.bandMiddle} pointerEvents="none" />
      <View style={styles.bandBottom} pointerEvents="none" />

      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerSurface}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} activeOpacity={0.7}>
            <Ionicons name="arrow-back" size={18} color="#0F172A" />
          </TouchableOpacity>
          <View style={styles.headerMid}>
            <Text style={styles.headerTitle}>Instructions</Text>
            <Text style={[styles.breadcrumbText, { color: accent }]} numberOfLines={1}>
              {test.test_type_label}
              {exam ? ` · ${exam.toUpperCase()}` : ''}
            </Text>
          </View>
          <View style={[styles.headerMark, { backgroundColor: accent }]}>
            <Ionicons
              name={test.rank_eligible ? 'podium' : 'document-text'}
              size={18}
              color="#FFFFFF"
            />
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scrollFlex}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <Text style={styles.introTitle}>{test.title}</Text>
          <Text style={styles.introCopy}>
            {test.question_count} questions · {test.duration_min} min · {value(test.max_marks)} marks
            {test.description ? `\n${test.description}` : ''}
          </Text>
        </View>

        <View style={[styles.card, { borderBottomColor: `${accent}40` }]}>
          <View style={styles.pillRow}>
            <View style={[styles.typePill, { backgroundColor: `${accent}16` }]}>
              <Ionicons
                name={test.rank_eligible ? 'podium-outline' : 'document-text-outline'}
                size={13}
                color={accent}
              />
              <Text style={[styles.typePillText, { color: accent }]}>
                {test.rank_eligible
                  ? 'RANKED FROZEN PAPER'
                  : test.creation_mode === 'blueprint'
                    ? 'BLUEPRINT PRACTICE'
                    : 'FROZEN PAPER'}
              </Text>
            </View>
            {test.test_type === 'current_affairs' && test.ca_cadence ? (
              <View style={styles.caPill}>
                <Ionicons name="newspaper-outline" size={12} color="#C2410C" />
                <Text style={styles.caPillText}>{test.ca_cadence.toUpperCase()}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.metrics}>
            <View style={styles.metric}>
              <Ionicons name="help-circle-outline" size={18} color="#2563EB" />
              <Text style={styles.metricValue}>{test.question_count}</Text>
              <Text style={styles.metricLabel}>Questions</Text>
            </View>
            <View style={styles.metric}>
              <Ionicons name="time-outline" size={18} color="#7C3AED" />
              <Text style={styles.metricValue}>{test.duration_min}</Text>
              <Text style={styles.metricLabel}>Minutes</Text>
            </View>
            <View style={styles.metric}>
              <Ionicons name="trophy-outline" size={18} color="#D97706" />
              <Text style={styles.metricValue}>{value(test.max_marks)}</Text>
              <Text style={styles.metricLabel}>Marks</Text>
            </View>
          </View>
        </View>

        {warmup?.visible ? (
          <View style={styles.warmup}>
            <View style={styles.warmupHead}>
              <Ionicons name="sparkles-outline" size={17} color="#7C3AED" />
              <Text style={styles.warmupTitle}>{warmup.title}</Text>
            </View>
            {warmup.details.map((detail) => (
              <Text key={detail} style={styles.warmupDetail}>
                - {detail}
              </Text>
            ))}
            {warmup.action ? (
              <TouchableOpacity
                style={styles.warmupButton}
                onPress={() => {
                  const action = warmup.action!;
                  void LearnerIntelligenceService.recordAction({
                    eventId: `pretest:${String(testId)}:${action.id}:${Date.now()}`,
                    actionType: 'accepted',
                    recommendationKind: action.type,
                    objectId: action.id,
                    metadata: { surface: 'test_series' },
                  });
                  router.push(action.route as any);
                }}
              >
                <Text style={styles.warmupButtonText}>5-minute warm-up</Text>
              </TouchableOpacity>
            ) : null}
            <Text style={styles.warmupNote}>Optional. The standardized test paper never changes.</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Rules</Text>
        <View style={[styles.cardFlush, { borderBottomColor: `${accent}40` }]}>
          <Rule accent={accent} icon="add-circle-outline" title={`${value(test.marks_per_question)} marks for a correct answer`} />
          <Rule
            accent={accent}
            icon="remove-circle-outline"
            title={test.negative_mark ? `${value(test.negative_mark)} marks deducted for a wrong answer` : 'No negative marking'}
          />
          <Rule
            accent={accent}
            icon="timer-outline"
            title={test.sectional_timing ? 'Section timers lock completed sections' : 'One overall timer for the complete paper'}
          />
          <Rule
            accent={accent}
            icon="cloud-done-outline"
            title="Progress is saved; the server deadline continues if the app closes"
            last={!test.rank_eligible}
          />
          {test.rank_eligible ? (
            <Rule
              accent={accent}
              icon="podium-outline"
              title={
                firstAttemptUsed
                  ? 'Your first attempt already counted for AIR; retakes show improvement only'
                  : 'Only your first submitted attempt counts toward AIR'
              }
              last
            />
          ) : null}
        </View>

        {!!test.sections_layout?.length && (
          <>
            <Text style={styles.sectionTitle}>Sections</Text>
            <View style={[styles.cardFlush, { borderBottomColor: `${accent}40` }]}>
              {test.sections_layout.map((section, index) => (
                <View
                  key={section.id}
                  style={[
                    styles.sectionRow,
                    index === test.sections_layout!.length - 1 && styles.rowLast,
                  ]}
                >
                  <View>
                    <Text style={styles.sectionName}>{section.name}</Text>
                    <Text style={styles.sectionMeta}>
                      {section.count} questions{section.durationMin ? ` · ${section.durationMin} min` : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={17} color="#CBD5E1" />
                </View>
              ))}
            </View>
          </>
        )}

        {!!test.instructions && (
          <>
            <Text style={styles.sectionTitle}>Before you begin</Text>
            <View style={[styles.card, { borderBottomColor: `${accent}40` }]}>
              <Text style={styles.instructions}>{test.instructions}</Text>
            </View>
          </>
        )}

        {attempts.length > 1 && (
          <>
            <Text style={styles.sectionTitle}>Score trend</Text>
            <View style={[styles.card, { borderBottomColor: `${accent}40` }]}>
              <View style={styles.trendHead}>
                <Text style={styles.trendTitle}>Net marks trend</Text>
                <Text style={[styles.trendDelta, { color: improvement >= 0 ? '#15803D' : '#B91C1C' }]}>
                  {improvement >= 0 ? '+' : ''}
                  {improvement} pts
                </Text>
              </View>
              <View style={styles.trendBars}>
                {chronological.slice(-6).map((attempt) => {
                  const pct = Math.max(2, Math.min(100, Math.round(attempt.percentage * 100)));
                  return (
                    <View key={attempt.id} style={styles.trendColumn}>
                      <View style={styles.trendTrack}>
                        <View style={[styles.trendFill, { height: `${pct}%`, backgroundColor: accent }]} />
                      </View>
                      <Text style={styles.trendAttempt}>A{attempt.attempt_number}</Text>
                    </View>
                  );
                })}
              </View>
              <Text style={styles.trendNote}>
                Retakes show improvement. Only the first eligible attempt affects AIR.
              </Text>
            </View>
          </>
        )}

        {attempts.length > 0 && (
          <>
            <View style={styles.historyHead}>
              <Text style={styles.sectionTitle}>Attempt history</Text>
              <Text style={styles.historyPolicy}>
                {test.rank_eligible ? 'First attempt ranks' : 'All attempts saved'}
              </Text>
            </View>
            <View style={styles.history}>
              {attempts.map((attempt) => (
                <TouchableOpacity
                  key={attempt.id}
                  style={[styles.attempt, { borderBottomColor: `${accent}40` }]}
                  onPress={() => router.push(`/test-series/result/${attempt.id}`)}
                  activeOpacity={0.76}
                >
                  <View style={[styles.attemptNo, { backgroundColor: `${accent}16` }]}>
                    <Text style={[styles.attemptNoText, { color: accent }]}>{attempt.attempt_number}</Text>
                  </View>
                  <View style={styles.attemptBody}>
                    <Text style={styles.attemptTitle}>
                      Attempt {attempt.attempt_number}
                      {attempt.is_rank_counting ? ' · AIR attempt' : ''}
                    </Text>
                    <Text style={styles.attemptMeta}>
                      {duration(attempt.duration_sec)} · Version {attempt.version}
                    </Text>
                  </View>
                  <Text style={[styles.attemptScore, { color: accent }]}>
                    {Math.round(attempt.percentage * 100)}%
                  </Text>
                  <Ionicons name="chevron-forward" size={17} color="#94A3B8" />
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
        <TouchableOpacity
          style={[styles.startButton, { backgroundColor: accent }]}
          activeOpacity={0.84}
          onPress={start}
        >
          <Text style={styles.startText}>
            {attempts.length ? 'START ANOTHER ATTEMPT' : 'START TEST'}
          </Text>
          <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
      <View style={[styles.bottomGuard, { height: Math.max(insets.bottom, 16) }]} pointerEvents="none" />
    </View>
  );
}

function Rule({
  accent,
  icon,
  title,
  last,
}: {
  accent: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.rule, last && styles.rowLast]}>
      <View style={[styles.ruleIcon, { backgroundColor: `${accent}16` }]}>
        <Ionicons name={icon} size={17} color={accent} />
      </View>
      <Text style={styles.ruleText}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyText: { fontSize: 14, fontFamily: 'Poppins-SemiBold', color: '#64748B' },
  link: { fontFamily: 'Poppins-Bold', color: '#0F766E' },
  bandTop: {
    position: 'absolute',
    top: -105,
    left: -45,
    right: -45,
    height: 215,
    backgroundColor: 'rgba(255,153,51,0.075)',
    transform: [{ rotate: '-7deg' }],
  },
  bandMiddle: {
    position: 'absolute',
    top: '38%',
    left: -60,
    right: -60,
    height: 130,
    backgroundColor: 'rgba(14,165,233,0.042)',
    transform: [{ rotate: '5deg' }],
  },
  bandBottom: {
    position: 'absolute',
    bottom: -100,
    left: -50,
    right: -50,
    height: 210,
    backgroundColor: 'rgba(19,136,8,0.06)',
    transform: [{ rotate: '6deg' }],
  },
  header: { paddingHorizontal: 16, paddingBottom: 8 },
  headerSurface: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 7,
    borderRadius: 24,
    backgroundColor: 'rgba(248,250,252,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.06)',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  headerMid: { flex: 1 },
  headerTitle: { fontSize: 16, fontFamily: 'Poppins-Bold', color: '#0F172A' },
  breadcrumbText: { fontSize: 11, fontFamily: 'Poppins-SemiBold', marginTop: -1 },
  headerMark: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollFlex: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 14 },
  bottomGuard: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
  },
  intro: { marginBottom: 18, paddingHorizontal: 3 },
  introTitle: {
    fontFamily: 'Poppins-Bold',
    fontSize: 28,
    lineHeight: 34,
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  introCopy: {
    marginTop: 6,
    maxWidth: 340,
    fontFamily: 'Inter-Medium',
    fontSize: 13,
    lineHeight: 19,
    color: '#64748B',
  },
  card: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    borderBottomWidth: 3,
  },
  cardFlush: {
    overflow: 'hidden',
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    borderBottomWidth: 3,
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  typePillText: { fontFamily: 'Poppins-Bold', fontSize: 9.5, letterSpacing: 0.5 },
  caPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFF7ED',
  },
  caPillText: { fontFamily: 'Poppins-Bold', fontSize: 8.5, color: '#C2410C' },
  metrics: {
    flexDirection: 'row',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#EDF2F6',
  },
  metric: { flex: 1, alignItems: 'center' },
  metricValue: { marginTop: 3, fontFamily: 'Poppins-Bold', fontSize: 17, color: '#0F172A' },
  metricLabel: { fontFamily: 'Inter-Medium', fontSize: 9.5, color: '#94A3B8' },
  warmup: {
    marginTop: 13,
    padding: 15,
    borderRadius: 18,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  warmupHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  warmupTitle: { fontFamily: 'Poppins-Bold', fontSize: 13, color: '#4C1D95' },
  warmupDetail: { marginTop: 6, fontFamily: 'Inter-SemiBold', fontSize: 10.5, color: '#5B21B6' },
  warmupButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7C3AED',
  },
  warmupButtonText: { fontFamily: 'Poppins-Bold', fontSize: 10.5, color: '#FFFFFF' },
  warmupNote: { marginTop: 8, fontFamily: 'Inter-Medium', fontSize: 9.5, color: '#6B7280' },
  sectionTitle: {
    marginTop: 22,
    marginBottom: 9,
    fontFamily: 'Poppins-Bold',
    fontSize: 16,
    color: '#0F172A',
  },
  rule: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E8EEF4',
  },
  rowLast: { borderBottomWidth: 0 },
  ruleIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleText: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 12, lineHeight: 17, color: '#334155' },
  sectionRow: {
    minHeight: 60,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E8EEF4',
  },
  sectionName: { fontFamily: 'Poppins-SemiBold', fontSize: 13, color: '#0F172A' },
  sectionMeta: { fontFamily: 'Inter-Medium', fontSize: 10.5, color: '#64748B' },
  instructions: {
    fontFamily: 'Inter-Medium',
    fontSize: 12.5,
    lineHeight: 20,
    color: '#475569',
  },
  historyHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  historyPolicy: { marginBottom: 10, fontFamily: 'Inter-Medium', fontSize: 9.5, color: '#94A3B8' },
  history: { gap: 8 },
  attempt: {
    minHeight: 64,
    padding: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    borderBottomWidth: 3,
  },
  attemptNo: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attemptNoText: { fontFamily: 'Poppins-Bold', fontSize: 12 },
  attemptBody: { flex: 1 },
  attemptTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: '#0F172A' },
  attemptMeta: { fontFamily: 'Inter-Medium', fontSize: 9.5, color: '#94A3B8' },
  attemptScore: { fontFamily: 'Poppins-Bold', fontSize: 14 },
  trendHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  trendTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 12, color: '#334155' },
  trendDelta: { fontFamily: 'Poppins-Bold', fontSize: 12 },
  trendBars: { height: 86, flexDirection: 'row', alignItems: 'flex-end', gap: 9, marginTop: 12 },
  trendColumn: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  trendTrack: {
    width: '100%',
    maxWidth: 34,
    height: 64,
    borderRadius: 7,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    backgroundColor: '#E8EEF4',
  },
  trendFill: { width: '100%', borderRadius: 7 },
  trendAttempt: { marginTop: 4, fontFamily: 'Inter-SemiBold', fontSize: 8.5, color: '#64748B' },
  trendNote: { marginTop: 8, fontFamily: 'Inter-Medium', fontSize: 9.3, lineHeight: 14, color: '#64748B' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2,
    paddingHorizontal: 16,
    paddingTop: 11,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E8EEF4',
  },
  startButton: {
    height: 52,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  startText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 13.5,
    letterSpacing: 0.5,
    color: '#FFFFFF',
  },
});
