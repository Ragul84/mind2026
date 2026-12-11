import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { MotiView } from 'moti';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UnifiedLoader } from '@/components/ui/UnifiedLoader';
import { HapticService } from '@/utils/hapticService';
import { TestSeriesService, type SeriesProgress, type SeriesRow } from '@/utils/testSeriesService';
import { getMockConfig } from '@/utils/mockConfig';
import { contentRefreshLine } from '@/utils/testSeriesBatchMeta';

const EXAMS = [
  { id: 'upsc', label: 'UPSC', name: 'UPSC Prelims', desc: 'GS full mocks + sectionals for Prelims 2027', color: '#00AFA5', icon: 'university' as const },
  { id: 'tnpsc_group1', label: 'Group 1', name: 'TNPSC Group 1', desc: 'Prelims Fulls — 175 GS + 25 Aptitude (no language paper)', color: '#B45309', icon: 'landmark' as const },
  { id: 'tnpsc_group2', label: 'Group 2', name: 'TNPSC Group 2/2A', desc: 'Prelims Fulls — 75 GS + 25 Aptitude + 100 Tamil', color: '#C2410C', icon: 'landmark' as const },
  { id: 'tnpsc', label: 'Group 4', name: 'TNPSC Group 4', desc: 'Full pattern papers with Tamil + GS', color: '#D97706', icon: 'landmark' as const },
  { id: 'ssc', label: 'SSC', name: 'SSC CGL Tier-1', desc: 'Full mocks + Quant / Reasoning / English / GA', color: '#6366F1', icon: 'briefcase' as const },
] as const;

type ExamId = (typeof EXAMS)[number]['id'];
type Step = 'exam' | 'series';

const catalogCache: {
  byExam: Partial<Record<ExamId, { rows: SeriesRow[]; at: number }>>;
  progress: Record<string, SeriesProgress>;
} = { byExam: {}, progress: {} };

const CACHE_TTL_MS = 45_000;

function cleanTitle(title: string) {
  return title
    .replace(/\s*—\s*COMPLETE TEST SERIES/i, '')
    .replace(/\s+TEST SERIES$/i, '')
    .trim();
}

