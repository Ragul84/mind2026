import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, Linking, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { acceptedIndicesOf } from '@/utils/pyqAnswer';
import StemText from '@/components/quiz/StemText';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HapticService } from '@/utils/hapticService';
import { PyqService, PyqQuestion, paperSourceTitle } from '@/utils/pyqService';
import ExplainWithMiga from '@/components/ExplainWithMiga';
import QuestionDnaPanel from '@/components/exam-intelligence/QuestionDnaPanel';
import { QuizMistakeNotebook } from '@/utils/quizMistakeNotebook';
import { useAuthContext } from '@/components/AuthProvider';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';

// "About this answer" note for rows whose answer we corrected or that came from a compiled paper.
function answerNote(src: string | null): { title: string; body: string } | null {
  if (!src) return null;
  if (src.includes('corrected-pretest')) return {
    title: 'Answer corrected · tap for details',
    body: 'The answer first published here was attached to the wrong option (the official key and the printed options did not line up, usually because of a different question-paper series). We checked the question against its content and a second answer source, and corrected it.',
  };
  if (src === 'pretest-bundle') return {
    title: 'About this answer · tap for details',
    body: 'This question comes from a compiled previous-year paper. Its answer has not yet been matched against the official answer-key PDF from the commission, so treat it as highly likely rather than official.',
  };
  return null;
}

const alpha = (i: number) => String.fromCharCode(65 + i);

interface MatchListItem { label: string; text: string; }
interface ParsedMatchQuestion { intro: string; list1: MatchListItem[]; list2: MatchListItem[]; list1Title: string; list2Title: string; }

// "Match List I with List II ..." questions store the whole question as one
// plain-text blob (intro sentence + two lettered/numbered lists run together
// with \n). Detect that shape and split it into structured lists so it can
// render as two compact boxes instead of one unbroken wall of text.
// Real-world source data uses several different layouts, so we try a few
// parsers in order and fall back to plain text if none of them fit cleanly.

// Layout 1: "List I <caption?>" ... items ... "List II <caption?>" ... items,
// where each list header is only treated as real (not the casual mention
// inside the intro, e.g. "Match List I with List II...") when it's
// immediately followed by what looks like an actual item marker.
function parseMatchListPerHeader(text: string): ParsedMatchQuestion | null {
  const capRe = '(\\([^)\\n]*\\)|\\{[^}\\n]*\\}|[-–:]\\s*[A-Za-z][A-Za-z\\s]{0,25}?)?';
  const list1Marker = new RegExp(`(List\\s*I|பட்டியல்\\s*I)\\b[ \\t]*${capRe}[ \\t]*[-:]?[ \\t]*(?=\\(?[a-dA-D]\\)[ \\t.]|\\n[ \\t]*\\(?[a-dA-D]\\))`, 'i');
  const list2Marker = new RegExp(`(List\\s*II|பட்டியல்\\s*II)\\b[ \\t]*${capRe}[ \\t]*[-:|–]?[ \\t]*(?=\\(?\\d+[.)]|\\n[ \\t]*\\(?\\d+[.)])`, 'i');
  const m1 = text.match(list1Marker);
  const m2 = text.match(list2Marker);
  if (!m1 || !m2 || m2.index! <= m1.index!) return null;

  const intro = text.slice(0, m1.index).trim();
  const list1Title = m1[0].trim().replace(/[-:]$/, '').trim();
  const list2Title = m2[0].trim().replace(/[-:]$/, '').trim();
  const block1 = text.slice(m1.index! + m1[0].length, m2.index).trim();
  const block2raw = text.slice(m2.index! + m2[0].length).trim();
  const block2 = block2raw.replace(/\n?\s*(Codes?:?)[\s\S]*$/i, '').replace(/\s*Choose the correct answer[\s\S]*$/i, '').trim();

  function extractItems(block: string, markerRe: RegExp): MatchListItem[] {
    const matches = [...block.matchAll(markerRe)];
    if (matches.length < 2) return [];
    const items: MatchListItem[] = [];
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index! + matches[i][0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index! : block.length;
      let itemText = block.slice(start, end).trim();
      itemText = itemText.replace(/[,.]\s*$/, '').trim();
      if (itemText) items.push({ label: matches[i][1], text: itemText });
    }
    return items;
  }

  const letterMarkerRe = /(?:^|\n|,\s*|\s)\(?([a-dA-D])\)[ \t]*/g;
  const numberMarkerRe = /(?:^|\n|,\s*|\s)\(?(\d+)\)?[.)]+[ \t]*/g;

  const list1 = extractItems(block1, letterMarkerRe);
  const list2 = extractItems(block2, numberMarkerRe);

  if (list1.length < 2 || list2.length < 2) return null;
  return { intro, list1, list2, list1Title, list2Title };
}

