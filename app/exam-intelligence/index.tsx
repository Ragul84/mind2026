import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { MotiView } from 'moti';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showBrandAlert } from '@/components/ui/BrandAlert';
import { listTimeMachinePapers, TimeMachinePaperSummary } from '@/utils/timeMachine';
import { TopicStrengthService, TopicStrengthRow } from '@/utils/topicStrengthService';
import genome from '@/assets/data/exam-genome.json';
import { getHistory, subjectStandings, planFollowUp, PaperAttempt } from '@/utils/examReadiness';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';
import { RecoveryTaskSummary } from '@/utils/learnerIntelligenceTypes';
import { useFocusEffect } from 'expo-router';

type Tab = 'time' | 'genome' | 'readiness';
type Exam = 'UPSC' | 'TNPSC';

/** Learner evidence for a genome topic: only an explicit name overlap counts, and only with 5+ answers. */
function evidenceFor(topic: string, rows: TopicStrengthRow[]): TopicStrengthRow | undefined {
  const key = topic.toLowerCase().replace(/\band\b|&/g, ' ').split(/\s+/).filter((w) => w.length > 3);
  return rows.find((r) => {
    const t = r.topic.toLowerCase();
    return r.n >= 5 && key.length > 0 && key.every((w) => t.includes(w));
  });
}