function FadeItem({ index, children }: { index: number; children: React.ReactNode }) {
  return (
    <MotiView
      from={{ opacity: 0, translateY: 10 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', duration: 220, delay: index * 30 }}
    >
      {children}
    </MotiView>
  );
}

export default function TestSeriesCatalog() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>('exam');
  const [exam, setExam] = useState<ExamId | null>(null);
  const [series, setSeries] = useState<SeriesRow[]>([]);
  const [progress, setProgress] = useState<Record<string, SeriesProgress>>(() => ({ ...catalogCache.progress }));
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);
  const examRef = useRef(exam);
  examRef.current = exam;

  const examMeta = EXAMS.find((e) => e.id === exam) || null;
  const practiceConfig = useMemo(() => (exam ? getMockConfig(exam) : null), [exam]);
  const accentColor = examMeta?.color ?? '#00AFA5';

  const hydrateProgress = useCallback(async (rows: SeriesRow[]) => {
    if (!rows.length) return;
    const pairs = await Promise.all(
      rows.map(async (row) => {
        if (catalogCache.progress[row.id]) return [row.id, catalogCache.progress[row.id]] as const;
        const p = await TestSeriesService.getProgress(row.id);
        catalogCache.progress[row.id] = p;
        return [row.id, p] as const;
      }),
    );
    if (!mountedRef.current) return;
    setProgress((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
  }, []);

  const loadSeries = useCallback(async (nextExam: ExamId, opts?: { force?: boolean; quiet?: boolean }) => {
    const cached = catalogCache.byExam[nextExam];
    const fresh = cached && Date.now() - cached.at < CACHE_TTL_MS;
    if (cached?.rows?.length) {
      setSeries(cached.rows);
      setLoading(false);
    } else if (!opts?.quiet) {
      setLoading(true);
    }
    if (fresh && !opts?.force) {
      void hydrateProgress(cached!.rows);
      return;
    }
    try {
      const rows = await TestSeriesService.listPublished(nextExam);
      if (!mountedRef.current || examRef.current !== nextExam) return;
      catalogCache.byExam[nextExam] = { rows, at: Date.now() };
      setSeries(rows);
      setLoading(false);
      void hydrateProgress(rows);
    } catch (e) {
      console.warn('[TestSeries] load failed', e);
      if (mountedRef.current && examRef.current === nextExam) setLoading(false);
    }
  }, [hydrateProgress]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (examRef.current) void loadSeries(examRef.current, { quiet: true });
    }, [loadSeries]),
  );

  const selectExam = useCallback((id: ExamId) => {
    HapticService.selection();
    setExam(id);
    setStep('series');
    const hit = catalogCache.byExam[id];
    if (hit?.rows?.length) {
      setSeries(hit.rows);
      setLoading(false);
      void loadSeries(id, { quiet: true });
    } else {
      setSeries([]);
      void loadSeries(id);
    }
  }, [loadSeries]);

  const goBack = useCallback(() => {
    HapticService.selection();
    if (step === 'series') {
      setStep('exam');
      setExam(null);
      setSeries([]);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router, step]);

  const onRefresh = useCallback(() => {
    if (!exam) return;
    setRefreshing(true);
    void loadSeries(exam, { force: true, quiet: true }).finally(() => {
      if (mountedRef.current) setRefreshing(false);
    });
  }, [exam, loadSeries]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.bandTop} pointerEvents="none" />
      <View style={styles.bandMiddle} pointerEvents="none" />
      <View style={styles.bandBottom} pointerEvents="none" />

      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerSurface}>
          <TouchableOpacity onPress={goBack} style={styles.backBtn} activeOpacity={0.7}>
            <Ionicons name="arrow-back" size={18} color="#0F172A" />
          </TouchableOpacity>
          <View style={styles.headerMid}>
            <Text style={styles.headerTitle}>Test Series</Text>
            {examMeta ? (
              <Text style={[styles.breadcrumbText, { color: accentColor }]} numberOfLines={1}>
                {examMeta.name}
              </Text>
            ) : (
              <Text style={styles.headerSub}>Serious assessment</Text>
            )}
          </View>
          <View style={[styles.headerMark, { backgroundColor: accentColor }]}>
            <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scrollFlex}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          step === 'series' ? (
            <RefreshControl refreshing={refreshing} tintColor={accentColor} onRefresh={onRefresh} />
          ) : undefined
        }
      >
        <View style={styles.intro}>
          <Text style={styles.introTitle}>
            {step === 'exam' ? 'Choose your exam' : 'Choose a series'}
          </Text>
          <Text style={styles.introCopy}>
            {step === 'exam'
              ? 'Frozen papers. Real marking. Clear rank on first attempt.'
              : `Published COMPLETE series for ${examMeta?.label ?? ''}.`}
          </Text>
          {step === 'series' && series[0] ? (() => {
            const refreshInfo = contentRefreshLine(series[0].metadata);
            if (!refreshInfo) return null;
            return (
              <View style={styles.refreshRow}>
                {refreshInfo.fresh ? (
                  <View style={styles.updatedPill}>
                    <Text style={styles.updatedPillText}>Updated</Text>
                  </View>
                ) : null}
                <Text style={styles.refreshLine}>{refreshInfo.line}</Text>
              </View>
            );
          })() : null}
        </View>

        {step === 'exam' && (
          <View style={styles.examList}>
            {EXAMS.map((item, index) => (
              <FadeItem key={item.id} index={index}>
                <TouchableOpacity
                  style={[styles.examCard, { borderBottomColor: `${item.color}4D` }]}
                  onPress={() => selectExam(item.id)}
                  activeOpacity={0.76}
                >
                  <View style={[styles.examIconWrap, { backgroundColor: `${item.color}16` }]}>
                    <FontAwesome5 name={item.icon} size={19} color={item.color} solid />
                  </View>
                  <View style={styles.examBody}>
                    <Text style={styles.examName}>{item.name}</Text>
                    <Text style={styles.examDesc} numberOfLines={2}>{item.desc}</Text>
                  </View>
                  <View style={styles.examArrow}>
                    <Ionicons name="chevron-forward" size={18} color="#64748B" />
                  </View>
                </TouchableOpacity>
              </FadeItem>
            ))}
          </View>
        )}

        {step === 'series' && (
          loading && !series.length ? (
            <UnifiedLoader context="quiz" message="Loading series..." />
          ) : series.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="file-tray-outline" size={30} color="#64748B" />
              </View>
              <Text style={styles.emptyText}>No series yet</Text>
            </View>
          ) : (
            <View style={styles.examList}>
              {series.map((item, index) => {
                const p = progress[item.id];
                const done = p?.completed || 0;
                const total = p?.total || item.test_count || 0;
                const cardRefresh = contentRefreshLine(item.metadata);
                return (
                  <FadeItem key={item.id} index={index}>
                    <TouchableOpacity
                      style={[styles.examCard, { borderBottomColor: `${accentColor}40` }]}
                      onPress={() => {
                        HapticService.medium();
                        router.push(`/test-series/${item.id}`);
                      }}
                      activeOpacity={0.76}
                    >
                      <View style={[styles.examIconWrap, { backgroundColor: `${accentColor}16` }]}>
                        <Ionicons name="documents-outline" size={20} color={accentColor} />
                      </View>
                      <View style={styles.examBody}>
                        <View style={styles.titleRow}>
                          <Text style={[styles.examName, { flex: 1 }]} numberOfLines={2}>{cleanTitle(item.title)}</Text>
                          {cardRefresh?.fresh ? (
                            <View style={styles.updatedPill}>
                              <Text style={styles.updatedPillText}>Updated</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.examDesc}>
                          {item.test_count} tests · {item.total_duration_min} min
                          {done > 0 ? ` · ${done}/${total} done` : ''}
                          {item.is_free ? ' · Free' : ''}
                        </Text>
                        {cardRefresh ? (
                          <Text style={styles.cardRefreshLine}>{cardRefresh.line}</Text>
                        ) : null}
                      </View>
                      <View style={styles.examArrow}>
                        <Ionicons name="chevron-forward" size={18} color="#64748B" />
                      </View>
                    </TouchableOpacity>
                  </FadeItem>
                );
              })}

              {practiceConfig ? (
                <>
                  <View style={styles.practiceDivider}>
                    <View style={styles.practiceLine} />
                    <Text style={styles.practiceLabel}>QUICK PRACTICE</Text>
                    <View style={styles.practiceLine} />
                  </View>
                  <TouchableOpacity
                    style={[styles.examCard, { borderBottomColor: '#6366F140' }]}
                    onPress={() => {
                      HapticService.medium();
                      router.push(`/mock/${practiceConfig.examId}`);
                    }}
                    activeOpacity={0.76}
                  >
                    <View style={[styles.examIconWrap, { backgroundColor: '#EEF2FF' }]}>
                      <Ionicons name="timer-outline" size={20} color="#6366F1" />
                    </View>
                    <View style={styles.examBody}>
                      <Text style={styles.examName}>Exam-pattern practice</Text>
                      <Text style={styles.examDesc}>Live pools · not a ranked AIR paper</Text>
                    </View>
                    <View style={styles.examArrow}>
                      <Ionicons name="chevron-forward" size={18} color="#64748B" />
                    </View>
                  </TouchableOpacity>
                </>
              ) : null}
            </View>
          )
        )}
      </ScrollView>

      <View style={[styles.bottomGuard, { height: Math.max(insets.bottom, 16) }]} pointerEvents="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  bandTop: {
    position: 'absolute', top: -105, left: -45, right: -45, height: 215,
    backgroundColor: 'rgba(255,153,51,0.075)', transform: [{ rotate: '-7deg' }],
  },
  bandMiddle: {
    position: 'absolute', top: '38%', left: -60, right: -60, height: 130,
    backgroundColor: 'rgba(14,165,233,0.042)', transform: [{ rotate: '5deg' }],
  },
  bandBottom: {
    position: 'absolute', bottom: -100, left: -50, right: -50, height: 210,
    backgroundColor: 'rgba(19,136,8,0.06)', transform: [{ rotate: '6deg' }],
  },
  header: { paddingHorizontal: 16, paddingBottom: 8 },
  headerSurface: {
    flexDirection: 'row', alignItems: 'center', gap: 11, padding: 7, borderRadius: 24,
    backgroundColor: 'rgba(248,250,252,0.94)', borderWidth: 1, borderColor: 'rgba(15,23,42,0.06)',
  },
  backBtn: {
    width: 38, height: 38, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.95)',
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0',
  },
  headerMid: { flex: 1 },
  headerTitle: { fontSize: 16, fontFamily: 'Poppins-Bold', color: '#0F172A' },
  headerSub: { fontSize: 10.5, fontFamily: 'Inter-Medium', color: '#64748B', marginTop: -2 },
  breadcrumbText: { fontSize: 11, fontFamily: 'Poppins-SemiBold', marginTop: -1 },
  headerMark: {
    width: 38, height: 38, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  scrollFlex: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 14 },
  bottomGuard: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#FFFFFF' },
  intro: { marginBottom: 22, paddingHorizontal: 3 },
  introTitle: {
    fontFamily: 'Poppins-Bold', fontSize: 28, lineHeight: 34,
    color: '#0F172A', letterSpacing: -0.5,
  },
  introCopy: {
    marginTop: 6, maxWidth: 340, fontFamily: 'Inter-Medium',
    fontSize: 13, lineHeight: 19, color: '#64748B',
  },
  examList: { gap: 11 },
  examCard: {
    minHeight: 94, flexDirection: 'row', alignItems: 'center', gap: 13,
    backgroundColor: '#FFFFFF', borderRadius: 20, padding: 14,
    borderWidth: 1, borderColor: '#DCE5EE', borderBottomWidth: 3,
  },
  examBody: { flex: 1 },
  examIconWrap: { width: 48, height: 48, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  examName: { fontSize: 15, lineHeight: 20, fontFamily: 'Poppins-Bold', color: '#0F172A' },
  examDesc: { marginTop: 2, fontSize: 10.5, lineHeight: 15, fontFamily: 'Inter-Medium', color: '#64748B' },
  examArrow: {
    width: 34, height: 34, borderRadius: 12, justifyContent: 'center', alignItems: 'center',
    backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0',
  },
  practiceDivider: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 8 },
  practiceLine: { flex: 1, height: 1, backgroundColor: '#E2E8F0' },
  practiceLabel: { fontFamily: 'Poppins-Bold', fontSize: 8.5, letterSpacing: 0.8, color: '#94A3B8' },
  emptyState: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyIcon: {
    width: 64, height: 64, borderRadius: 22, backgroundColor: '#F1F5F9',
    alignItems: 'center', justifyContent: 'center',
  },
  emptyText: { fontSize: 14, fontFamily: 'Poppins-SemiBold', color: '#64748B' },
  refreshRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  refreshLine: { fontFamily: 'Inter-Medium', fontSize: 12, color: '#64748B' },
  cardRefreshLine: { marginTop: 3, fontFamily: 'Inter-Medium', fontSize: 10, color: '#64748B' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  updatedPill: {
    paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999,
    backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0',
  },
  updatedPillText: { fontFamily: 'Poppins-SemiBold', fontSize: 9, color: '#047857', letterSpacing: 0.2 },
});