// Layout 2: NEET/"testbook"-style same-line paired columns, e.g.
// "List I (Process) List II (Conditions) A. Isothermal I. No heat exchange
// B. Isochoric II. Carried out at constant temperature ..." — letters and
// roman numerals (or digits) interleave in one continuous run.
function parseMatchTable(text: string): ParsedMatchQuestion | null {
  const headerRe = /List[\s-]*I\b\s*(\([^)\n]*\))?\s*(?:and\s*)?List[\s-]*II\b\s*(\([^)\n]*\))?/i;
  const hm = text.match(headerRe);
  if (!hm) return null;
  const intro = text.slice(0, hm.index).trim();
  const rest = text.slice(hm.index! + hm[0].length);
  const body = rest
    .replace(/\s*Choose the correct answer[\s\S]*$/i, '')
    .replace(/^\s*[:|-]\s*/, '')
    .trim();

  const markerRe = /\(?\b([A-D])\)?[.)]\s+|\(?\b([a-d])\)[.)]?\s+|\(?\b(I{1,3}|IV)\)?\s*\.\s+|\(?(\d+)\)?[.)]\s+/g;
  type Mark = { index: number; len: number; label: string; kind: 'letter' | 'roman' | 'digit' };
  const marks: Mark[] = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(body))) {
    let label: string, kind: Mark['kind'];
    if (m[1]) { label = m[1]; kind = 'letter'; }
    else if (m[2]) { label = m[2]; kind = 'letter'; }
    else if (m[3]) { label = m[3]; kind = 'roman'; }
    else { label = m[4]; kind = 'digit'; }
    marks.push({ index: m.index, len: m[0].length, label, kind });
  }
  if (marks.length < 4) return null;

  const list1: MatchListItem[] = [], list2: MatchListItem[] = [];
  for (let i = 0; i < marks.length; i++) {
    const start = marks[i].index + marks[i].len;
    const end = i + 1 < marks.length ? marks[i + 1].index : body.length;
    const t = body.slice(start, end).trim().replace(/[.,|]\s*$/, '').trim();
    if (!t) continue;
    if (marks[i].kind === 'letter') list1.push({ label: marks[i].label, text: t });
    else list2.push({ label: marks[i].label, text: t });
  }
  if (list1.length < 2 || list2.length < 2) return null;
  return { intro, list1, list2, list1Title: 'List I', list2Title: 'List II' };
}

// Layout 3: row-paired — each line carries both a lettered List-I item and
// its numbered List-II item side by side, e.g.
// "List I – Officers | List II – Charges\n(a) Rajukas | 1. Religion\n..."
function parseMatchRowPaired(text: string): ParsedMatchQuestion | null {
  if (!/List\s*I\b/i.test(text) || !/List\s*II\b/i.test(text)) return null;
  const rowRe = /\(?([a-dA-D])\)?[.)]?\s*([^|\n]+?)\s*\|\s*\(?(\d+)\)?[.)]\s*([^\n]+)/g;
  const rows = [...text.matchAll(rowRe)];
  if (rows.length < 2) return null;
  const intro = text.slice(0, rows[0].index).trim();
  const list1 = rows.map((r) => ({ label: r[1], text: r[2].trim() }));
  const list2 = rows.map((r) => ({ label: r[3], text: r[4].trim().replace(/[.,]\s*$/, '') }));
  return { intro, list1, list2, list1Title: 'List I', list2Title: 'List II' };
}