export default function ExamIntelligence() {
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>(tabParam === 'genome' || tabParam === 'readiness' ? tabParam : 'time');
  const [exam, setExam] = useState<Exam>('TNPSC');

  const [papers, setPapers] = useState<TimeMachinePaperSummary[] | null>(null);
  const [paperError, setPaperError] = useState(false);
  const [strength, setStrength] = useState<TopicStrengthRow[]>([]);

  useEffect(() => {
    let alive = true;
    listTimeMachinePapers().then((p) => { if (alive) setPapers(p); }).catch(() => { if (alive) setPaperError(true); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    let alive = true;
    TopicStrengthService.computeForUser(exam, 200).then((r) => { if (alive) setStrength(r); }).catch(() => {});
    return () => { alive = false; };
  }, [exam]);

  const [history, setHistory] = useState<PaperAttempt[]>([]);
  const [recovery, setRecovery] = useState<RecoveryTaskSummary[]>([]);
  const [due, setDue] = useState<RecoveryTaskSummary[]>([]);
  useFocusEffect(React.useCallback(() => {
    let alive = true;
    getHistory().then((h) => { if (alive) setHistory(h); });
    Promise.all([
      LearnerIntelligenceService.getRecoveryQueue(20).catch(() => []),
      LearnerIntelligenceService.getDueRetentionChecks(20).catch(() => []),
      LearnerIntelligenceService.getDueAdaptiveRetentionPlans(20).catch(() => []),
    ]).then(([q, d, a]) => { if (alive) { setRecovery(q as RecoveryTaskSummary[]); setDue([...(d as RecoveryTaskSummary[]), ...(a as RecoveryTaskSummary[])]); } });
    return () => { alive = false; };
  }, []));
  const examHistory = history.filter((h) => h.exam === exam);
  const standings = subjectStandings(history, exam);
  const plan = planFollowUp(history, exam);
  const sat = new Set(examHistory.map((h) => h.name));
  const examPapers = useMemo(() => (papers || []).filter((p) => p.exam === exam), [papers, exam]);
  const g = (genome as any).exams.find((e: any) => e.exam === exam);
  const maxCount = g?.topics?.[0]?.count || 1;

  const start = (p: TimeMachinePaperSummary) => showBrandAlert({
    title: `${p.pattern.label} · ${p.year}`,
    message: `${p.pattern.patternNote}.\n\n${p.available} of ${p.pattern.officialCount} questions are available (the rest were dropped from the final key or need a figure). The timer starts as soon as you begin.`,
    icon: 'time-outline',
    buttons: [
      { text: 'Not now', style: 'cancel' },
      { text: 'Start the paper', onPress: () => router.push({ pathname: '/mock/[examId]', params: { examId: 'time-machine', exam: p.exam, year: String(p.year), source: p.sourceId } } as any) },
    ],
  });

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={styles.circle} onPress={() => router.back()} accessibilityLabel="Back"><Ionicons name="chevron-back" size={18} color="#475569" /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>EXAM INTELLIGENCE</Text>
          <Text style={styles.title}>Decode past papers</Text>
        </View>
      </View>

      <View style={styles.segRow}>
        {(['time', 'genome', 'readiness'] as Tab[]).map((t) => (
          <TouchableOpacity key={t} style={[styles.seg, tab === t && styles.segOn]} onPress={() => setTab(t)}>
            <Ionicons name={t === 'time' ? 'time-outline' : t === 'genome' ? 'analytics-outline' : 'speedometer-outline'} size={14} color={tab === t ? '#0F172A' : '#64748B'} />
            <Text style={[styles.segText, tab === t && styles.segTextOn]}>{t === 'time' ? 'Time Machine' : t === 'genome' ? 'Genome' : 'Readiness'}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.examRow}>
        {(['TNPSC', 'UPSC'] as Exam[]).map((e) => (
          <TouchableOpacity key={e} style={[styles.chip, exam === e && styles.chipOn]} onPress={() => setExam(e)}>
            <Text style={[styles.chipText, exam === e && styles.chipTextOn]}>{e}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
        {tab === 'readiness' ? (
          <>
            <Text style={styles.lead}>What you have shown so far in {exam}: papers sat, accuracy by subject, concepts you are recovering, and the next best step. It measures preparation, never your chances of selection.</Text>
            <View style={styles.statRow}>
              <View style={styles.stat}><Text style={styles.statNum}>{examHistory.filter((h) => h.kind === 'time-machine').length}</Text><Text style={styles.statLbl}>real papers sat</Text></View>
              <View style={styles.stat}><Text style={styles.statNum}>{recovery.length}</Text><Text style={styles.statLbl}>concepts in recovery</Text></View>
              <View style={styles.stat}><Text style={styles.statNum}>{due.length}</Text><Text style={styles.statLbl}>checks due</Text></View>
            </View>

            <Text style={styles.h}>Next best steps</Text>
            {due.slice(0, 2).map((t) => (
              <TouchableOpacity key={t.id} style={styles.action} onPress={() => router.push((t._isAdaptive ? `/adaptive-recovery/${t.concept.conceptId}?phase=delayed_retention` : `/recovery/${t.id}`) as any)}>
                <Ionicons name="refresh-circle-outline" size={20} color="#B45309" />
                <View style={{ flex: 1 }}><Text style={styles.actionTitle}>Retention check: {t.concept.name}</Text><Text style={styles.actionSub}>{t.reason}</Text></View>
                <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
              </TouchableOpacity>
            ))}
            {plan ? (
              <TouchableOpacity style={styles.action} onPress={() => router.push({ pathname: '/mock/[examId]', params: { examId: 'follow-up', exam } } as any)}>
                <Ionicons name="infinite-outline" size={20} color="#0F766E" />
                <View style={{ flex: 1 }}><Text style={styles.actionTitle}>Your next practice paper</Text><Text style={styles.actionSub}>50 real PYQs, weighted to {plan.weights.slice(0, 2).map((w) => w.subject).join(' and ')}{plan.retest ? `, with ${plan.retest} of your earlier misses` : ''}. Generated practice, not an official paper.</Text></View>
                <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
              </TouchableOpacity>
            ) : (
              <View style={styles.action}><Ionicons name="information-circle-outline" size={20} color="#94A3B8" /><Text style={[styles.actionSub, { flex: 1 }]}>Sit one real paper in Time Machine to unlock your personalised follow-up paper.</Text></View>
            )}
            {(() => { const next = examPapers.find((p) => !sat.has(`${p.pattern.label} · ${p.year}`)); return next ? (
              <TouchableOpacity style={styles.action} onPress={() => start(next)}>
                <Ionicons name="time-outline" size={20} color="#0F172A" />
                <View style={{ flex: 1 }}><Text style={styles.actionTitle}>Sit {next.pattern.label} {next.year}</Text><Text style={styles.actionSub}>A real paper you have not sat yet.</Text></View>
                <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
              </TouchableOpacity>) : null; })()}

            <Text style={styles.h}>Accuracy by subject</Text>
            {standings.length === 0 && <Text style={styles.empty}>No papers sat yet in {exam}.</Text>}
            {standings.slice().reverse().map((s) => (
              <View key={s.subject} style={styles.mRow}>
                <Text style={styles.mName} numberOfLines={1}>{s.subject}</Text>
                <View style={styles.track}><View style={[styles.fill, { width: `${s.accuracy * 100}%`, backgroundColor: s.accuracy < 0.5 ? '#F59E0B' : '#00D4C7' }]} /></View>
                <Text style={styles.mVal}>{Math.round(s.accuracy * 100)}%</Text>
              </View>
            ))}
            {examHistory.length > 0 && <Text style={styles.h}>Papers sat</Text>}
            {examHistory.slice(0, 8).map((h) => (
              <View key={h.id} style={styles.hist}><Text style={styles.histName} numberOfLines={1}>{h.name}</Text><Text style={styles.histScore}>{Math.round(h.score * 10) / 10}/{h.maxMarks}</Text></View>
            ))}
            <Text style={styles.foot}>Papers you sit are kept on this device. Recovery and retention come from your learning record across MindGains.</Text>
          </>
        ) : tab === 'time' ? (
          <>
            <Text style={styles.lead}>Sit a real past paper as it was set: the original questions, its timing and marking, scored with the commission's final answer key.</Text>
            {!papers && !paperError && <ActivityIndicator color="#00D4C7" style={{ marginTop: 32 }} />}
            {paperError && <Text style={styles.empty}>Could not load the papers. Check your connection and try again.</Text>}
            {papers && examPapers.length === 0 && <Text style={styles.empty}>No complete {exam} papers are ready for Time Machine yet.</Text>}
            {examPapers.map((p, i) => (
              <MotiView key={p.sourceId} from={{ opacity: 0, translateY: 6 }} animate={{ opacity: 1, translateY: 0 }} transition={{ type: 'timing', duration: 220, delay: Math.min(i, 8) * 30 }}>
                <TouchableOpacity style={styles.paper} activeOpacity={0.85} onPress={() => start(p)}>
                  <View style={styles.year}><Text style={styles.yearText}>{p.year}</Text></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.paperName}>{p.pattern.label}</Text>
                    <Text style={styles.paperMeta}>{p.pattern.patternNote}</Text>
                  </View>
                  <Ionicons name="play-circle" size={26} color="#00D4C7" />
                </TouchableOpacity>
              </MotiView>
            ))}
            <Text style={styles.foot}>Only complete papers with official keys appear here. Cutoff comparisons will be added only where the commission has published official cutoffs.</Text>
          </>
        ) : (
          <>
            <Text style={styles.lead}>The topics the commission keeps returning to, counted from {g?.questions?.toLocaleString('en-IN')} official-key {exam} questions ({g?.fromYear}–{g?.toYear}). Where you have practised a topic, your own accuracy appears beside it.</Text>
            {g?.topics?.map((t: any) => {
              const ev = evidenceFor(t.topic, strength);
              return (
                <View key={`${t.subject}-${t.topic}`} style={styles.gRow}>
                  <View style={styles.gHead}>
                    <Text style={styles.gName} numberOfLines={1}>{t.topic}</Text>
                    <Text style={styles.gCount}>{t.count}</Text>
                  </View>
                  <Text style={styles.gSub}>{t.subject} · asked in {t.years.length} {t.years.length === 1 ? 'year' : 'years'}</Text>
                  <View style={styles.track}><View style={[styles.fill, { width: `${(t.count / maxCount) * 100}%` }]} /></View>
                  {ev
                    ? <Text style={[styles.ev, ev.recentAccuracy < 0.6 && { color: '#B45309' }]}>Your accuracy {Math.round(ev.recentAccuracy * 100)}% over {ev.n} answers{ev.recentAccuracy < 0.6 ? ' · recover this' : ''}</Text>
                    : <Text style={styles.evNone}>Not enough practice yet to show your accuracy</Text>}
                </View>
              );
            })}
            <Text style={styles.foot}>{(genome as any).method} Historical frequency is context, not a prediction of future questions.</Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 10, backgroundColor: '#FFFFFF' },
  circle: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  kicker: { fontFamily: 'Poppins-Bold', fontSize: 10.5, letterSpacing: 0.9, color: '#0F766E' },
  title: { fontFamily: 'Poppins-Bold', fontSize: 20, color: '#0F172A' },
  segRow: { flexDirection: 'row', gap: 6, marginHorizontal: 16, marginTop: 12, backgroundColor: '#EEF2F6', borderRadius: 14, padding: 4 },
  seg: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 11 },
  segOn: { backgroundColor: '#FFFFFF' },
  segText: { fontFamily: 'Poppins-SemiBold', fontSize: 13, color: '#64748B' },
  segTextOn: { color: '#0F172A' },
  examRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF' },
  chipOn: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  chipText: { fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: '#475569' },
  chipTextOn: { color: '#FFFFFF' },
  lead: { fontFamily: 'Poppins-Regular', fontSize: 13.5, lineHeight: 20, color: '#475569', marginBottom: 14 },
  empty: { fontFamily: 'Poppins-Medium', fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 28 },
  paper: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  year: { width: 54, height: 44, borderRadius: 12, backgroundColor: '#F0FDFC', alignItems: 'center', justifyContent: 'center' },
  yearText: { fontFamily: 'Poppins-Bold', fontSize: 15, color: '#0F766E' },
  paperName: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: '#0F172A' },
  paperMeta: { fontFamily: 'Poppins-Regular', fontSize: 11.5, color: '#64748B', marginTop: 1 },
  foot: { fontFamily: 'Poppins-Regular', fontSize: 11.5, lineHeight: 17, color: '#94A3B8', marginTop: 16 },
  statRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  stat: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  statNum: { fontFamily: 'Poppins-Bold', fontSize: 22, color: '#0F172A' },
  statLbl: { fontFamily: 'Poppins-Regular', fontSize: 11, color: '#64748B' },
  h: { fontFamily: 'Poppins-Bold', fontSize: 14, color: '#0F172A', marginTop: 18, marginBottom: 8 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, marginBottom: 8, borderWidth: 1, borderColor: '#E2E8F0' },
  actionTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 13.5, color: '#0F172A' },
  actionSub: { fontFamily: 'Poppins-Regular', fontSize: 11.5, lineHeight: 16, color: '#64748B' },
  mRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 5 },
  mName: { width: 120, fontFamily: 'Poppins-Medium', fontSize: 12.5, color: '#0F172A' },
  mVal: { width: 40, textAlign: 'right', fontFamily: 'Poppins-SemiBold', fontSize: 12, color: '#475569' },
  hist: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  histName: { flex: 1, fontFamily: 'Poppins-Regular', fontSize: 12.5, color: '#334155' },
  histScore: { fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: '#0F172A' },
  gRow: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, marginBottom: 9, borderWidth: 1, borderColor: '#E2E8F0' },
  gHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gName: { flex: 1, fontFamily: 'Poppins-SemiBold', fontSize: 14, color: '#0F172A' },
  gCount: { fontFamily: 'Poppins-Bold', fontSize: 14, color: '#0F172A' },
  gSub: { fontFamily: 'Poppins-Regular', fontSize: 11.5, color: '#64748B', marginBottom: 8 },
  track: { height: 8, borderRadius: 4, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: '#0F172A' },
  ev: { fontFamily: 'Poppins-Medium', fontSize: 11.5, color: '#0F766E', marginTop: 8 },
  evNone: { fontFamily: 'Poppins-Regular', fontSize: 11.5, color: '#94A3B8', marginTop: 8 },
});
