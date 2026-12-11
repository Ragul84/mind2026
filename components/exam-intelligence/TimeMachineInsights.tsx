import React, { useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { MockPaper, MockAnswers, isMockAnswerCorrect } from '@/utils/mockService';
import { recordTimeMachineAnswers } from '@/utils/timeMachine';
import { savePaperAttempt } from '@/utils/examReadiness';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';
import { useAuthContext } from '@/components/AuthProvider';

/** Result card for a Time Machine paper: subject-wise outcome under the official key. No cutoff, no rank. */
export default function TimeMachineInsights({ paper, answers, score }: { paper: MockPaper; answers: MockAnswers; score: number }) {
  const router = useRouter();
  const { user } = useAuthContext();
  const sentRef = useRef(false);
  // Reverse Learning: feed every counted answer into the learner engine once (signed-in learners only).
  useEffect(() => {
    if (sentRef.current) return;
    sentRef.current = true;
    void savePaperAttempt(paper, answers, score, paper.config.examId === 'follow-up' ? 'follow-up' : 'time-machine');
    if (!user?.id) return;
    void recordTimeMachineAnswers(paper, answers, (input) => LearnerIntelligenceService.recordQuestionEvent(input));
  }, [paper, answers, user?.id]);
  const wrongCount = paper.questions.filter((q) => { const a = answers[q.index]; return a != null && !isMockAnswerCorrect(q, a); }).length;
  const subjects = useMemo(() => {
    const m = new Map<string, { total: number; attempted: number; correct: number }>();
    for (const q of paper.questions) {
      const name = q.tm?.subject || 'Other';
      const s = m.get(name) || { total: 0, attempted: 0, correct: 0 };
      s.total++;
      const a = answers[q.index];
      if (a != null) { s.attempted++; if (isMockAnswerCorrect(q, a)) s.correct++; }
      m.set(name, s);
    }
    return [...m.entries()].map(([name, s]) => ({ name, ...s, acc: s.attempted ? s.correct / s.attempted : 0 }))
      .sort((a, b) => b.total - a.total);
  }, [paper, answers]);

  const officialCount = Number((paper.config as any).officialCount || paper.totalQuestions);
  const missingCount = Math.max(0, officialCount - paper.totalQuestions);
  const nullifiedCount = paper.questions.filter((q) => q.tm?.nullified && (q.accepted_indices?.length || 0) >= (q.options?.length || 4)).length;
  // Strongest / weakest need enough evidence: at least 3 attempted questions in the subject.
  const ranked = subjects.filter((s) => s.attempted >= 3).sort((a, b) => b.acc - a.acc);
  const strongest = ranked[0];
  const weakest = ranked.length > 1 ? ranked[ranked.length - 1] : undefined;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}><Ionicons name="time-outline" size={18} color="#FFFFFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>{paper.config.examId === 'follow-up' ? 'GENERATED PRACTICE PAPER' : 'TIME MACHINE'}</Text>
          <Text style={styles.note}>{paper.config.examId === 'follow-up'
            ? 'Built from real PYQs with official keys, weighted towards your weakest subjects. It is practice, not an official paper or a prediction.'
            : `Real ${paper.config.name} paper, scored with the commission's final answer key. Cutoffs are not shown because we only show officially published ones.`}</Text>
          {missingCount > 0 && <Text style={styles.note}>{missingCount} of the commission's {officialCount} questions could not be included (missing passage or figure), so this paper is scored out of {paper.totalQuestions} questions, {paper.maxMarks} marks.</Text>}
          {nullifiedCount > 0 && <Text style={styles.note}>{nullifiedCount} {nullifiedCount === 1 ? 'question was' : 'questions were'} marked "ALL" in the final key. You get the mark if you answered it; the commission has not published how unanswered candidates are treated.</Text>}
        </View>
      </View>

      {(strongest || weakest) && (
        <View style={styles.pair}>
          {strongest && <View style={styles.pairItem}><Text style={styles.pairLabel}>Strongest</Text><Text style={styles.pairValue} numberOfLines={1}>{strongest.name}</Text><Text style={styles.pairSub}>{Math.round(strongest.acc * 100)}% of {strongest.attempted}</Text></View>}
          {weakest && <View style={[styles.pairItem, styles.pairWeak]}><Text style={styles.pairLabel}>Recover first</Text><Text style={styles.pairValue} numberOfLines={1}>{weakest.name}</Text><Text style={styles.pairSub}>{Math.round(weakest.acc * 100)}% of {weakest.attempted}</Text></View>}
        </View>
      )}

      {subjects.map((s) => (
        <View key={s.name} style={styles.row}>
          <Text style={styles.rowName} numberOfLines={1}>{s.name}</Text>
          <View style={styles.track}><View style={[styles.fill, { width: `${s.total ? (s.correct / s.total) * 100 : 0}%` }]} /></View>
          <Text style={styles.rowVal}>{s.correct}/{s.total}</Text>
        </View>
      ))}

      {wrongCount > 0 && (
        <TouchableOpacity style={[styles.cta, styles.ctaStrong]} activeOpacity={0.85} onPress={() => router.push({ pathname: '/exam-intelligence', params: { tab: 'readiness' } } as any)}>
          <Ionicons name="medkit-outline" size={15} color="#FFFFFF" />
          <Text style={[styles.ctaText, { color: '#FFFFFF' }]}>{user?.id ? `Recover your ${wrongCount} misses: lessons and a 7-day check` : 'Sign in to turn your misses into a recovery plan'}</Text>
          <Ionicons name="chevron-forward" size={15} color="#FFFFFF" />
        </TouchableOpacity>
      )}
      <TouchableOpacity style={styles.cta} activeOpacity={0.85} onPress={() => router.push({ pathname: '/exam-intelligence', params: { tab: 'genome' } } as any)}>
        <Ionicons name="analytics-outline" size={15} color="#0F766E" />
        <Text style={styles.ctaText}>See which topics this exam keeps returning to</Text>
        <Ionicons name="chevron-forward" size={15} color="#0F766E" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, marginTop: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  head: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginBottom: 12 },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#0F172A', alignItems: 'center', justifyContent: 'center' },
  kicker: { fontFamily: 'Poppins-Bold', fontSize: 11, letterSpacing: 0.8, color: '#0F766E' },
  note: { fontFamily: 'Poppins-Regular', fontSize: 12, lineHeight: 17, color: '#475569', marginTop: 2 },
  pair: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  pairItem: { flex: 1, backgroundColor: '#F0FDFC', borderRadius: 13, padding: 12 },
  pairWeak: { backgroundColor: '#FEF3C7' },
  pairLabel: { fontFamily: 'Poppins-Medium', fontSize: 11, color: '#64748B' },
  pairValue: { fontFamily: 'Poppins-Bold', fontSize: 14, color: '#0F172A', marginTop: 2 },
  pairSub: { fontFamily: 'Poppins-Regular', fontSize: 11, color: '#64748B' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 5 },
  rowName: { width: 118, fontFamily: 'Poppins-Medium', fontSize: 12.5, color: '#0F172A' },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: '#00D4C7' },
  rowVal: { width: 48, textAlign: 'right', fontFamily: 'Poppins-SemiBold', fontSize: 12, color: '#475569' },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, backgroundColor: '#F0FDFC', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#CCFBF1' },
  ctaStrong: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  ctaText: { flex: 1, fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: '#0F766E' },
});
