import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MotiView } from 'moti';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UnifiedLoader } from '@/components/ui/UnifiedLoader';
import { HapticService } from '@/utils/hapticService';
import { RedisService } from '@/utils/redisService';
import { useAuthContext } from '@/components/AuthProvider';
import QuizBookmarksService from '@/utils/quizBookmarksService';
import QuestionExposureService from '@/utils/questionExposureService';

const COUNT_CHIPS = [5, 10, 15, 25, 50] as const;
const DIFF_OPTIONS = ['mixed', 'easy', 'medium', 'hard'] as const;
type SelectionMode = 'all' | 'unseen' | 'incorrect' | 'bookmarked';

export default function QuizConfigureScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuthContext();
  const params = useLocalSearchParams<{
    topicName?: string;
    subjectName?: string;
    redisKey?: string;
    designedCount?: string;
    difficulty?: string;
    sourceType?: string;
    examId?: string;
    subjectId?: string;
    topicId?: string;
  }>();

  const redisKey = typeof params.redisKey === 'string' ? params.redisKey : '';
  const topicName = typeof params.topicName === 'string' ? params.topicName : 'Topic';
  const subjectName = typeof params.subjectName === 'string' ? params.subjectName : '';
  const sourceType = typeof params.sourceType === 'string' ? params.sourceType : '';
  const designedCount = Number(params.designedCount || 25) || 25;

  const [supply, setSupply] = useState(0);
  const [loading, setLoading] = useState(true);
  const [count, setCount] = useState(15);
  const [timed, setTimed] = useState(true);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('all');
  const [difficulty, setDifficulty] = useState<string>('mixed');
  const [diffAvailability, setDiffAvailability] = useState<Record<string, boolean>>({
    mixed: true,
    easy: false,
    medium: false,
    hard: false,
  });
  const [tablesAvailable, setTablesAvailable] = useState({ bookmarks: false, exposures: false });
  const [bookmarkCount, setBookmarkCount] = useState(0);
  const [incorrectCount, setIncorrectCount] = useState(0);
  const [seenCount, setSeenCount] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const n = redisKey ? await RedisService.getQuestionCount(redisKey) : 0;
        if (!alive) return;
        const effectiveSupply = n > 0 ? n : designedCount;
        setSupply(effectiveSupply);
        const preferred = COUNT_CHIPS.filter((c) => c <= effectiveSupply);
        setCount(preferred.length ? preferred[preferred.length - 1] : Math.min(15, effectiveSupply || 15));

        // Probe difficulty metadata (soft / best-effort)
        const probes: Record<string, boolean> = { mixed: true, easy: false, medium: false, hard: false };
        if (redisKey) {
          await Promise.all(
            (['easy', 'medium', 'hard'] as const).map(async (d) => {
              try {
                const qs = await RedisService.getQuestions(redisKey, 5, d, sourceType || undefined);
                probes[d] = (qs || []).length >= 2;
              } catch {
                probes[d] = false;
              }
            }),
          );
        }
        if (!alive) return;
        setDiffAvailability(probes);

        const uid = user?.id;
        if (uid) {
          const [bmOk, exOk] = await Promise.all([
            QuizBookmarksService.checkTablesAvailable(),
            QuestionExposureService.checkTablesAvailable(),
          ]);
          if (!alive) return;
          setTablesAvailable({ bookmarks: bmOk, exposures: exOk });
          if (bmOk) {
            const ids = await QuizBookmarksService.listIds(uid);
            setBookmarkCount(ids.length);
          }
          if (exOk) {
            const [seen, incorrect] = await Promise.all([
              QuestionExposureService.getSeenIds(uid),
              QuestionExposureService.getIncorrectIds(uid),
            ]);
            setSeenCount(seen.length);
            setIncorrectCount(incorrect.length);
          }
        }
      } catch (e) {
        console.warn('[QuizConfigure] load failed', e);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [redisKey, designedCount, sourceType, user?.id]);

  const availableCounts = useMemo(
    () => COUNT_CHIPS.filter((c) => c <= Math.max(supply, 1)),
    [supply],
  );

  const selectionDisabled: Record<SelectionMode, { disabled: boolean; reason?: string }> = useMemo(() => {
    const authed = !!user?.id;
    return {
      all: { disabled: false },
      unseen: {
        disabled: !authed || !tablesAvailable.exposures,
        reason: !authed
          ? 'Sign in required'
          : !tablesAvailable.exposures
            ? 'Exposure tracking unavailable'
            : seenCount === 0
              ? 'No seen history yet — all questions are unseen'
              : undefined,
      },
      incorrect: {
        disabled: !authed || !tablesAvailable.exposures || incorrectCount === 0,
        reason: !authed
          ? 'Sign in required'
          : !tablesAvailable.exposures
            ? 'Exposure tracking unavailable'
            : incorrectCount === 0
              ? 'No incorrect answers yet'
              : undefined,
      },
      bookmarked: {
        disabled: !authed || !tablesAvailable.bookmarks || bookmarkCount === 0,
        reason: !authed
          ? 'Sign in required'
          : !tablesAvailable.bookmarks
            ? 'Bookmarks unavailable'
            : bookmarkCount === 0
              ? 'No bookmarks yet'
              : undefined,
      },
    };
  }, [user?.id, tablesAvailable, bookmarkCount, incorrectCount, seenCount]);

  const startQuiz = useCallback(() => {
    HapticService.medium();
    const diffParam = difficulty === 'mixed' ? '' : difficulty;
    router.replace({
      pathname: '/quiz/reader',
      params: {
        topicName,
        subjectName,
        redisKey,
        questionCount: String(count),
        difficulty: diffParam,
        sourceType,
        timed: timed ? '1' : '0',
        selectionMode,
        examId: typeof params.examId === 'string' ? params.examId : '',
        subjectId: typeof params.subjectId === 'string' ? params.subjectId : '',
        topicId: typeof params.topicId === 'string' ? params.topicId : '',
      },
    });
  }, [
    router,
    topicName,
    subjectName,
    redisKey,
    count,
    difficulty,
    sourceType,
    timed,
    selectionMode,
    params.examId,
    params.subjectId,
    params.topicId,
  ]);

  if (loading) {
    return (
      <View style={styles.container}>
        <UnifiedLoader context="quiz" message="Preparing quiz..." />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.bandTop} pointerEvents="none" />
      <View style={styles.bandMiddle} pointerEvents="none" />

      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerSurface}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} activeOpacity={0.7}>
            <Ionicons name="arrow-back" size={19} color="#0F172A" />
          </TouchableOpacity>
          <View style={styles.headerMid}>
            <Text style={styles.headerTitle}>Configure quiz</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {subjectName ? `${subjectName} · ${topicName}` : topicName}
            </Text>
          </View>
          <View style={styles.headerMark}>
            <FontAwesome5 name="sliders-h" size={14} color="#FFFFFF" />
          </View>
        </View>
      </View>

      <ScrollView style={styles.scrollFlex} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 100 }]}>
        <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={{ type: 'timing', duration: 220 }}>
          <Text style={styles.sectionLabel}>Questions</Text>
          <Text style={styles.sectionHint}>{supply > 0 ? `${supply} available in pool` : 'Using designed count'}</Text>
          <View style={styles.chipRow}>
            {availableCounts.map((c) => {
              const on = count === c;
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.chip, on && styles.chipOn]}
                  onPress={() => { HapticService.selection(); setCount(c); }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{c}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 22 }]}>Mode</Text>
          <View style={styles.chipRow}>
            {[
              { id: true, label: 'Timed', icon: 'timer-outline' as const },
              { id: false, label: 'Normal', icon: 'infinite-outline' as const },
            ].map((m) => {
              const on = timed === m.id;
              return (
                <TouchableOpacity
                  key={String(m.id)}
                  style={[styles.modeChip, on && styles.chipOn]}
                  onPress={() => { HapticService.selection(); setTimed(m.id); }}
                  activeOpacity={0.8}
                >
                  <Ionicons name={m.icon} size={15} color={on ? '#FFFFFF' : '#0F766E'} />
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{m.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.sectionLabel, { marginTop: 22 }]}>Selection</Text>
          <View style={styles.selectionCol}>
            {(
              [
                { id: 'all' as const, label: 'All', icon: 'albums-outline' as const },
                { id: 'unseen' as const, label: 'Unseen', icon: 'eye-off-outline' as const },
                { id: 'incorrect' as const, label: 'Incorrect', icon: 'close-circle-outline' as const },
                { id: 'bookmarked' as const, label: 'Bookmarked', icon: 'bookmark-outline' as const },
              ] as const
            ).map((opt) => {
              const meta = selectionDisabled[opt.id];
              const on = selectionMode === opt.id;
              const disabled = meta.disabled && opt.id !== 'all';
              // unseen with no history is still usable (everything is unseen)
              const hardDisable =
                opt.id === 'all'
                  ? false
                  : opt.id === 'unseen'
                    ? !user?.id || !tablesAvailable.exposures
                    : meta.disabled;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.selectRow, on && styles.selectRowOn, hardDisable && styles.selectRowDisabled]}
                  disabled={hardDisable}
                  onPress={() => { HapticService.selection(); setSelectionMode(opt.id); }}
                  activeOpacity={0.8}
                >
                  <View style={[styles.selectIcon, on && { backgroundColor: '#CCFBF1' }]}>
                    <Ionicons name={opt.icon} size={16} color={on ? '#0F766E' : '#64748B'} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.selectLabel, on && { color: '#0F766E' }]}>{opt.label}</Text>
                    {hardDisable && meta.reason ? (
                      <Text style={styles.selectHint}>{meta.reason}</Text>
                    ) : opt.id === 'incorrect' && incorrectCount > 0 ? (
                      <Text style={styles.selectHint}>{incorrectCount} to revisit</Text>
                    ) : opt.id === 'bookmarked' && bookmarkCount > 0 ? (
                      <Text style={styles.selectHint}>{bookmarkCount} saved</Text>
                    ) : null}
                  </View>
                  {on && <Ionicons name="checkmark-circle" size={18} color="#00AFA5" />}
                </TouchableOpacity>
              );
            })}
          </View>

          {(diffAvailability.easy || diffAvailability.medium || diffAvailability.hard) && (
            <>
              <Text style={[styles.sectionLabel, { marginTop: 22 }]}>Difficulty</Text>
              <View style={styles.chipRow}>
                {DIFF_OPTIONS.map((d) => {
                  if (d !== 'mixed' && !diffAvailability[d]) return null;
                  const on = difficulty === d;
                  const label = d === 'mixed' ? 'Mixed' : d[0].toUpperCase() + d.slice(1);
                  return (
                    <TouchableOpacity
                      key={d}
                      style={[styles.chip, on && styles.chipOn]}
                      onPress={() => { HapticService.selection(); setDifficulty(d); }}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}
        </MotiView>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <TouchableOpacity style={styles.startBtn} onPress={startQuiz} activeOpacity={0.9}>
          <Text style={styles.startText}>Start · {count}Q · {timed ? 'Timed' : 'Normal'}</Text>
          <Ionicons name="play" size={16} color="#FFFFFF" style={{ marginLeft: 2 }} />
        </TouchableOpacity>
      </View>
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
  headerMark: {
    width: 38, height: 38, borderRadius: 14, backgroundColor: '#00AFA5',
    alignItems: 'center', justifyContent: 'center',
  },
  scrollFlex: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 10 },
  sectionLabel: { fontFamily: 'Poppins-Bold', fontSize: 14, color: '#0F172A', marginBottom: 4 },
  sectionHint: { fontFamily: 'Inter-Medium', fontSize: 11, color: '#64748B', marginBottom: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minWidth: 52, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center',
  },
  modeChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14,
    backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0',
  },
  chipOn: { backgroundColor: '#00AFA5', borderColor: '#00AFA5' },
  chipText: { fontFamily: 'Poppins-SemiBold', fontSize: 13, color: '#334155' },
  chipTextOn: { color: '#FFFFFF' },
  selectionCol: { gap: 8 },
  selectRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64,
    backgroundColor: '#FFFFFF', borderRadius: 18, padding: 12,
    borderWidth: 1, borderColor: '#DCE5EE', borderBottomWidth: 3,
  },
  selectRowOn: { borderColor: '#99F6E4', backgroundColor: '#F0FDFA' },
  selectRowDisabled: { opacity: 0.45 },
  selectIcon: {
    width: 40, height: 40, borderRadius: 14, backgroundColor: '#F1F5F9',
    alignItems: 'center', justifyContent: 'center',
  },
  selectLabel: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: '#0F172A' },
  selectHint: { fontFamily: 'Inter-Medium', fontSize: 11, color: '#64748B', marginTop: 2 },
  footer: {
    paddingHorizontal: 16, paddingTop: 10,
    borderTopWidth: 1, borderTopColor: '#F1F5F9', backgroundColor: '#FFFFFF',
  },
  startBtn: {
    height: 52, borderRadius: 16, backgroundColor: '#00AFA5',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  startText: { fontFamily: 'Poppins-Bold', fontSize: 15, color: '#FFFFFF' },
});
