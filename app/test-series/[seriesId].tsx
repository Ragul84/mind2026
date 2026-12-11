import React, { useCallback, useRef, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MotiView } from 'moti';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UnifiedLoader } from '@/components/ui/UnifiedLoader';
import { HapticService } from '@/utils/hapticService';
import { TestAttemptService } from '@/utils/testAttemptService';
import { TestSeriesService, type SeriesProgress, type SeriesRow, type TestRow } from '@/utils/testSeriesService';
import { contentRefreshLine } from '@/utils/testSeriesBatchMeta';

type TestState = { attempts: number; lastScore: number | null };

function formatMarks(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function cleanTitle(title: string) {
  return title
    .replace(/\s*—\s*COMPLETE TEST SERIES/i, '')
    .replace(/\s+TEST SERIES$/i, '')
    .trim();
}

function accentFor(exam: string) {
  if (exam === 'ssc') return '#6366F1';
  if (exam === 'tnpsc') return '#D97706';
  return '#00AFA5';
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

export default function SeriesDetail() {
  const { seriesId } = useLocalSearchParams<{ seriesId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [series, setSeries] = useState<SeriesRow | null>(null);
  const [tests, setTests] = useState<TestRow[]>([]);
  const [progress, setProgress] = useState<SeriesProgress>({ completed: 0, total: 0, averageScore: null, bestPercentile: null });
  const [states, setStates] = useState<Record<string, TestState>>({});
  const [loading, setLoading] = useState(true);
  const loadedId = useRef<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    const id = String(seriesId || '');
    if (!id) return;
    if (!quiet || loadedId.current !== id) setLoading(true);
    const [seriesRow, testRows, progressRow] = await Promise.all([
      TestSeriesService.getSeries(id),
      TestSeriesService.listTests(id),
      TestSeriesService.getProgress(id),
    ]);
    setSeries(seriesRow);
    setTests(testRows);
    setProgress(progressRow);
    loadedId.current = id;
    setLoading(false);
    void Promise.all(
      testRows.map(async (test) => {
        const attempts = await TestAttemptService.listAttempts(test.id);
        return [
          test.id,
          {
            attempts: attempts.length,
            lastScore: attempts.length ? Math.round(Number(attempts[0].percentage || 0) * 100) : null,
          },
        ] as const;
      }),
    ).then((pairs) => setStates(Object.fromEntries(pairs)));
  }, [seriesId]);

  useFocusEffect(
    useCallback(() => {
      void load(loadedId.current === String(seriesId || ''));
    }, [load, seriesId]),
  );

  if (loading && !series) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <UnifiedLoader fullScreen context="quiz" message="Loading series..." />
      </View>
    );
  }

  if (!series) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={styles.emptyText}>Series unavailable</Text>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.link}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const accent = accentFor(series.exam);
  const done = progress.completed || 0;
  const total = progress.total || tests.length || series.test_count || 0;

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
            <Text style={styles.headerTitle}>Test Series</Text>
            <Text style={[styles.breadcrumbText, { color: accent }]} numberOfLines={1}>
              {series.exam.toUpperCase()} · {done}/{total} done
            </Text>
          </View>
          <View style={[styles.headerMark, { backgroundColor: accent }]}>
            <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scrollFlex}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <Text style={styles.introTitle}>{cleanTitle(series.title)}</Text>
          <Text style={styles.introCopy}>
            {tests.length} tests · tap one to open instructions
            {progress.averageScore != null ? ` · avg ${Math.round(progress.averageScore)}%` : ''}
          </Text>
          {(() => {
            const batchRefresh = contentRefreshLine(series.metadata);
            if (!batchRefresh) return null;
            return (
              <View style={styles.refreshRow}>
                {batchRefresh.fresh ? (
                  <View style={styles.updatedPill}>
                    <Text style={styles.updatedPillText}>Updated</Text>
                  </View>
                ) : null}
                <Text style={styles.refreshLine}>{batchRefresh.line}</Text>
              </View>
            );
          })()}
        </View>

        <View style={styles.topicList}>
          {tests.map((test, index) => {
            const state = states[test.id];
            const completed = Boolean(state?.attempts);
            return (
              <FadeItem key={test.id} index={index}>
                <TouchableOpacity
                  style={[styles.topicRow, { borderBottomColor: `${accent}40` }]}
                  onPress={() => {
                    HapticService.selection();
                    router.push(`/test-series/test/${test.id}`);
                  }}
                  activeOpacity={0.76}
                >
                  <View style={[styles.topicIcon, { backgroundColor: `${accent}16` }]}>
                    {completed ? (
                      <Ionicons name="checkmark" size={18} color={accent} />
                    ) : (
                      <Text style={[styles.indexText, { color: accent }]}>{String(index + 1).padStart(2, '0')}</Text>
                    )}
                  </View>
                  <View style={styles.topicLeft}>
                    <Text style={styles.topicName} numberOfLines={2}>{test.title}</Text>
                    <View style={styles.topicMeta}>
                      <View style={[styles.diffBadge, { backgroundColor: '#F1F5F9' }]}>
                        <Text style={[styles.diffText, { color: '#64748B' }]}>
                          {test.question_count}Q · {test.duration_min}m · {formatMarks(test.max_marks)} marks
                        </Text>
                      </View>
                      {test.rank_eligible ? (
                        <View style={[styles.diffBadge, { backgroundColor: 'rgba(15,118,110,0.12)' }]}>
                          <Text style={[styles.diffText, { color: '#0F766E' }]}>AIR</Text>
                        </View>
                      ) : null}
                      {completed && state?.lastScore != null ? (
                        <View style={[styles.diffBadge, { backgroundColor: `${accent}18` }]}>
                          <Text style={[styles.diffText, { color: accent }]}>{state.lastScore}%</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <View style={[styles.playBtn, { backgroundColor: accent }]}>
                    <Ionicons name="play" size={12} color="#FFFFFF" style={{ marginLeft: 2 }} />
                  </View>
                </TouchableOpacity>
              </FadeItem>
            );
          })}
        </View>
      </ScrollView>

      <View style={[styles.bottomGuard, { height: Math.max(insets.bottom, 16) }]} pointerEvents="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  refreshRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, marginBottom: 4 },
  refreshLine: { fontFamily: 'Inter-Medium', fontSize: 12, color: '#64748B' },
  updatedPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#A7F3D0' },
  updatedPillText: { fontFamily: 'Poppins-SemiBold', fontSize: 9, color: '#047857' },
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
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
  topicList: { gap: 9 },
  topicRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 74,
    backgroundColor: '#FFFFFF', borderRadius: 20, padding: 11,
    borderWidth: 1, borderColor: '#DCE5EE', borderBottomWidth: 3,
  },
  topicIcon: { width: 42, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  topicLeft: { flex: 1, paddingRight: 6 },
  topicName: { fontSize: 13.5, lineHeight: 18, fontFamily: 'Poppins-SemiBold', color: '#0F172A', marginBottom: 5 },
  topicMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  diffBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 },
  diffText: { fontSize: 10, fontFamily: 'Poppins-Bold' },
  playBtn: { width: 34, height: 34, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  indexText: { fontFamily: 'Poppins-Bold', fontSize: 13 },
  emptyText: { fontSize: 14, fontFamily: 'Poppins-SemiBold', color: '#64748B' },
  link: { fontFamily: 'Poppins-Bold', color: '#0F766E' },
});
