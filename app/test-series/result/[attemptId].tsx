import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UnifiedLoader } from '@/components/ui/UnifiedLoader';
import { TestAttemptService } from '@/utils/testAttemptService';
import { TestSeriesService } from '@/utils/testSeriesService';
import type { DimensionScore, SpeedBandCounts, TestAttemptResultPayload } from '@/utils/testSeriesTypes';
import PostMockDiagnosis from '@/components/assessment/PostMockDiagnosis';

type Dimension = 'subject_scores' | 'topic_scores' | 'section_scores';
const DIMENSION_QUERY: Record<Dimension, 'subject' | 'topic' | 'section'> = {
  subject_scores: 'subject',
  topic_scores: 'topic',
  section_scores: 'section',
};
const formatScore = (score: number) => (Number.isInteger(score) ? String(score) : score.toFixed(2));
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
const labelOf = (row: DimensionScore) => row.dimension || row.label || row.key || 'Unclassified';

function accentFor(exam: string) {
  if (exam === 'ssc') return '#6366F1';
  if (exam === 'tnpsc') return '#D97706';
  return '#00AFA5';
}

export default function SeriousTestResult() {
  const { attemptId } = useLocalSearchParams<{ attemptId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<TestAttemptResultPayload | null>(null);
  const [exam, setExam] = useState('');
  const [loading, setLoading] = useState(true);
  const [dimension, setDimension] = useState<Dimension>('subject_scores');

  const load = useCallback(async () => {
    setLoading(true);
    const payload = await TestAttemptService.getResult(String(attemptId || ''));
    setData(payload);
    if (payload?.test?.series_id) {
      const series = await TestSeriesService.getSeries(String(payload.test.series_id));
      setExam(series?.exam || '');
    } else {
      setExam('');
    }
    setLoading(false);
  }, [attemptId]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(
    () => (data ? ((data.attempt[dimension] || []) as DimensionScore[]) : []),
    [data, dimension],
  );

  const accent = accentFor(exam);

  if (loading) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="dark-content" />
        <UnifiedLoader fullScreen context="quiz" message="Building your analysis..." />
      </View>
    );
  }

  if (!data) {
    return (
      <View style={[styles.container, styles.center]}>
        <StatusBar barStyle="dark-content" />
        <Ionicons name="alert-circle-outline" size={34} color="#94A3B8" />
        <Text style={styles.emptyText}>This result is unavailable.</Text>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.link}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const a = data.attempt;
  const rank = data.rank;
  const scorePct = Math.round(Number(a.percentage || 0) * 100);
  const accuracy = Math.round(Number(a.accuracy || 0) * 100);
  const bands = (a.speed_bands || {}) as SpeedBandCounts;
  const speedTotal =
    (bands.fast_correct || 0) + (bands.slow_correct || 0) + (bands.fast_wrong || 0) + (bands.slow_wrong || 0);
  const insight =
    (bands.fast_wrong || 0) >= Math.max(3, speedTotal * 0.25)
      ? 'Fast mistakes are costing marks. Slow down before committing to an option.'
      : (bands.slow_correct || 0) > (bands.fast_correct || 0)
        ? 'Your accuracy is holding, but correct answers are taking longer than your paper median.'
        : 'Your speed and accuracy were balanced on this attempt.';
  const slowAccurate = rows
    .filter((row) => Number(row.accuracy || 0) >= 0.75 && Number(row.avg_response_ms || 0) > 0)
    .sort((left, right) => Number(right.avg_response_ms || 0) - Number(left.avg_response_ms || 0))[0];
  const costlyDimension = rows
    .filter((row) => Number(row.incorrect || 0) >= 2)
    .sort((left, right) => Number(left.net_marks || 0) - Number(right.net_marks || 0))[0];
  const dimensionInsight = costlyDimension
    ? `${labelOf(costlyDimension)} cost the most marks (${costlyDimension.incorrect} incorrect). Review those questions first.`
    : slowAccurate
      ? `You were accurate in ${labelOf(slowAccurate)}, but it was your slowest reliable area.`
      : null;

  const openDimensionReview = (row: DimensionScore) => {
    const kind = DIMENSION_QUERY[dimension];
    router.push(
      `/test-series/review/${String(attemptId)}?dimension=${kind}&value=${encodeURIComponent(labelOf(row))}`,
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.bandTop} pointerEvents="none" />
      <View style={styles.bandMiddle} pointerEvents="none" />
      <View style={styles.bandBottom} pointerEvents="none" />

      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerSurface}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.replace(`/test-series/test/${data.test.id}`)}
            activeOpacity={0.7}
          >
            <Ionicons name="close" size={18} color="#0F172A" />
          </TouchableOpacity>
          <View style={styles.headerMid}>
            <Text style={styles.headerTitle}>Test analysis</Text>
            <Text style={[styles.breadcrumbText, { color: accent }]} numberOfLines={1}>
              {data.test.title}
            </Text>
          </View>
          <TouchableOpacity style={[styles.headerMark, { backgroundColor: accent }]} activeOpacity={0.7}>
            <Ionicons name="share-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scrollFlex}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <Text style={styles.introTitle}>
            {formatScore(Number(a.net_score))}
            <Text style={styles.introScoreMax}> / {formatScore(Number(a.max_marks))}</Text>
          </Text>
          <Text style={styles.introCopy}>
            {scorePct}% of maximum marks · {accuracy}% accuracy · {formatTime(Number(a.duration_sec))}
          </Text>
        </View>

        <View style={[styles.card, { borderBottomColor: `${accent}40` }]}>
          <View style={styles.heroStats}>
            <HeroStat label="Accuracy" value={`${accuracy}%`} />
            <View style={styles.heroDivider} />
            <HeroStat label="Time" value={formatTime(Number(a.duration_sec))} />
            <View style={styles.heroDivider} />
            <HeroStat label="Attempted" value={`${a.attempted}/${Number(a.attempted) + Number(a.skipped)}`} />
          </View>
        </View>

        {rank.rank != null ? (
          <View style={[styles.rankCard, { borderBottomColor: '#7C3AED40' }]}>
            <View style={styles.rankIcon}>
              <Ionicons name="podium" size={22} color="#FFFFFF" />
            </View>
            <View style={styles.rankCopy}>
              <Text style={styles.rankLabel}>ALL-INDIA RANK</Text>
              <Text style={styles.rankValue}>
                #{rank.rank}
                <Text style={styles.rankTotal}> of {rank.total_participants}</Text>
              </Text>
            </View>
            <View style={styles.percentile}>
              <Text style={styles.percentileValue}>
                {Number(rank.percentile).toFixed(Number(rank.percentile) % 1 ? 1 : 0)}
              </Text>
              <Text style={styles.percentileLabel}>percentile</Text>
            </View>
          </View>
        ) : data.test.rank_eligible ? (
          <View style={styles.rankNote}>
            <Ionicons name="information-circle-outline" size={17} color="#64748B" />
            <Text style={styles.rankNoteText}>
              AIR uses the first attempt on this exact frozen paper. This retake is saved for improvement tracking.
            </Text>
          </View>
        ) : null}

        <View style={styles.markGrid}>
          <SmallMetric accent={accent} color="#16A34A" label="Correct" value={a.correct} />
          <SmallMetric accent={accent} color="#DC2626" label="Incorrect" value={a.wrong} />
          <SmallMetric accent={accent} color="#64748B" label="Skipped" value={a.skipped} />
          <SmallMetric
            accent={accent}
            color="#D97706"
            label="Negative"
            value={`-${formatScore(Number(a.negative_marks))}`}
          />
        </View>

        <PostMockDiagnosis attemptId={String(attemptId)} />

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitleTight}>Performance breakdown</Text>
          <Text style={styles.sectionSub}>Tap a dimension to compare</Text>
        </View>
        <View style={styles.tabs}>
          {(
            [
              ['subject_scores', 'Subject'],
              ['topic_scores', 'Topic'],
              ['section_scores', 'Section'],
            ] as [Dimension, string][]
          ).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={[styles.tab, dimension === key && { backgroundColor: accent, borderColor: accent }]}
              onPress={() => setDimension(key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabText, dimension === key && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.analysisList}>
          {rows.length ? (
            rows.map((row) => {
              const pct = Math.round(Number(row.accuracy || 0) * 100);
              return (
                <TouchableOpacity
                  key={labelOf(row)}
                  style={[styles.analysisRow, { borderBottomColor: `${accent}40` }]}
                  activeOpacity={0.75}
                  onPress={() => openDimensionReview(row)}
                >
                  <View style={styles.analysisTop}>
                    <Text style={styles.analysisName} numberOfLines={1}>
                      {labelOf(row)}
                    </Text>
                    <View style={styles.analysisScoreRow}>
                      <Text style={[styles.analysisScore, { color: accent }]}>
                        {formatScore(Number(row.net_marks))} marks
                      </Text>
                      <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
                    </View>
                  </View>
                  <View style={styles.bar}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${Math.max(0, Math.min(100, pct))}%`,
                          backgroundColor: pct >= 75 ? '#16A34A' : pct >= 50 ? '#D97706' : '#DC2626',
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.analysisMeta}>
                    <Text style={styles.analysisMetaText}>
                      {row.correct} correct · {row.incorrect} wrong · {row.skipped} skipped
                    </Text>
                    <Text style={styles.analysisMetaText}>
                      {pct}% · {row.avg_response_ms == null ? '—' : `${Math.round(row.avg_response_ms / 1000)}s/q`}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={[styles.emptyAnalysis, { borderBottomColor: `${accent}40` }]}>
              <Text style={styles.muted}>
                No {dimension.replace('_scores', '')} breakdown was available for this paper.
              </Text>
            </View>
          )}
        </View>
        {dimensionInsight ? (
          <View style={styles.dimensionInsight}>
            <Ionicons name="analytics-outline" size={17} color="#4338CA" />
            <Text style={styles.dimensionInsightText}>{dimensionInsight}</Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Speed × accuracy</Text>
        <View style={[styles.speedCard, { borderBottomColor: `${accent}40` }]}>
          <View style={styles.speedGrid}>
            <SpeedCell color="#DCFCE7" textColor="#15803D" label="Fast + correct" value={bands.fast_correct || 0} />
            <SpeedCell color="#DBEAFE" textColor="#1D4ED8" label="Slow + correct" value={bands.slow_correct || 0} />
            <SpeedCell color="#FEF3C7" textColor="#B45309" label="Fast + wrong" value={bands.fast_wrong || 0} />
            <SpeedCell color="#FEE2E2" textColor="#B91C1C" label="Slow + wrong" value={bands.slow_wrong || 0} />
          </View>
          <View style={[styles.insight, { backgroundColor: `${accent}14` }]}>
            <Ionicons name="bulb-outline" size={18} color={accent} />
            <Text style={[styles.insightText, { color: accent }]}>{insight}</Text>
          </View>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.reviewButton, { backgroundColor: accent }]}
            onPress={() => router.push(`/test-series/review/${String(attemptId)}`)}
            activeOpacity={0.84}
          >
            <Ionicons name="reader-outline" size={18} color="#FFFFFF" />
            <Text style={styles.reviewText}>Review questions</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.retakeButton, { backgroundColor: `${accent}16` }]}
            onPress={() => router.replace(`/test-series/test/${data.test.id}`)}
            activeOpacity={0.84}
          >
            <Ionicons name="refresh" size={17} color={accent} />
            <Text style={[styles.retakeText, { color: accent }]}>Attempt history</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <View style={[styles.bottomGuard, { height: Math.max(insets.bottom, 16) }]} pointerEvents="none" />
    </View>
  );
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.heroStat}>
      <Text style={styles.heroStatValue}>{value}</Text>
      <Text style={styles.heroStatLabel}>{label}</Text>
    </View>
  );
}

function SmallMetric({
  accent,
  color,
  label,
  value,
}: {
  accent: string;
  color: string;
  label: string;
  value: string | number;
}) {
  return (
    <View style={[styles.smallMetric, { borderBottomColor: `${accent}40` }]}>
      <View style={[styles.metricDot, { backgroundColor: color }]} />
      <Text style={[styles.smallValue, { color }]}>{value}</Text>
      <Text style={styles.smallLabel}>{label}</Text>
    </View>
  );
}

function SpeedCell({
  color,
  textColor,
  label,
  value,
}: {
  color: string;
  textColor: string;
  label: string;
  value: number;
}) {
  return (
    <View style={[styles.speedCell, { backgroundColor: color }]}>
      <Text style={[styles.speedValue, { color: textColor }]}>{value}</Text>
      <Text style={[styles.speedLabel, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 11, padding: 24 },
  muted: { fontFamily: 'Inter-Medium', fontSize: 12.5, color: '#64748B', textAlign: 'center' },
  emptyText: { fontSize: 14, fontFamily: 'Poppins-SemiBold', color: '#64748B', textAlign: 'center' },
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
  intro: { marginBottom: 16, paddingHorizontal: 3 },
  introTitle: {
    fontFamily: 'Poppins-Bold',
    fontSize: 34,
    lineHeight: 40,
    color: '#0F172A',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  introScoreMax: { fontSize: 18, color: '#94A3B8', letterSpacing: 0 },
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
  heroStats: { flexDirection: 'row', alignItems: 'center' },
  heroStat: { flex: 1, alignItems: 'center' },
  heroStatValue: { fontFamily: 'Poppins-Bold', fontSize: 14, color: '#0F172A' },
  heroStatLabel: { fontFamily: 'Inter-Medium', fontSize: 9.5, color: '#94A3B8' },
  heroDivider: { width: 1, height: 27, backgroundColor: '#E2E8F0' },
  rankCard: {
    marginTop: 12,
    padding: 15,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    borderBottomWidth: 3,
  },
  rankIcon: {
    width: 43,
    height: 43,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#7C3AED',
  },
  rankCopy: { flex: 1 },
  rankLabel: { fontFamily: 'Poppins-Bold', fontSize: 9.5, letterSpacing: 0.7, color: '#6D28D9' },
  rankValue: { fontFamily: 'Poppins-Bold', fontSize: 22, color: '#0F172A' },
  rankTotal: { fontSize: 11, color: '#64748B' },
  percentile: {
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 11,
    backgroundColor: '#F5F3FF',
  },
  percentileValue: { fontFamily: 'Poppins-Bold', fontSize: 16, color: '#7C3AED' },
  percentileLabel: { fontFamily: 'Inter-Medium', fontSize: 8.5, color: '#64748B' },
  rankNote: {
    marginTop: 12,
    padding: 13,
    borderRadius: 15,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#F1F5F9',
  },
  rankNoteText: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 11, lineHeight: 16, color: '#64748B' },
  markGrid: { flexDirection: 'row', gap: 7, marginTop: 12 },
  smallMetric: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    borderBottomWidth: 3,
  },
  metricDot: { width: 6, height: 6, borderRadius: 3 },
  smallValue: { marginTop: 3, fontFamily: 'Poppins-Bold', fontSize: 15 },
  smallLabel: { fontFamily: 'Inter-Medium', fontSize: 8.5, color: '#64748B' },
  sectionHead: { marginTop: 23 },
  sectionTitle: { marginTop: 22, fontFamily: 'Poppins-Bold', fontSize: 16, color: '#0F172A' },
  sectionTitleTight: { fontFamily: 'Poppins-Bold', fontSize: 16, color: '#0F172A' },
  sectionSub: { fontFamily: 'Inter-Medium', fontSize: 10.5, color: '#64748B' },
  tabs: { flexDirection: 'row', gap: 7, marginTop: 9 },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
  },
  tabText: { fontFamily: 'Poppins-SemiBold', fontSize: 10.5, color: '#64748B' },
  tabTextActive: { color: '#FFFFFF' },
  analysisList: { gap: 8, marginTop: 9 },
  analysisRow: {
    padding: 13,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    borderBottomWidth: 3,
  },
  analysisTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  analysisName: { flex: 1, fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: '#0F172A' },
  analysisScoreRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  analysisScore: { fontFamily: 'Poppins-Bold', fontSize: 11 },
  bar: { height: 5, marginTop: 8, borderRadius: 3, overflow: 'hidden', backgroundColor: '#EDF2F6' },
  barFill: { height: '100%', borderRadius: 3 },
  analysisMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 7 },
  analysisMetaText: { fontFamily: 'Inter-Medium', fontSize: 8.8, color: '#64748B' },
  emptyAnalysis: {
    padding: 18,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    borderBottomWidth: 3,
  },
  dimensionInsight: {
    marginTop: 9,
    padding: 11,
    borderRadius: 13,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#EEF2FF',
  },
  dimensionInsightText: {
    flex: 1,
    fontFamily: 'Inter-SemiBold',
    fontSize: 10.5,
    lineHeight: 16,
    color: '#4338CA',
  },
  speedCard: {
    marginTop: 9,
    padding: 13,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    borderBottomWidth: 3,
  },
  speedGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  speedCell: { width: '48.5%', padding: 11, borderRadius: 13 },
  speedValue: { fontFamily: 'Poppins-Bold', fontSize: 18 },
  speedLabel: { fontFamily: 'Inter-SemiBold', fontSize: 9.5 },
  insight: { flexDirection: 'row', gap: 8, marginTop: 12, padding: 11, borderRadius: 12 },
  insightText: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 10.5, lineHeight: 16 },
  actions: { gap: 9, marginTop: 22 },
  reviewButton: {
    height: 50,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewText: { fontFamily: 'Poppins-Bold', fontSize: 13, color: '#FFFFFF' },
  retakeButton: {
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retakeText: { fontFamily: 'Poppins-Bold', fontSize: 12.5 },
});