// Layout 4: "List I"/"List II" mentioned once, only inside the intro
// sentence, followed directly by a flat lettered block then a flat numbered
// block, e.g. "Match List I with List II correctly: (a) X (b) Y | 1. P 2. Q"
function parseMatchFlat(text: string): ParsedMatchQuestion | null {
  if (!/List\s*I\b/i.test(text) || !/List\s*II\b/i.test(text)) return null;

  const letterMarkerRe = /(?:^|\n|\s)\(([a-dA-D])\)\s*/g;
  const numberMarkerRe = /(?:^|\n|\s)\(?(\d+)\)?[.)]\s*/g;

  const lm = [...text.matchAll(letterMarkerRe)];
  if (lm.length < 2) return null;
  const introEnd = lm[0].index!;
  const afterLetters = lm[lm.length - 1].index! + lm[lm.length - 1][0].length;
  const nm = [...text.slice(afterLetters).matchAll(numberMarkerRe)].map((m) => ({
    0: m[0], 1: m[1], index: m.index! + afterLetters,
  }));
  if (nm.length < 2) return null;

  const intro = text.slice(0, introEnd).trim();
  const list1: MatchListItem[] = [];
  for (let i = 0; i < lm.length; i++) {
    const start = lm[i].index! + lm[i][0].length;
    const end = i + 1 < lm.length ? lm[i + 1].index! : afterLetters;
    const t = text.slice(start, end).trim().replace(/[|.,]\s*$/, '').trim();
    if (t) list1.push({ label: lm[i][1], text: t });
  }
  const list2: MatchListItem[] = [];
  for (let i = 0; i < nm.length; i++) {
    const start = nm[i].index + nm[i][0].length;
    const end = i + 1 < nm.length ? nm[i + 1].index : text.length;
    const t = text.slice(start, end).trim().replace(/[.,]\s*$/, '').trim();
    if (t) list2.push({ label: nm[i][1], text: t });
  }
  if (list1.length < 2 || list2.length < 2) return null;
  return { intro, list1, list2, list1Title: 'List I', list2Title: 'List II' };
}

function parseMatchQuestion(text: string): ParsedMatchQuestion | null {
  if (!text) return null;
  return (
    parseMatchListPerHeader(text) ||
    parseMatchTable(text) ||
    parseMatchRowPaired(text) ||
    parseMatchFlat(text) ||
    null
  );
}

export default function PyqPaper() {
  const { exam, year, source } = useLocalSearchParams<{ exam: string; year: string; source?: string }>();
  return <PaperReader key={JSON.stringify([exam, year, source])} exam={String(exam)} year={String(year)} source={source} />;
}

