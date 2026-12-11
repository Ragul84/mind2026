import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showBrandAlert } from '@/components/ui/BrandAlert';
import { HapticService } from '@/utils/hapticService';
import { TestAttemptService } from '@/utils/testAttemptService';
import type { BlueprintSection, TestAnswerDetail, TestAttemptSession } from '@/utils/testSeriesTypes';
import StemText from '@/components/quiz/StemText';

type Answers = Record<string, TestAnswerDetail>;
const optionLetter = (index: number) => String.fromCharCode(65 + index);
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export default function TestSeriesRunner() {
  const { testId } = useLocalSearchParams<{ testId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<TestAttemptSession | null>(null);
  const [phase, setPhase] = useState<'loading' | 'running' | 'submitting' | 'error'>('loading');
  const [answers, setAnswers] = useState<Answers>({});
  const answersRef = useRef<Answers>({});
  const [current, setCurrent] = useState(0);
  const currentRef = useRef(0);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [overallSecondsLeft, setOverallSecondsLeft] = useState(0);
  const [activeSection, setActiveSection] = useState(0);
  const [sectionDeadline, setSectionDeadline] = useState<string | null>(null);
  const enteredAt = useRef(Date.now());
  const serverOffset = useRef(0);
  const submitting = useRef(false);
  const advancing = useRef(false);
  const advanceSectionRef = useRef<(automatic?: boolean) => void>(() => undefined);

  const setAnswerState = useCallback((next: Answers) => { answersRef.current = next; setAnswers(next); }, []);
  const flushDwell = useCallback((): Answers => {
    const active = session?.paper[currentRef.current];
    if (!active) return answersRef.current;
    const elapsed = Math.max(0, Date.now() - enteredAt.current);
    const previous = answersRef.current[active.id] || { selected: null };
    const next = { ...answersRef.current, [active.id]: { ...previous, response_ms: Math.min(86_400_000, Number(previous.response_ms || 0) + elapsed) } };
    answersRef.current = next; setAnswers(next); enteredAt.current = Date.now();
    return next;
  }, [session]);

  const save = useCallback(async () => {
    if (!session || phase !== 'running') return;
    const snapshot = flushDwell();
    await TestAttemptService.saveProgress({ attemptId: session.attempt_id, answers: snapshot, currentQuestionIndex: currentRef.current, markedQuestionIds: [...marked] });
  }, [flushDwell, marked, phase, session]);

  const submit = useCallback(async (auto = false) => {
    if (!session || submitting.current) return;
    submitting.current = true; setPhase('submitting');
    const snapshot = flushDwell();
    const result = await TestAttemptService.submit({ attemptId: session.attempt_id, answers: snapshot, auto });
    if (!result) { submitting.current = false; setPhase('running'); showBrandAlert({ title: 'Submission not completed', message: 'Your answers are still on this screen. Check your connection and submit again.', icon: 'cloud-offline-outline', buttons: [{ text: 'Continue' }] }); return; }
    router.replace(`/test-series/result/${session.attempt_id}`);
  }, [flushDwell, router, session]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const loaded = await TestAttemptService.start(String(testId || ''));
      if (!alive) return;
      if (!loaded?.paper?.length) { setPhase('error'); return; }
      if (loaded.status && loaded.status !== 'in_progress') { router.replace(`/test-series/result/${loaded.attempt_id}`); return; }
      const now = Date.now();
      serverOffset.current = loaded.server_now ? new Date(loaded.server_now).getTime() - now : 0;
      const initial = loaded.answers || {};
      answersRef.current = initial; setAnswers(initial);
      const safeIndex = Math.min(Math.max(0, loaded.current_question_index || 0), loaded.paper.length - 1);
      currentRef.current = safeIndex; setCurrent(safeIndex);
      setMarked(new Set(loaded.marked_question_ids || []));
      setActiveSection(loaded.active_section_index || 0);
      setSectionDeadline(loaded.section_deadline_at || null);
      setSession(loaded); enteredAt.current = Date.now(); setPhase('running');
    })();
    return () => { alive = false; };
  }, [router, testId]);

  const sections = useMemo(() => session?.marking_rules.sections?.length ? session.marking_rules.sections : [{ id: 'main', name: 'Main', count: session?.paper.length || 0 }] as BlueprintSection[], [session]);
  const sectionRanges = useMemo(() => {
    let start = 0;
    return sections.map((section) => { const range = { ...section, start, end: start + section.count - 1 }; start += section.count; return range; });
  }, [sections]);

  useEffect(() => {
    if (!session || phase !== 'running') return;
    const tick = () => {
      const serverNow = Date.now() + serverOffset.current;
      const deadline = new Date(session.server_deadline_at).getTime();
      const remaining = Math.max(0, Math.ceil((deadline - serverNow) / 1000));
      setOverallSecondsLeft(remaining);
      const sectionRemaining = session.marking_rules.sectional_timing && sectionDeadline
        ? Math.max(0, Math.ceil((new Date(sectionDeadline).getTime() - serverNow) / 1000))
        : remaining;
      setSecondsLeft(sectionRemaining);
      if (session.marking_rules.sectional_timing && sectionRemaining <= 0 && remaining > 0) advanceSectionRef.current(true);
      if (remaining <= 0) void submit(true);
    };
    tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer);
  }, [phase, sectionDeadline, session, submit]);

  useEffect(() => {
    if (phase !== 'running') return;
    const timer = setInterval(() => { void save(); }, 15_000);
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') void save(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [phase, save]);

  // Persist answer/review changes quickly. This minimizes data loss at a
  // server-enforced section deadline without turning every tap into a request.
  useEffect(() => {
    if (!session || phase !== 'running') return;
    const timer = setTimeout(() => {
      void TestAttemptService.saveProgress({
        attemptId: session.attempt_id,
        answers,
        currentQuestionIndex: currentRef.current,
        markedQuestionIds: [...marked],
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [answers, marked, phase, session]);

  const go = (index: number) => {
    if (!session || index < 0 || index >= session.paper.length) return;
    const range = sectionRanges[activeSection];
    if (session.marking_rules.sectional_timing && range && (index < range.start || index > range.end)) { HapticService.error?.(); return; }
    flushDwell(); currentRef.current = index; setCurrent(index); enteredAt.current = Date.now(); setPaletteOpen(false); HapticService.selection();
  };
  const select = (selected: number) => {
    if (!session) return;
    const question = session.paper[current]; if (!question) return;
    const snapshot = flushDwell(); const previous = snapshot[question.id] || { selected: null };
    const changed = previous.selected != null && previous.selected !== selected ? Number(previous.changed_count || 0) + 1 : Number(previous.changed_count || 0);
    setAnswerState({ ...snapshot, [question.id]: { ...previous, selected: previous.selected === selected ? null : selected, marked: marked.has(question.id), changed_count: changed } });
    HapticService.selection();
  };
  const toggleMark = () => {
    if (!session) return;
    const id = session.paper[current]?.id; if (!id) return;
    setMarked((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });
    const currentAnswer = answersRef.current[id] || { selected: null };
    setAnswerState({ ...answersRef.current, [id]: { ...currentAnswer, marked: !marked.has(id) } });
    HapticService.selection();
  };
  const clear = () => {
    if (!session) return; const id = session.paper[current]?.id; if (!id) return;
    const previous = answersRef.current[id] || { selected: null };
    setAnswerState({ ...answersRef.current, [id]: { ...previous, selected: null } });
  };
  const confirmSubmit = () => {
    if (!session) return;
    const answered = Object.values(answers).filter((answer) => answer.selected != null).length;
    showBrandAlert({ title: 'Submit this test?', message: `${answered} answered · ${session.paper.length - answered} unanswered. You cannot change responses after submission.`, icon: 'checkmark-done-outline', buttons: [{ text: 'Keep reviewing', style: 'cancel' }, { text: 'Submit', style: 'destructive', onPress: () => void submit(false) }] });
  };
  const advanceSectionNow = useCallback(async (automatic = false) => {
    if (!session || submitting.current || advancing.current) return;
    advancing.current = true;
    const snapshot = flushDwell();
    await TestAttemptService.saveProgress({ attemptId: session.attempt_id, answers: snapshot, currentQuestionIndex: currentRef.current, markedQuestionIds: [...marked] });
    const next = await TestAttemptService.advanceSection(session.attempt_id, activeSection);
    if (!next) {
      if (!automatic) showBrandAlert({ title: 'Section not changed', message: 'Your progress is safe. Check your connection and try again.', icon: 'cloud-offline-outline', buttons: [{ text: 'Continue' }] });
      advancing.current = false;
      return;
    }
    if (next.done) { advancing.current = false; void submit(true); return; }
    setActiveSection(next.active_section_index); setSectionDeadline(next.section_deadline_at || null);
    const range = sectionRanges[next.active_section_index];
    if (range) { currentRef.current = range.start; setCurrent(range.start); enteredAt.current = Date.now(); }
    HapticService.medium();
    advancing.current = false;
  }, [activeSection, flushDwell, marked, sectionRanges, session, submit]);
  useEffect(() => { advanceSectionRef.current = (automatic) => { void advanceSectionNow(automatic); }; }, [advanceSectionNow]);
  const leave = () => showBrandAlert({ title: 'Leave test?', message: 'Your progress is saved. The server timer will keep running.', icon: 'exit-outline', buttons: [{ text: 'Stay', style: 'cancel' }, { text: 'Save & leave', onPress: () => { void save().finally(() => router.back()); } }] });

  if (phase === 'loading') return <View style={styles.center}><ActivityIndicator color="#0F766E" /><Text style={styles.muted}>Securing your test paper...</Text></View>;
  if (phase === 'error' || !session) return <View style={styles.center}><Ionicons name="cloud-offline-outline" size={36} color="#94A3B8" /><Text style={styles.muted}>This paper could not be started.</Text><TouchableOpacity onPress={() => router.back()}><Text style={styles.link}>Go back</Text></TouchableOpacity></View>;
  if (phase === 'submitting') return <View style={styles.center}><ActivityIndicator color="#0F766E" size="large" /><Text style={styles.submitTitle}>Scoring securely...</Text><Text style={styles.muted}>Answers and negative marks are being verified.</Text></View>;

  const q = session.paper[current];
  const selected = answers[q.id]?.selected;
  const isMarked = marked.has(q.id);
  const answeredCount = Object.values(answers).filter((answer) => answer.selected != null).length;
  const currentRange = sectionRanges[activeSection];
  const sectionEnd = currentRange?.end ?? session.paper.length - 1;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 7 }]}>
        <TouchableOpacity style={styles.iconButton} onPress={leave}><Ionicons name="close" size={20} color="#475569" /></TouchableOpacity>
        <View style={styles.headerCopy}><Text style={styles.headerTitle} numberOfLines={1}>{session.test.title}</Text><Text style={styles.headerSub}>Q {current + 1} of {session.paper.length}{session.marking_rules.sectional_timing ? ` · ${sections[activeSection]?.name} · total ${clock(overallSecondsLeft)}` : ''}</Text></View>
        <View style={[styles.timer, secondsLeft < 300 && styles.timerLow]}><Ionicons name="time-outline" size={15} color={secondsLeft < 300 ? '#DC2626' : '#0F766E'} /><Text style={[styles.timerText, secondsLeft < 300 && { color: '#DC2626' }]}>{clock(secondsLeft)}</Text></View>
      </View>
      <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${((current + 1) / session.paper.length) * 100}%` }]} /></View>
      <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={styles.questionCard}>
          <View style={styles.questionMeta}><Text style={styles.questionNumber}>QUESTION {String(current + 1).padStart(2, '0')}</Text>{q.difficulty && <View style={styles.difficulty}><Text style={styles.difficultyText}>{String(q.difficulty).toUpperCase()}</Text></View>}{isMarked && <View style={styles.markedPill}><Ionicons name="bookmark" size={10} color="#B45309" /><Text style={styles.markedText}>REVIEW</Text></View>}</View>
          <StemText question={q.question} assertion={(q as any).assertion} reason={(q as any).reason} statements={(q as any).statements} />
        </View>
        <View style={styles.options}>{q.options.map((option, index) => { const active = selected === index; return <TouchableOpacity key={`${q.id}-${index}`} style={[styles.option, active && styles.optionActive]} activeOpacity={0.78} onPress={() => select(index)}><View style={[styles.optionLetter, active && styles.optionLetterActive]}><Text style={[styles.optionLetterText, active && { color: '#FFFFFF' }]}>{optionLetter(index)}</Text></View><Text style={[styles.optionText, active && styles.optionTextActive]}>{option}</Text>{active && <Ionicons name="checkmark-circle" size={19} color="#0F766E" />}</TouchableOpacity>; })}</View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>
        <View style={styles.tools}><TouchableOpacity style={styles.tool} onPress={toggleMark}><Ionicons name={isMarked ? 'bookmark' : 'bookmark-outline'} size={18} color={isMarked ? '#B45309' : '#64748B'} /><Text style={styles.toolText}>Review</Text></TouchableOpacity><TouchableOpacity style={styles.tool} onPress={clear}><Ionicons name="close-circle-outline" size={18} color="#64748B" /><Text style={styles.toolText}>Clear</Text></TouchableOpacity><TouchableOpacity style={styles.tool} onPress={() => setPaletteOpen(true)}><Ionicons name="grid-outline" size={18} color="#64748B" /><Text style={styles.toolText}>{answeredCount}/{session.paper.length}</Text></TouchableOpacity></View>
        <View style={styles.navigation}><TouchableOpacity style={[styles.nav, current === (currentRange?.start || 0) && styles.navDisabled]} disabled={current === (currentRange?.start || 0)} onPress={() => go(current - 1)}><Ionicons name="arrow-back" size={18} color="#475569" /></TouchableOpacity>{current >= sectionEnd ? (session.marking_rules.sectional_timing && activeSection < sectionRanges.length - 1 ? <TouchableOpacity style={styles.primary} onPress={() => void advanceSectionNow(false)}><LinearGradient colors={['#0F766E', '#0891B2']} style={styles.primaryInner}><Text style={styles.primaryText}>Lock & next section</Text><Ionicons name="lock-closed" size={15} color="#FFFFFF" /></LinearGradient></TouchableOpacity> : <TouchableOpacity style={styles.primary} onPress={confirmSubmit}><LinearGradient colors={['#0F766E', '#0891B2']} style={styles.primaryInner}><Text style={styles.primaryText}>Review & submit</Text></LinearGradient></TouchableOpacity>) : <TouchableOpacity style={styles.primary} onPress={() => go(current + 1)}><LinearGradient colors={['#0F766E', '#0891B2']} style={styles.primaryInner}><Text style={styles.primaryText}>Save & next</Text><Ionicons name="arrow-forward" size={17} color="#FFFFFF" /></LinearGradient></TouchableOpacity>}</View>
      </View>

      {paletteOpen && <View style={styles.backdrop}><TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setPaletteOpen(false)} /><View style={[styles.palette, { paddingBottom: insets.bottom + 16 }]}><View style={styles.handle} /><View style={styles.paletteHead}><View><Text style={styles.paletteTitle}>Question palette</Text><Text style={styles.paletteSub}>Green answered · amber review · violet both</Text></View><TouchableOpacity onPress={() => setPaletteOpen(false)}><Ionicons name="close" size={21} color="#64748B" /></TouchableOpacity></View><ScrollView style={{ maxHeight: 390 }}>{sectionRanges.map((section, sectionIndex) => <View key={section.id} style={styles.paletteSection}><Text style={styles.paletteSectionTitle}>{section.name}</Text><View style={styles.grid}>{session.paper.slice(section.start, section.end + 1).map((question, offset) => { const index = section.start + offset; const answer = answers[question.id]?.selected != null; const mark = marked.has(question.id); const locked = session.marking_rules.sectional_timing && sectionIndex !== activeSection; const backgroundColor = answer && mark ? '#7C3AED' : answer ? '#16A34A' : mark ? '#D97706' : '#EEF2F6'; return <TouchableOpacity key={question.id} disabled={locked} style={[styles.cell, { backgroundColor, opacity: locked ? 0.42 : 1 }, index === current && styles.cellCurrent]} onPress={() => go(index)}><Text style={[styles.cellText, (answer || mark) && { color: '#FFFFFF' }]}>{index + 1}</Text></TouchableOpacity>; })}</View></View>)}</ScrollView><TouchableOpacity style={styles.submitFromPalette} onPress={() => { setPaletteOpen(false); confirmSubmit(); }}><Text style={styles.submitFromPaletteText}>Submit test</Text></TouchableOpacity></View></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 11, padding: 24, backgroundColor: '#F7FAFC' }, muted: { fontFamily: 'Inter-Medium', fontSize: 12.5, color: '#64748B', textAlign: 'center' }, link: { fontFamily: 'Poppins-Bold', color: '#0F766E' }, submitTitle: { fontFamily: 'Poppins-Bold', fontSize: 17, color: '#0F172A' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingBottom: 10 }, iconButton: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' }, headerCopy: { flex: 1 }, headerTitle: { fontFamily: 'Poppins-Bold', fontSize: 13.5, color: '#0F172A' }, headerSub: { fontFamily: 'Inter-Medium', fontSize: 10.5, color: '#64748B' }, timer: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: '#E6FFFB' }, timerLow: { backgroundColor: '#FEF2F2' }, timerText: { fontFamily: 'Poppins-Bold', fontSize: 12.5, color: '#0F766E', fontVariant: ['tabular-nums'] }, progressTrack: { height: 4, marginHorizontal: 14, borderRadius: 2, backgroundColor: '#EDF2F6', overflow: 'hidden' }, progressFill: { height: '100%', backgroundColor: '#14B8A6' },
  body: { flex: 1, paddingHorizontal: 15, paddingTop: 15 }, questionCard: { padding: 17, borderRadius: 19, backgroundColor: '#F7FAFC', borderWidth: 1, borderColor: '#E2EAF0' }, questionMeta: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 }, questionNumber: { fontFamily: 'Poppins-Bold', fontSize: 10, letterSpacing: 0.7, color: '#0F766E' }, difficulty: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: '#EEF2FF' }, difficultyText: { fontFamily: 'Poppins-Bold', fontSize: 8.5, color: '#4F46E5' }, markedPill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: '#FFFBEB' }, markedText: { fontFamily: 'Poppins-Bold', fontSize: 8.5, color: '#B45309' }, question: { fontFamily: 'Poppins-SemiBold', fontSize: 16.5, lineHeight: 25, color: '#0F172A' },
  options: { marginTop: 12, gap: 9 }, option: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 15, borderWidth: 1.5, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF' }, optionActive: { borderColor: '#14B8A6', backgroundColor: '#F0FDFA' }, optionLetter: { width: 33, height: 33, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' }, optionLetterActive: { backgroundColor: '#0F766E' }, optionLetterText: { fontFamily: 'Poppins-Bold', fontSize: 12, color: '#64748B' }, optionText: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 13.5, lineHeight: 20, color: '#334155' }, optionTextActive: { fontFamily: 'Inter-SemiBold', color: '#0F172A' },
  footer: { paddingHorizontal: 14, paddingTop: 9, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E8EEF4' }, tools: { flexDirection: 'row', gap: 7 }, tool: { flex: 1, height: 38, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#F7FAFC', borderWidth: 1, borderColor: '#E2E8F0' }, toolText: { fontFamily: 'Poppins-SemiBold', fontSize: 10.5, color: '#64748B' }, navigation: { flexDirection: 'row', gap: 9, marginTop: 8 }, nav: { width: 49, height: 49, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' }, navDisabled: { opacity: 0.38 }, primary: { flex: 1, borderRadius: 14, overflow: 'hidden' }, primaryInner: { height: 49, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' }, primaryText: { fontFamily: 'Poppins-Bold', fontSize: 13, color: '#FFFFFF' },
  backdrop: { ...StyleSheet.absoluteFillObject, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.46)' }, palette: { maxHeight: '76%', padding: 17, paddingTop: 9, borderTopLeftRadius: 25, borderTopRightRadius: 25, backgroundColor: '#FFFFFF' }, handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#DDE5EB', marginBottom: 14 }, paletteHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }, paletteTitle: { fontFamily: 'Poppins-Bold', fontSize: 17, color: '#0F172A' }, paletteSub: { fontFamily: 'Inter-Medium', fontSize: 9.5, color: '#64748B' }, paletteSection: { marginTop: 16 }, paletteSectionTitle: { marginBottom: 8, fontFamily: 'Poppins-Bold', fontSize: 10.5, color: '#475569', textTransform: 'uppercase', letterSpacing: 0.5 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, cell: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, cellCurrent: { borderWidth: 2, borderColor: '#0F172A' }, cellText: { fontFamily: 'Poppins-Bold', fontSize: 11.5, color: '#64748B' }, submitFromPalette: { height: 48, marginTop: 17, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0F172A' }, submitFromPaletteText: { fontFamily: 'Poppins-Bold', fontSize: 13, color: '#FFFFFF' },
});

