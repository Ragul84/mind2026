import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthContext } from '@/components/AuthProvider';
import ExplainWithMiga from '@/components/ExplainWithMiga';
import { QuizBookmarksService } from '@/utils/quizBookmarksService';
import { buildVerifiedCitationLine, type ProvenanceFields } from '@/utils/textbookCitationGate';
import { TestAttemptService } from '@/utils/testAttemptService';
import type { TestReviewQuestion } from '@/utils/testSeriesTypes';
import StemText from '@/components/quiz/StemText';

type Filter = 'all' | 'correct' | 'incorrect' | 'skipped' | 'marked';
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'correct', label: 'Correct' }, { id: 'incorrect', label: 'Incorrect' }, { id: 'skipped', label: 'Skipped' }, { id: 'marked', label: 'Marked' }];
const alpha = (index: number) => String.fromCharCode(65 + index);

export default function TestQuestionReview() {
  const { attemptId, dimension, value } = useLocalSearchParams<{ attemptId: string; dimension?: string; value?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuthContext();
  const [questions, setQuestions] = useState<TestReviewQuestion[]>([]);
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [review, ids] = await Promise.all([
      TestAttemptService.getReview(String(attemptId || '')),
      user ? QuizBookmarksService.listIds(user.id) : Promise.resolve([]),
    ]);
    setQuestions(review); setBookmarks(new Set(ids)); setLoading(false);
  }, [attemptId, user]);
  useEffect(() => { void load(); }, [load]);
  const dimensionValue = Array.isArray(value) ? value[0] : value;
  const dimensionKey = Array.isArray(dimension) ? dimension[0] : dimension;
  const scopedQuestions = useMemo(() => questions.filter((q) => {
    if (!dimensionKey || !dimensionValue) return true;
    if (dimensionKey === 'subject') return (q.subject || 'Unclassified') === dimensionValue;
    if (dimensionKey === 'topic') return (q.topic || 'Unclassified') === dimensionValue;
    if (dimensionKey === 'section') return (q.sectionId || 'main') === dimensionValue;
    return true;
  }), [dimensionKey, dimensionValue, questions]);
  const matchesFilter = useCallback((q: TestReviewQuestion, id: Filter) => id === 'all' || (id === 'correct' && q.is_correct) || (id === 'incorrect' && q.is_correct === false && !q.is_skipped) || (id === 'skipped' && q.is_skipped) || (id === 'marked' && q.marked_for_review), []);
  const filtered = useMemo(() => scopedQuestions.filter((q) => matchesFilter(q, filter)), [filter, matchesFilter, scopedQuestions]);

  const toggleBookmark = async (q: TestReviewQuestion) => {
    if (!user) return;
    const result = await QuizBookmarksService.toggle(user.id, q.id, { exam: String(q.exam || ''), subject: q.subject, topic: q.topic, redis_key: q.redis_key });
    if (result.success) setBookmarks((old) => { const next = new Set(old); if (result.bookmarked) next.add(q.id); else next.delete(q.id); return next; });
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color="#0F766E" /><Text style={styles.muted}>Loading answer review...</Text></View>;
  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}><TouchableOpacity style={styles.back} onPress={() => router.back()}><Ionicons name="arrow-back" size={20} color="#0F172A" /></TouchableOpacity><View style={styles.headerCopy}><Text style={styles.headerTitle}>Question review</Text><Text style={styles.headerSub}>{dimensionValue ? `${dimensionValue} · ${scopedQuestions.length} questions` : `${questions.length} questions · verified after submission`}</Text></View></View>
      <View style={styles.filters}>{FILTERS.map((item) => <TouchableOpacity key={item.id} style={[styles.filter, filter === item.id && styles.filterActive]} onPress={() => setFilter(item.id)}><Text style={[styles.filterText, filter === item.id && styles.filterTextActive]}>{item.label}</Text><Text style={[styles.filterCount, filter === item.id && styles.filterTextActive]}>{scopedQuestions.filter((q) => matchesFilter(q, item.id)).length}</Text></TouchableOpacity>)}</View>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 30 }}
        initialNumToRender={6}
        windowSize={7}
        removeClippedSubviews
        ListEmptyComponent={<View style={styles.empty}><Ionicons name="funnel-outline" size={26} color="#94A3B8" /><Text style={styles.muted}>No questions match this filter.</Text></View>}
        renderItem={({ item: q, index }) => {
          const status = q.is_skipped ? 'Skipped' : q.is_correct ? 'Correct' : 'Incorrect';
          const statusColor = q.is_skipped ? '#64748B' : q.is_correct ? '#15803D' : '#B91C1C';
          const statusBg = q.is_skipped ? '#F1F5F9' : q.is_correct ? '#DCFCE7' : '#FEE2E2';
          const citation = buildVerifiedCitationLine(q as ProvenanceFields);
          return (
            <View style={styles.card}>
              <View style={styles.cardTop}><View style={styles.qBadge}><Text style={styles.qBadgeText}>Q{Number(q.position || index + 1)}</Text></View><View style={[styles.status, { backgroundColor: statusBg }]}><Text style={[styles.statusText, { color: statusColor }]}>{status}</Text></View>{q.marked_for_review && <View style={styles.reviewBadge}><Ionicons name="bookmark" size={10} color="#B45309" /><Text style={styles.reviewBadgeText}>Marked</Text></View>}<TouchableOpacity style={styles.bookmark} onPress={() => void toggleBookmark(q)}><Ionicons name={bookmarks.has(q.id) ? 'bookmark' : 'bookmark-outline'} size={20} color={bookmarks.has(q.id) ? '#0F766E' : '#94A3B8'} /></TouchableOpacity></View>
              <StemText question={q.question} style={{ marginTop: 11 }} />
              <View style={styles.options}>{q.options.map((option, optionIndex) => { const correct = optionIndex === q.correct_index; const selected = optionIndex === q.selected_index; return <View key={optionIndex} style={[styles.option, correct && styles.correctOption, selected && !correct && styles.wrongOption]}><View style={[styles.letter, correct && styles.correctLetter, selected && !correct && styles.wrongLetter]}><Text style={[styles.letterText, (correct || (selected && !correct)) && { color: '#FFFFFF' }]}>{alpha(optionIndex)}</Text></View><Text style={[styles.optionText, (correct || selected) && styles.optionTextStrong]}>{option}</Text>{correct && <Ionicons name="checkmark-circle" size={18} color="#16A34A" />}{selected && !correct && <Ionicons name="close-circle" size={18} color="#DC2626" />}</View>; })}</View>
              <View style={styles.responseLine}><Text style={styles.responseText}>{q.response_ms == null ? 'Time not captured' : `${Math.round(q.response_ms / 1000)} sec`}{q.changed_count ? ` · changed ${q.changed_count}×` : ''}</Text><Text style={[styles.marks, { color: q.marks_awarded > 0 ? '#15803D' : q.marks_awarded < 0 ? '#B91C1C' : '#64748B' }]}>{q.marks_awarded > 0 ? '+' : ''}{q.marks_awarded} marks</Text></View>
              {(q.explanation_why || q.explanation) && <View style={styles.explanation}><Text style={styles.explanationTitle}>Why this is correct</Text><Text style={styles.explanationText}>{q.explanation_why || q.explanation}</Text>{q.explanation_trap && <><Text style={styles.trapTitle}>Exam trap</Text><Text style={styles.trapText}>{q.explanation_trap}</Text></>}</View>}
              {citation && <View style={styles.source}><Ionicons name="shield-checkmark-outline" size={15} color="#0F766E" /><Text style={styles.sourceText}>{citation}</Text></View>}
              {!q.is_correct && <ExplainWithMiga question={q.question} options={q.options} correctText={q.options[q.correct_index] || ''} userPickText={q.selected_index == null ? undefined : q.options[q.selected_index]} context={`${q.subject || ''} ${q.topic || ''}`.trim()} conceptName={q.topic} verifiedExplanation={q.explanation_why || q.explanation} verifiedSourceLabel={citation || undefined} />}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7FAFC' }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 11, backgroundColor: '#F7FAFC' }, muted: { fontFamily: 'Inter-Medium', fontSize: 12.5, color: '#64748B' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 15, paddingBottom: 11, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E8EEF4' }, back: { width: 39, height: 39, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' }, headerCopy: { flex: 1 }, headerTitle: { fontFamily: 'Poppins-Bold', fontSize: 17, color: '#0F172A' }, headerSub: { fontFamily: 'Inter-Medium', fontSize: 10.5, color: '#64748B' },
  filters: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#FFFFFF' }, filter: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 10, backgroundColor: '#F1F5F9' }, filterActive: { backgroundColor: '#0F766E' }, filterText: { fontFamily: 'Poppins-SemiBold', fontSize: 9.5, color: '#64748B' }, filterCount: { fontFamily: 'Poppins-Bold', fontSize: 8.5, color: '#94A3B8' }, filterTextActive: { color: '#FFFFFF' },
  empty: { paddingVertical: 60, alignItems: 'center', gap: 10 }, card: { marginBottom: 12, padding: 15, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DDE6EE', borderBottomWidth: 3, borderBottomColor: '#E2E8F0' }, cardTop: { flexDirection: 'row', alignItems: 'center', gap: 7 }, qBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, backgroundColor: '#E6FFFB' }, qBadgeText: { fontFamily: 'Poppins-Bold', fontSize: 9.5, color: '#0F766E' }, status: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7 }, statusText: { fontFamily: 'Poppins-Bold', fontSize: 9.5 }, reviewBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 7, backgroundColor: '#FFFBEB' }, reviewBadgeText: { fontFamily: 'Poppins-Bold', fontSize: 8.5, color: '#B45309' }, bookmark: { marginLeft: 'auto', padding: 5 },
  question: { marginTop: 11, fontFamily: 'Poppins-SemiBold', fontSize: 14.5, lineHeight: 22, color: '#0F172A' }, options: { gap: 7, marginTop: 11 }, option: { minHeight: 45, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 9, borderRadius: 12, borderWidth: 1, borderColor: '#E8EEF4' }, correctOption: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }, wrongOption: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }, letter: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' }, correctLetter: { backgroundColor: '#16A34A' }, wrongLetter: { backgroundColor: '#DC2626' }, letterText: { fontFamily: 'Poppins-Bold', fontSize: 10.5, color: '#64748B' }, optionText: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 12.5, lineHeight: 18, color: '#475569' }, optionTextStrong: { fontFamily: 'Inter-SemiBold', color: '#0F172A' },
  responseLine: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }, responseText: { fontFamily: 'Inter-Medium', fontSize: 9.5, color: '#94A3B8' }, marks: { fontFamily: 'Poppins-Bold', fontSize: 10 }, explanation: { marginTop: 12, padding: 12, borderRadius: 13, backgroundColor: '#F0FDFA', borderLeftWidth: 3, borderLeftColor: '#14B8A6' }, explanationTitle: { fontFamily: 'Poppins-Bold', fontSize: 10.5, color: '#0F766E' }, explanationText: { marginTop: 3, fontFamily: 'Inter-Medium', fontSize: 12, lineHeight: 18, color: '#334155' }, trapTitle: { marginTop: 9, fontFamily: 'Poppins-Bold', fontSize: 10.5, color: '#B45309' }, trapText: { marginTop: 2, fontFamily: 'Inter-Medium', fontSize: 11.5, lineHeight: 17, color: '#475569' }, source: { marginTop: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 6, padding: 9, borderRadius: 11, backgroundColor: '#F8FAFC' }, sourceText: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 9.5, lineHeight: 14, color: '#0F766E' },
});