function PaperReader({ exam, year, source }: { exam: string; year: string; source?: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [questions, setQuestions] = useState<PyqQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const { user } = useAuthContext();
  const [current, setCurrent] = useState(0);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [noteOpen, setNoteOpen] = useState<Record<number, boolean>>({});
  const wrongsRef = useRef<any[]>([]);
  const sessionIdRef = useRef(`pyq-${String(exam)}-${String(year)}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const questionStartedAtRef = useRef(Date.now());

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(false);
    PyqService.getPaper(exam, Number(year), source)
      .then(rows => { if (alive) setQuestions(rows); })
      .catch(() => { if (alive) setLoadError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [exam, year, source, retry]);

  // On leaving, feed accumulated wrong answers into the adaptive weak-areas
  // engine + mistake notebook (single call via saveSession).
  useEffect(() => () => {
    const w = wrongsRef.current;
    if (w.length) void QuizMistakeNotebook.saveSession({
      userId: user?.id, sessionId: `pyq-${exam}-${year}-${Date.now()}`,
      title: `${exam} ${year}`, sourceType: 'pyq', mistakes: w,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = questions[current];
  const matchQ = useMemo(() => (q ? parseMatchQuestion(q.question_text) : null), [q]);
  const acceptedSet = useMemo(() => (q ? acceptedIndicesOf(q.options, q.accepted_answers) : new Set<number>()), [q]);
  const correctIdx = acceptedSet.values().next().value ?? -1;
  const gradable = acceptedSet.size > 0;
  const countsForMastery = !!q && !q.nullified && acceptedSet.size === 1;
  const isGrace = !!q && q.nullified && acceptedSet.size >= q.options.length;
  const isMultiCorrect = !!q && !q.nullified && acceptedSet.size > 1;
  const isRevealed = !!revealed[current];
  const pick = picked[current];

  const choose = (i: number) => {
    if (isRevealed) return;
    HapticService.selection();
    setPicked((p) => ({ ...p, [current]: i }));
    setRevealed((r) => ({ ...r, [current]: true }));
    const isRight = acceptedSet.has(i);
    // This reader takes one choice. Only a complete single-answer attempt establishes mastery.
    if (countsForMastery && user?.id) {
      void LearnerIntelligenceService.recordQuestionEvent({
        eventId: `${sessionIdRef.current}:${q.id}`,
        questionId: q.id,
        source: 'pyq',
        sessionId: sessionIdRef.current,
        result: isRight ? 'correct' : 'incorrect',
        exam: String(exam || ''),
        subject: q.subject || undefined,
        topic: q.topic || undefined,
        responseMs: Math.max(0, Date.now() - questionStartedAtRef.current),
        semanticContext: {
          question: q.question_text,
          options: q.options,
          exam: String(exam || ''),
          subject: q.subject || undefined,
          topic: q.topic || undefined,
          contentType: 'pyq',
          contentTrust: 'official_pyq',
        },
        metadata: {
          year: Number(year),
          question_number: q.question_number,
          verified_pyq: true,
          selected_index: i,
          scorer_version: 2,
        },
        eventContext: {
          // Tier 1: a verified PYQ's own exam/year is authoritative — wins
          // Stage-B projection even over the active route/learner default.
          provenance: { kind: 'VERIFIED_PYQ', examId: String(exam || ''), year: Number(year) || undefined, trusted: true },
        },
      });
    }
    if (!isRight && countsForMastery) {
      wrongsRef.current.push({ id: q.id, question: q.question_text, options: q.options, selected_index: i, correct_index: correctIdx });
    }
  };
  const go = (i: number) => {
    if (i >= 0 && i < questions.length) {
      setCurrent(i);
      questionStartedAtRef.current = Date.now();
    }
  };

  if (loading) return <View style={[styles.container, styles.center]}><ActivityIndicator size="large" color="#00AFA5" /></View>;
  if (!q) return (
    <View style={[styles.container, styles.center]}>
      <Ionicons name="document-outline" size={44} color="#CBD5E1" />
      <Text style={styles.emptyText}>{loadError ? 'Couldn’t load this paper.' : 'No verified questions for this paper yet.'}</Text>
      {loadError && <TouchableOpacity style={styles.backBtn} onPress={() => setRetry(value => value + 1)}><Text style={styles.backBtnText}>Try again</Text></TouchableOpacity>}
      <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}><Text style={styles.backBtnText}>Go back</Text></TouchableOpacity>
    </View>
  );

  const progress = (current + 1) / questions.length;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={styles.circleClose} onPress={() => router.back()}><Ionicons name="close" size={18} color="#475569" /></TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.headerTitle}>{exam} {year}{source ? ' - ' + paperSourceTitle(source) : ''}</Text>
          <Text style={styles.stepIndicator}>Q {current + 1} of {questions.length}{q.subject ? ` · ${q.subject}` : ''}</Text>
        </View>
        <View style={styles.verifiedChip}><Ionicons name="shield-checkmark" size={12} color="#0F766E" /><Text style={styles.verifiedText}>Verified</Text></View>
      </View>

      <View style={styles.track}><View style={[styles.trackFill, { width: `${progress * 100}%` }]} /></View>

      <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }} showsVerticalScrollIndicator={false}>
        <View style={styles.questionCard}>
          <Text style={styles.qNum}>QUESTION {q.question_number ?? current + 1}</Text>
          {matchQ ? (
            <>
              <Text style={styles.questionText}>{matchQ.intro}</Text>
              <View style={styles.matchListsRow}>
                <View style={styles.matchListBox}>
                  <Text style={styles.matchListTitle}>{matchQ.list1Title}</Text>
                  {matchQ.list1.map((item) => (
                    <View key={item.label} style={styles.matchListRow}>
                      <Text style={styles.matchListLabel}>{item.label})</Text>
                      <Text style={styles.matchListItemText}>{item.text}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.matchListBox}>
                  <Text style={styles.matchListTitle}>{matchQ.list2Title}</Text>
                  {matchQ.list2.map((item) => (
                    <View key={item.label} style={styles.matchListRow}>
                      <Text style={styles.matchListLabel}>{item.label}.</Text>
                      <Text style={styles.matchListItemText}>{item.text}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </>
          ) : (
            <StemText question={q.question_text} />
          )}
        </View>

        {q.images.map((figure, index) => (
          <TouchableOpacity key={`${index}-${figure.url}`} accessibilityRole="link" accessibilityLabel={`Open ${figure.caption || 'question figure ' + (index + 1)} at full size`} onPress={() => { void Linking.openURL(figure.url).catch(() => {}); }}>
            <Image source={{ uri: figure.url }} resizeMode="contain" style={{ width: '100%', height: 240 }} />
            {figure.caption ? <Text style={styles.optText}>{figure.caption}</Text> : null}
          </TouchableOpacity>
        ))}
        <View style={styles.options}>
          {q.options.map((opt, i) => {
            const accepted = acceptedSet.has(i);
            const showCorrect = isRevealed && accepted;
            const showWrong = isRevealed && gradable && i === pick && !accepted;
            return (
              <TouchableOpacity key={i} activeOpacity={0.85} disabled={isRevealed} onPress={() => choose(i)}
                style={[styles.optionCard, showCorrect ? styles.optCorrect : showWrong ? styles.optWrong : styles.optOff]}>
                <View style={[styles.optAlpha, showCorrect ? styles.optAlphaCorrect : showWrong ? styles.optAlphaWrong : styles.optAlphaOff]}>
                  <Text style={[styles.optAlphaText, { color: showCorrect || showWrong ? '#FFFFFF' : '#64748B' }]}>{alpha(i)}</Text>
                </View>
                <Text style={[styles.optText, showCorrect && { color: '#15803D' }, showWrong && { color: '#DC2626' }]}>{opt}</Text>
                {showCorrect && <Ionicons name="checkmark-circle" size={18} color="#10B981" />}
                {showWrong && <Ionicons name="close-circle" size={18} color="#EF4444" />}
              </TouchableOpacity>
            );
          })}
        </View>

        {isRevealed && q.nullified && (
          <View style={styles.nullBanner}>
            <Ionicons name="alert-circle" size={16} color="#B45309" />
            <Text style={styles.nullBannerText}>
              {isGrace
                ? 'TNPSC officially nullified this question — a grace mark was awarded, so every option counts as correct.'
                : 'TNPSC officially nullified this question — more than one answer was accepted (all correct options are marked green).'}
            </Text>
          </View>
        )}

        {isRevealed && isMultiCorrect && (
          <View style={styles.nullBanner}>
            <Ionicons name="checkmark-done-circle" size={16} color="#B45309" />
            <Text style={styles.nullBannerText}>This question has more than one correct option. All correct options are marked green; in the exam you would need to choose every one of them.</Text>
          </View>
        )}

        {isRevealed && answerNote(q.answer_source) && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setNoteOpen((m) => ({ ...m, [current]: !m[current] }))}
            style={styles.noteBox}
            accessibilityRole="button"
            accessibilityLabel="About this answer"
          >
            <View style={styles.noteHead}>
              <Ionicons name="information-circle" size={16} color="#B45309" />
              <Text style={styles.noteTitle}>{answerNote(q.answer_source)!.title}</Text>
              <Ionicons name={noteOpen[current] ? 'chevron-up' : 'chevron-down'} size={15} color="#B45309" />
            </View>
            {noteOpen[current] && <Text style={styles.nullBannerText}>{answerNote(q.answer_source)!.body}</Text>}
          </TouchableOpacity>
        )}

        {isRevealed && !acceptedSet.size && correctIdx < 0 && (
          <View style={styles.answerFallback}>
            <Text style={styles.answerFallbackLabel}>Answer key (unscored)</Text>
            <Text style={styles.answerFallbackText}>{q.answer_text}</Text>
          </View>
        )}

        {isRevealed && (
          <ExplainWithMiga
            key={q.id}
            questionId={q.id}
            question={q.question_text}
            options={q.options}
            correctText={q.nullified || isMultiCorrect ? q.accepted_answers.join(' / ') : (correctIdx >= 0 ? q.options[correctIdx] : q.answer_text)}
            userPickText={gradable && pick != null && !acceptedSet.has(pick) ? q.options[pick] : undefined}
            context={`${exam} ${year}${q.subject ? ' · ' + q.subject : ''}${q.nullified ? ' · (question officially nullified by TNPSC)' : ''}`}
          />
        )}

        {isRevealed && <QuestionDnaPanel key={`dna-${q.id}`} pyqId={q.id} />}

        {!isRevealed && (
          <TouchableOpacity style={styles.revealBtn} onPress={() => { HapticService.light?.(); setRevealed((r) => ({ ...r, [current]: true })); }}>
            <Ionicons name="eye-outline" size={16} color="#0F766E" />
            <Text style={styles.revealText}>Show answer</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>
        <TouchableOpacity style={styles.navBtn} disabled={current === 0} onPress={() => go(current - 1)}>
          <Ionicons name="chevron-back" size={20} color={current === 0 ? '#CBD5E1' : '#475569'} />
          <Text style={[styles.navText, current === 0 && { color: '#CBD5E1' }]}>Prev</Text>
        </TouchableOpacity>
        <Text style={styles.footCount}>{current + 1} / {questions.length}</Text>
        <TouchableOpacity style={styles.navBtn} disabled={current === questions.length - 1} onPress={() => go(current + 1)}>
          <Text style={[styles.navText, current === questions.length - 1 && { color: '#CBD5E1' }]}>Next</Text>
          <Ionicons name="chevron-forward" size={20} color={current === questions.length - 1 ? '#CBD5E1' : '#475569'} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { justifyContent: 'center', alignItems: 'center', gap: 14 },
  emptyText: { fontFamily: 'Inter-Medium', fontSize: 14, color: '#64748B' },
  backBtn: { backgroundColor: '#F1F5F9', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12 },
  backBtnText: { fontFamily: 'Poppins-Bold', fontSize: 13, color: '#475569' },

  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  circleClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F8FAFC', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#E8EEF6' },
  headerInfo: { flex: 1 },
  headerTitle: { fontSize: 14, fontFamily: 'Poppins-Bold', color: '#1E293B' },
  stepIndicator: { fontSize: 11, fontFamily: 'Inter-Medium', color: '#94A3B8', marginTop: 1 },
  verifiedChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F0FDFC', borderWidth: 1, borderColor: '#CCFBF1', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20 },
  verifiedText: { fontSize: 10.5, fontFamily: 'Poppins-Bold', color: '#0F766E' },

  track: { height: 4, backgroundColor: '#F1F5F9', marginHorizontal: 16, borderRadius: 2, overflow: 'hidden', marginBottom: 14 },
  trackFill: { height: '100%', borderRadius: 2, backgroundColor: '#00D4C7' },

  body: { flex: 1, paddingHorizontal: 16 },
  questionCard: { backgroundColor: '#F8FAFF', borderRadius: 18, padding: 18, marginBottom: 12, borderWidth: 1, borderColor: '#E8EEFF' },
  qNum: { fontSize: 11, fontFamily: 'Poppins-Bold', color: '#00B8B0', letterSpacing: 0.5, marginBottom: 8 },
  questionText: { fontSize: 16.5, fontFamily: 'Poppins-SemiBold', color: '#0F172A', lineHeight: 25 },

  matchListsRow: { gap: 10, marginTop: 14 },
  matchListBox: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', padding: 12, gap: 7 },
  matchListTitle: { fontSize: 12, fontFamily: 'Poppins-Bold', color: '#00B8B0', marginBottom: 2 },
  matchListRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  matchListLabel: { fontSize: 14, fontFamily: 'Poppins-SemiBold', color: '#64748B', minWidth: 20 },
  matchListItemText: { flex: 1, fontSize: 14.5, fontFamily: 'Inter-Medium', color: '#334155', lineHeight: 21 },

  options: { gap: 9, paddingBottom: 6 },
  optionCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1.5, gap: 12 },
  optOff: { borderColor: '#E8EEF6', backgroundColor: '#FFFFFF' },
  optCorrect: { borderColor: '#86EFAC', backgroundColor: '#F0FDF4' },
  optWrong: { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
  optAlpha: { width: 30, height: 30, borderRadius: 9, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  optAlphaOff: { backgroundColor: '#F1F5F9' },
  optAlphaCorrect: { backgroundColor: '#10B981' },
  optAlphaWrong: { backgroundColor: '#EF4444' },
  optAlphaText: { fontSize: 13, fontFamily: 'Poppins-Bold' },
  optText: { fontSize: 14, fontFamily: 'Inter-Medium', flex: 1, lineHeight: 20, color: '#334155' },

  noteBox: { marginTop: 10, backgroundColor: '#FFFBEB', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#FDE68A', gap: 8 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noteTitle: { flex: 1, fontSize: 12.5, fontFamily: 'Inter-SemiBold', color: '#92400E' },
  nullBanner: { marginTop: 10, flexDirection: 'row', gap: 9, alignItems: 'flex-start', backgroundColor: '#FFFBEB', borderRadius: 14, padding: 13, borderWidth: 1, borderColor: '#FDE68A' },
  nullBannerText: { flex: 1, fontSize: 12.5, fontFamily: 'Inter-Medium', color: '#92400E', lineHeight: 18 },

  answerFallback: { marginTop: 10, backgroundColor: '#F0FDF4', borderRadius: 14, padding: 14, borderLeftWidth: 3, borderLeftColor: '#10B981' },
  answerFallbackLabel: { fontSize: 11, fontFamily: 'Poppins-Bold', color: '#15803D', letterSpacing: 0.4, marginBottom: 4 },
  answerFallbackText: { fontSize: 14, fontFamily: 'Inter-SemiBold', color: '#166534', lineHeight: 20 },

  revealBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 12, height: 46, borderRadius: 13, backgroundColor: '#F0FDFC', borderWidth: 1, borderColor: '#CCFBF1' },
  revealText: { fontSize: 14, fontFamily: 'Poppins-Bold', color: '#0F766E' },

  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  navBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 44, paddingHorizontal: 12 },
  navText: { fontSize: 14, fontFamily: 'Poppins-Bold', color: '#475569' },
  footCount: { fontSize: 12.5, fontFamily: 'Poppins-Bold', color: '#94A3B8', fontVariant: ['tabular-nums'] },
});

