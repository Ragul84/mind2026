import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { MotiView } from 'moti';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UnifiedLoader } from '@/components/ui/UnifiedLoader';
import { HapticService } from '@/utils/hapticService';
import { QuizExam, QuizSubject, QuizTopic, RedisService } from '@/utils/redisService';
import { PyqInsightsService, type PyqTopicInsight } from '@/utils/pyqInsightsService';
import { NextBestActionCard } from '@/components/intelligence/NextBestActionCard';

type Step = 'exam' | 'subject' | 'topic';


const SUBJECT_PALETTES = [
  { strong: '#0F766E', soft: '#CCFBF1' },
  { strong: '#2563EB', soft: '#DBEAFE' },
  { strong: '#D97706', soft: '#FEF3C7' },
  { strong: '#7C3AED', soft: '#EDE9FE' },
  { strong: '#DC2626', soft: '#FEE2E2' },
  { strong: '#15803D', soft: '#DCFCE7' },
  { strong: '#C2410C', soft: '#FFEDD5' },
  { strong: '#475569', soft: '#E2E8F0' },
] as const;

function FadeItem({ index, children, style }: { index: number; children: React.ReactNode; style?: object }) {
  return (
    <MotiView
      style={style}
      from={{ opacity: 0, translateY: 10 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', duration: 220, delay: index * 30 }}
    >
      {children}
    </MotiView>
  );
}

export default function QuizHub() {
  const router = useRouter();
  const params = useLocalSearchParams<{ exam?: string; subject?: string }>();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>('exam');
  const [exam, setExam] = useState<QuizExam | null>(null);
  const [subject, setSubject] = useState<QuizSubject | null>(null);
  const [exams, setExams] = useState<QuizExam[]>([]);
  const [subjects, setSubjects] = useState<(QuizSubject & { topicCount?: number })[]>([]);
  const [topics, setTopics] = useState<(QuizTopic & { pyqInsight?: PyqTopicInsight })[]>([]);
  const [loading, setLoading] = useState(true);
  const [subLoading, setSubLoading] = useState(false);
  const breadcrumbOpacity = useRef(new Animated.Value(0)).current;
  // Deep-link (from the home Quick Practice carousel): jump straight to a subject.
  const deepLinkedRef = useRef(false);
  const pendingSubjectRef = useRef<string | null>(null);

  useEffect(() => {
    Animated.timing(breadcrumbOpacity, {
      toValue: exam ? 1 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [breadcrumbOpacity, exam]);

  useEffect(() => {
    let mounted = true;
    RedisService.getExams()
      .then((data) => {
        if (mounted) setExams(data);
      })
      .catch((error) => console.warn('[QuizHub] Failed to load exams:', error))
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectExam = useCallback(async (nextExam: QuizExam) => {
    HapticService.selection();
    setExam(nextExam);
    setSubject(null);
    setStep('subject');
    setSubLoading(true);
    try {
      const data = await RedisService.getSubjects(nextExam.id);
      const dataWithCounts = await Promise.all(
        data.map(async (item) => {
          const topicList = await RedisService.getTopics(nextExam.id, item.id);
          return { ...item, topicCount: topicList.length };
        }),
      );
      setSubjects(dataWithCounts);
    } catch (error) {
      console.warn('[QuizHub] Failed to load subjects:', error);
    } finally {
      setSubLoading(false);
    }
  }, []);

  const handleSelectSubject = useCallback(async (nextSubject: QuizSubject) => {
    if (!exam) return;
    HapticService.selection();
    setSubject(nextSubject);
    setStep('topic');
    setSubLoading(true);
    try {
      const topicList = await RedisService.getTopics(exam.id, nextSubject.id);
      const [topicsWithCounts, insights] = await Promise.all([
        Promise.all(topicList.map(async (topic) => {
          const isSchoolExam = exam.id === 'ncert' || exam.id === 'samacheer';
          // Prefer topic.redisKey (same rule as handleSelectTopic) so Env/CA
          // full quiz:subject:* overrides are not mangled by subject+suffix.
          const subjectKey = isSchoolExam
            ? (topic.redisKey ?? topic.id)
            : (topic.redisKey ?? nextSubject.redisKey ?? topic.id);
          const isFullRedisKey = String(subjectKey).startsWith('quiz:subject:');
          const finalKey = isSchoolExam
            ? (isFullRedisKey ? subjectKey : `${subjectKey}:${exam.id}:${nextSubject.id}`)
            : (isFullRedisKey ? subjectKey : `${subjectKey}:${exam.id}:${topic.id}`);
          const questionCount = await RedisService.getQuestionCount(finalKey);
          return {
            ...topic,
            questionCount: (() => { const designed = topic.questionCount || 25; return questionCount > 0 ? Math.min(questionCount, designed) : designed; })(),
          };
        })),
        PyqInsightsService.getTopicInsights(exam.id, nextSubject.name, 200),
      ]);
      const normalizeTopic = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      setTopics(topicsWithCounts.map((topic) => ({
        ...topic,
        pyqInsight: insights.find((insight) => normalizeTopic(insight.topic) === normalizeTopic(topic.name)),
      })));
    } catch (error) {
      console.warn('[QuizHub] Failed to load topics:', error);
    } finally {
      setSubLoading(false);
    }
  }, [exam]);

  // Once exams are loaded, if we arrived with ?exam=&subject=, select the exam
  // and remember the subject to pick as soon as that exam's subjects load.
  useEffect(() => {
    if (deepLinkedRef.current || loading || !exams.length) return;
    const exId = String(params.exam || '');
    const subId = String(params.subject || '');
    if (!exId || !subId) return;
    const targetExam = exams.find((e) => e.id === exId);
    if (!targetExam) return;
    deepLinkedRef.current = true;
    pendingSubjectRef.current = subId;
    void handleSelectExam(targetExam);
  }, [loading, exams, params.exam, params.subject, handleSelectExam]);

  // When the deep-linked exam's subjects arrive, advance into the subject.
  useEffect(() => {
    const subId = pendingSubjectRef.current;
    if (!subId || !exam || !subjects.length) return;
    const targetSub = subjects.find((s) => s.id === subId);
    pendingSubjectRef.current = null;
    if (targetSub) void handleSelectSubject(targetSub);
  }, [subjects, exam, handleSelectSubject]);

  const handleSelectTopic = useCallback((topic: QuizTopic) => {
    HapticService.medium();
    const isSchoolExam = exam?.id === 'ncert' || exam?.id === 'samacheer';
    // A topic's own redisKey (when set) overrides its parent subject's default —
    // that's the whole point of the field (e.g. RRB's "History & Culture" topic,
    // filed under the "General Awareness" subject, needs the real "history" pool,
    // not General Awareness's default "current_affairs" pool). Previously
    // subject.redisKey always won here regardless, so a topic override could
    // never actually take effect for any competitive exam.
    const subjectKey = isSchoolExam
      ? (topic.redisKey ?? topic.id)
      : (topic.redisKey ?? subject?.redisKey ?? topic.id);
    const isFullRedisKey = String(subjectKey).startsWith('quiz:subject:');
    const finalKey = isSchoolExam
      ? (isFullRedisKey ? subjectKey : `${subjectKey}:${exam?.id}:${subject?.id}`)
      // A topic override can also point straight at an already-populated bare
      // pool (e.g. 'quiz:subject:history') instead of a per-exam composite
      // that was never ingested — use it as-is rather than appending
      // ':examId:topicId' onto it.
      : (isFullRedisKey ? subjectKey : `${subjectKey}:${exam?.id}:${topic.id}`);

    const designed = (() => {
      const n = Number(topic.questionCount);
      if (Number.isFinite(n) && n > 0 && n <= 60) return n;
      return 25;
    })();
    router.push({
      pathname: '/quiz-hub/configure',
      params: {
        topicName: topic.name,
        subjectName: subject?.name ?? '',
        redisKey: finalKey,
        designedCount: String(designed),
        difficulty: topic.difficulty ?? '',
        sourceType: topic.sourceType ?? '',
        examId: exam?.id ?? '',
        subjectId: subject?.id ?? '',
        topicId: topic.id ?? '',
      },
    });
  }, [exam, router, subject]);

  const goBack = useCallback(() => {
    HapticService.selection();
    if (step === 'topic') {
      setStep('subject');
      setTopics([]);
      setSubject(null);
    } else if (step === 'subject') {
      setStep('exam');
      setSubjects([]);
      setExam(null);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }, [router, step]);


  useFocusEffect(
    useCallback(() => {
      const onHardwareBack = () => {
        goBack();
        return true; // consume — don't pop past hub steps
      };
      const sub = BackHandler.addEventListener('hardwareBackPress', onHardwareBack);
      return () => sub.remove();
    }, [goBack])
  );

  const isSchool = exam?.id === 'ncert' || exam?.id === 'samacheer';
  const accentColor = exam?.color ?? '#00AFA5';
  const stepLabel =
    step === 'exam'
      ? 'Choose your exam'
      : step === 'subject'
        ? (isSchool ? 'Choose your class' : 'Choose a subject')
        : (isSchool ? `${subject?.name} · Choose a topic` : 'Choose a topic');
  const stepCopy =
    step === 'exam'
      ? 'Pick your exam, subject and topic.'
      : step === 'subject'
        ? (isSchool ? 'Your class sets the syllabus and question level.' : `Explore the complete ${exam?.name ?? ''} syllabus.`)
        : 'Tap a topic to start.';

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.bandTop} pointerEvents="none" />
      <View style={styles.bandMiddle} pointerEvents="none" />
      <View style={styles.bandBottom} pointerEvents="none" />

      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerSurface}>
          <TouchableOpacity onPress={goBack} style={styles.backBtn} activeOpacity={0.7}>
            <Ionicons name="arrow-back" size={19} color="#0F172A" />
          </TouchableOpacity>
          <View style={styles.headerMid}>
            <Text style={styles.headerTitle}>Quiz Hub</Text>
            {exam ? (
              <Animated.View style={{ opacity: breadcrumbOpacity }}>
                <Text style={[styles.breadcrumbText, { color: accentColor }]} numberOfLines={1}>
                  {exam.name}{subject ? ` / ${subject.name}` : ''}
                </Text>
              </Animated.View>
            ) : (
              <Text style={styles.headerSub}>Practice library</Text>
            )}
          </View>
          <View style={styles.headerMark}>
            <Ionicons name="sparkles" size={17} color="#FFFFFF" />
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scrollFlex}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <UnifiedLoader context="quiz" message="Loading quiz hub..." />
        ) : (
          <MotiView key={step} from={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 180 }}>
            <View style={styles.intro}>
              <Text style={styles.introTitle}>{stepLabel}</Text>
              <Text style={styles.introCopy}>{stepCopy}</Text>
            </View>

            {/* Exam picker only: MIGA recommendation, Test Series, Weak & due and PYQ shortcuts removed from Quiz Hub */}

            {step === 'exam' && (
              <View style={styles.examList}>
                {exams.map((item, index) => {
                  const locked = !!item.comingSoon;
                  return (
                    <FadeItem key={item.id} index={index}>
                      <TouchableOpacity
                        style={[styles.examCard, { borderBottomColor: `${item.color}4D` }, locked && { opacity: 0.5 }]}
                        onPress={() => { if (!locked) handleSelectExam(item); }}
                        activeOpacity={locked ? 1 : 0.76}
                        disabled={locked}
                      >
                        <View style={[styles.examIconWrap, { backgroundColor: `${item.color}16` }]}>
                          <FontAwesome5 name={item.icon} size={19} color={item.color} />
                        </View>
                        <View style={styles.examBody}>
                          <Text style={styles.examName}>{item.name}</Text>
                          {locked ? (
                            <View style={[styles.diffBadge, { backgroundColor: '#F1F5F9', marginTop: 4 }]}>
                              <Text style={[styles.diffText, { color: '#64748B' }]}>Coming soon</Text>
                            </View>
                          ) : (
                            <Text style={styles.examDesc} numberOfLines={2}>{item.desc}</Text>
                          )}
                        </View>
                        {!locked && (
                          <View style={styles.examArrow}>
                            <Ionicons name="chevron-forward" size={18} color="#64748B" />
                          </View>
                        )}
                      </TouchableOpacity>
                    </FadeItem>
                  );
                })}
              </View>
            )}

            {step === 'subject' && (
              <View style={styles.subjectList}>
                {subLoading ? (
                  <UnifiedLoader context="quiz" message="Loading subjects..." />
                ) : subjects.map((item, index) => {
                  const palette = SUBJECT_PALETTES[index % SUBJECT_PALETTES.length];
                  const classNumber = item.name.match(/\d+/)?.[0];
                  return (
                    <FadeItem key={item.id} index={index}>
                      <TouchableOpacity
                        style={[
                          styles.examCard,
                          { borderBottomColor: `${palette.strong}40` },
                        ]}
                        onPress={() => handleSelectSubject(item)}
                        activeOpacity={0.76}
                      >
                        <View style={[styles.examIconWrap, { backgroundColor: palette.soft }]}>
                          {isSchool && classNumber ? (
                            <Text style={[styles.classIconNum, { color: palette.strong }]}>{classNumber}</Text>
                          ) : (
                            <FontAwesome5 name={item.icon} size={19} color={palette.strong} />
                          )}
                        </View>
                        <View style={styles.examBody}>
                          <Text style={styles.examName}>{item.name}</Text>
                          {isSchool ? (
                            <Text style={styles.examDesc} numberOfLines={2}>
                              {typeof item.topicCount === 'number' && item.topicCount > 0
                                ? `${item.topicCount} topics · Open syllabus`
                                : 'Open syllabus'}
                            </Text>
                          ) : (
                            typeof item.topicCount === 'number' && item.topicCount > 0 ? (
                              <Text style={styles.examDesc}>{item.topicCount} topics</Text>
                            ) : null
                          )}
                        </View>
                        <View style={styles.examArrow}>
                          <Ionicons name="chevron-forward" size={18} color="#64748B" />
                        </View>
                      </TouchableOpacity>
                    </FadeItem>
                  );
                })}
              </View>
            )}

            {step === 'topic' && (
              <View style={styles.topicList}>
                {subLoading ? (
                  <UnifiedLoader context="quiz" message="Loading topics..." />
                ) : topics.length === 0 ? (
                  <View style={styles.emptyState}>
                    <View style={styles.emptyIcon}>
                      <Ionicons name="folder-open-outline" size={30} color="#64748B" />
                    </View>
                    <Text style={styles.emptyText}>No topics found</Text>
                  </View>
                ) : topics.map((item, index) => {
                  const palette = SUBJECT_PALETTES[index % SUBJECT_PALETTES.length];
                  const locked = !!item.comingSoon;
                  return (
                    <FadeItem key={item.id} index={index}>
                      <TouchableOpacity
                        style={[
                          styles.topicRow,
                          { borderBottomColor: `${palette.strong}40` },
                          locked && { opacity: 0.5 },
                        ]}
                        onPress={() => { if (!locked) handleSelectTopic(item); }}
                        activeOpacity={locked ? 1 : 0.76}
                        disabled={locked}
                      >
                        <View style={[styles.topicIcon, { backgroundColor: palette.soft }]}>
                          <Ionicons name="reader-outline" size={18} color={palette.strong} />
                        </View>
                        <View style={styles.topicLeft}>
                          <Text style={styles.topicName} numberOfLines={2}>{item.name}</Text>
                          <View style={styles.topicMeta}>
                            {locked ? (
                              <View style={[styles.diffBadge, { backgroundColor: '#F1F5F9' }]}>
                                <Text style={[styles.diffText, { color: '#64748B' }]}>Coming soon</Text>
                              </View>
                            ) : (
                              <>
                                {item.sourceLabel ? (
                                  <View style={[styles.diffBadge, { backgroundColor: item.sourceType === 'shaalaa' ? 'rgba(99,102,241,0.12)' : 'rgba(15,118,110,0.12)' }]}>
                                    <Text style={[styles.diffText, { color: item.sourceType === 'shaalaa' ? '#6366F1' : '#0F766E' }]}>{item.sourceLabel}</Text>
                                  </View>
                                ) : null}
                                {item.pyqInsight && item.pyqInsight.band !== 'unknown' ? (
                                  <View style={[styles.diffBadge, { backgroundColor: item.pyqInsight.band === 'high' ? '#FEF3C7' : '#EEF2FF' }]}>
                                    <Text style={[styles.diffText, { color: item.pyqInsight.band === 'high' ? '#B45309' : '#4F46E5' }]}>
                                      {item.pyqInsight.band === 'high' ? 'High' : item.pyqInsight.band === 'medium' ? 'Medium' : 'Low'} PYQ frequency
                                    </Text>
                                  </View>
                                ) : null}
                              </>
                            )}
                          </View>
                        </View>
                        {!locked && (
                          <View style={[styles.playBtn, { backgroundColor: palette.strong }]}>
                            <Ionicons name="play" size={12} color="#FFFFFF" style={{ marginLeft: 2 }} />
                          </View>
                        )}
                      </TouchableOpacity>
                    </FadeItem>
                  );
                })}
              </View>
            )}
          </MotiView>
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
    width: 38, height: 38, borderRadius: 14, backgroundColor: '#00AFA5',
    alignItems: 'center', justifyContent: 'center',
  },
  scrollFlex: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 14 },
  // Anchored strip matching the screen background, always covering the true
  // bottom edge (Android system nav / gesture bar area). Content padding alone
  // only helps once a screen actually scrolls; this guarantees a clean solid
  // backdrop even on short, non-scrolling screens (e.g. the NCERT class grid).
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
  assessmentShelf: { gap: 9, marginBottom: 20 },
  assessmentCard: { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: 19, borderWidth: 1, borderBottomWidth: 3 },
  seriesCard: { backgroundColor: '#F0FDFA', borderColor: '#BCEBE6', borderBottomColor: '#5EEAD4' },
  masteryCard: { backgroundColor: '#F5F3FF', borderColor: '#DDD6FE', borderBottomColor: '#A78BFA' },
  assessmentIcon: { width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  assessmentBody: { flex: 1 }, assessmentEyebrow: { fontFamily: 'Poppins-Bold', fontSize: 8.5, letterSpacing: 0.7, color: '#0F766E' }, assessmentTitle: { fontFamily: 'Poppins-Bold', fontSize: 15, color: '#0F172A' }, assessmentCopy: { fontFamily: 'Inter-Medium', fontSize: 10.5, color: '#64748B' },
  assessmentMiniRow: { flexDirection: 'row', gap: 9 }, assessmentMini: { flex: 1, minHeight: 59, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DCE5EE' }, miniTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 11.5, color: '#0F172A' }, miniCopy: { fontFamily: 'Inter-Medium', fontSize: 9, color: '#94A3B8' },
  practiceDivider: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 8 }, practiceLine: { flex: 1, height: 1, backgroundColor: '#E2E8F0' }, practiceLabel: { fontFamily: 'Poppins-Bold', fontSize: 8.5, letterSpacing: 0.8, color: '#94A3B8' },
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
  classIconNum: { fontFamily: 'Poppins-Bold', fontSize: 20, lineHeight: 24 },
  subjectList: { gap: 10 },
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
  emptyState: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyIcon: {
    width: 64, height: 64, borderRadius: 22, backgroundColor: '#F1F5F9',
    alignItems: 'center', justifyContent: 'center',
  },
  emptyText: { fontSize: 14, fontFamily: 'Poppins-SemiBold', color: '#64748B' },
});
