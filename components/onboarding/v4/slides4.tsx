// The five onboarding cards. Each is a self-contained live demo that lives
// inside a deck card (see app/onboarding.tsx). Content carried over from slides3.
import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BookOpen, Check, Compass, Gamepad2, Landmark, School, Sparkles, Target, Trophy, X } from 'lucide-react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from '@/utils/reanimated';
import { hap } from '@/components/onboarding/duo';
import { Float, Pressy } from './ui';
import { FONT, NX, R } from './theme';

export type CardProps = { active: boolean; cardW: number; artH: number };

const ART = {
  quiz: require('@/assets/onboarding/v5/miga-quiz.png'),
  sources: require('@/assets/onboarding/v5/miga-sources.png'),
  companion: require('@/assets/onboarding/v5/miga-companion.png'),
  path: require('@/assets/onboarding/v5/miga-path.png'),
  victory: require('@/assets/onboarding/v5/miga-victory.png'),
};

function Shell({ n, kicker, title, sub, art, artH, extra, children }: {
  n: number; kicker: string; title: string; sub: string; art: number; artH: number; extra?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <View style={{ flex: 1 }}>
      <View style={[s.art, { height: artH }]}>
        <LinearGradient colors={[NX.tint, NX.tint2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={s.ring1} /><View style={s.ring2} />
        <View style={s.num}><Text style={s.numText}>0{n}</Text></View>
        <Float style={{ alignItems: 'center' }}>
          <Image source={art} resizeMode="contain" style={{ width: artH * 0.92, height: artH * 0.92 }} />
        </Float>
        {extra}
      </View>
      <View style={s.body}>
        <Text style={s.kicker}>{kicker}</Text>
        <Text style={s.title}>{title}</Text>
        <Text style={s.sub}>{sub}</Text>
        <View style={s.play}>{children}</View>
      </View>
    </View>
  );
}

function Option({ label, selected, onPress, icon: Icon, tone, style }: {
  label: string; selected: boolean; onPress: () => void; icon?: any; tone?: 'ok' | 'bad'; style?: any;
}) {
  const fg = tone === 'bad' ? NX.error : NX.primaryInk;
  const bg = tone === 'bad' ? '#FDECEC' : NX.tint;
  return (
    <Pressy onPress={onPress} selected={selected} label={label} style={[s.opt, style, selected && { backgroundColor: bg, borderColor: tone === 'bad' ? NX.error : NX.primary }]}>
      {Icon && <Icon size={17} color={selected ? fg : NX.muted} strokeWidth={2.3} />}
      <Text style={[s.optText, selected && { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
    </Pressy>
  );
}

function Feedback({ id, children }: { id: string | number; children: React.ReactNode }) {
  return (
    <View style={s.feedback}>
      <Animated.Text key={String(id)} entering={FadeInDown.duration(240)} accessibilityLiveRegion="polite" style={s.feedbackText}>{children}</Animated.Text>
    </View>
  );
}

// 1 — Try a real exam question before any pitch.
const Q = {
  text: 'Which Article of the Constitution abolishes untouchability?',
  opts: ['Art. 14', 'Art. 17', 'Art. 21'],
  right: 1,
  ok: 'Correct! Art. 17, Right to Equality (Part III). A UPSC & TNPSC favourite.',
  bad: 'Not quite. It’s Art. 17, Right to Equality (Part III).',
};
export function CardWin({ artH, cardW }: CardProps) {
  const [a, setA] = useState<number | null>(null);
  const w = (cardW - 36 - 16) / 3;
  return <Shell n={1} kicker="TRY ONE · POLITY" title="Prelims-level from day one." sub="Real exam-style questions, explained the way toppers revise." art={ART.quiz} artH={artH}>
    <Text style={s.prompt}>{Q.text}</Text>
    <View style={s.row}>
      {Q.opts.map((v, i) => {
        const on = a === i;
        const ok = i === Q.right;
        return <Pressy key={v} label={v} selected={on} onPress={() => { setA(i); ok ? hap.ok() : hap.light(); }}
          style={[s.answer, { width: w }, on && { backgroundColor: ok ? NX.tint : '#FDECEC', borderColor: ok ? NX.primary : NX.error }]}>
          <Text style={[s.answerText, on && { color: ok ? NX.primaryInk : NX.error }]}>{v}</Text>
          {on && <Animated.View entering={ZoomIn.duration(180)} style={[s.badge, { backgroundColor: ok ? NX.primary : NX.error }]}>
            {ok ? <Check size={10} color="#fff" strokeWidth={3.4} /> : <X size={10} color="#fff" strokeWidth={3.4} />}
          </Animated.View>}
        </Pressy>;
      })}
    </View>
    <Feedback id={a ?? 'n'}>{a === null ? 'Tap an answer to see MIGA’s explanation.' : a === Q.right ? Q.ok : Q.bad}</Feedback>
  </Shell>;
}

// 2 — Grounded answers: where MIGA's explanation comes from.
const SOURCES = [
  { label: 'Textbook', icon: BookOpen, line: 'Explanations come from NCERT and Samacheer Kalvi, and show which book they came from.' },
  { label: 'Syllabus', icon: Compass, line: 'Matched to the official syllabus, so you study what’s actually asked.' },
  { label: 'PYQs', icon: Target, line: 'Linked to previous year questions, labelled by exam and year.' },
] as const;
export function CardWhy({ artH, cardW }: CardProps) {
  const [i0, set] = useState(0);
  const w = (cardW - 36 - 16) / 3;
  return <Shell n={2} kicker="ANSWERS YOU CAN TRUST" title="No guesswork. Just sources." sub="Every MIGA answer is grounded in what your exam is built on." art={ART.sources} artH={artH}>
    <View style={s.row}>{SOURCES.map((it, i) => <Option key={it.label} label={it.label} icon={it.icon} selected={i0 === i} onPress={() => { hap.light(); set(i); }} style={{ width: w }} />)}</View>
    <Feedback id={i0}>{SOURCES[i0].line}</Feedback>
  </Shell>;
}

// 3 — Ask MIGA real study requests.
const HELP = [
  { label: 'Explain', ask: 'Explain Fundamental Rights simply', line: 'Six rights, one story. Let’s start with Article 14…' },
  { label: 'Quiz me', ask: 'Quiz me on Indian Economy', line: '10 questions, prelims level. Ready?' },
  { label: 'Plan', ask: 'Plan my week for Group 2', line: 'Here’s a 7-day plan weighted by syllabus.' },
] as const;
export function CardMiga({ artH, cardW }: CardProps) {
  const [h, set] = useState<number | null>(null);
  const w = (cardW - 36 - 16) / 3;
  return <Shell n={3} kicker="MEET MIGA" title="Your AI mentor, on call." sub="Ask in English or Tamil. Doubts, quizzes, plans, anytime." art={ART.companion} artH={artH}
    extra={<View style={s.bubble}><Animated.Text key={String(h)} entering={FadeIn.duration(200)} style={s.bubbleText}>{h === null ? 'What are we studying today?' : HELP[h].line}</Animated.Text></View>}>
    <View style={s.row}>{HELP.map((it, i) => <Option key={it.label} label={it.label} icon={[BookOpen, Gamepad2, Compass][i]} selected={h === i} onPress={() => { hap.light(); set(i); }} style={{ width: w }} />)}</View>
    <Feedback id={h ?? 'n'}>{h === null ? 'Tap a request to see how MIGA replies.' : `“${HELP[h].ask}”`}</Feedback>
  </Shell>;
}

// 4 — Pick the exam; preview its focus.
const EXAMS = [
  { label: 'UPSC CSE', icon: Landmark, note: 'Prelims + Mains: Polity, History, Economy, Environment and current affairs.' },
  { label: 'TNPSC', icon: Compass, note: 'Group 1, 2 and 4: Unit 8–9 Tamil Nadu topics, Samacheer-based.' },
  { label: 'SSC', icon: Target, note: 'CGL and CHSL: quant, reasoning, English and GA, against the clock.' },
  { label: 'School', icon: School, note: 'Samacheer Kalvi and NCERT, Class 6–12, chapter by chapter.' },
] as const;
export function CardPath({ artH, cardW }: CardProps) {
  const [e, set] = useState<number | null>(null);
  const w = (cardW - 36 - 8) / 2;
  return <Shell n={4} kicker="YOUR EXAM" title="Built for your exam." sub="Pick one to see what your prep will focus on." art={ART.path} artH={artH}>
    <View style={[s.row, { flexWrap: 'wrap' }]}>{EXAMS.map((it, i) => <Option key={it.label} label={it.label} icon={it.icon} selected={e === i} onPress={() => { hap.light(); set(i); }} style={{ width: w, height: 46, flexDirection: 'row', gap: 8 }} />)}</View>
    <Feedback id={e ?? 'n'}>{e === null ? 'Choose an exam to preview its focus.' : EXAMS[e].note}</Feedback>
  </Shell>;
}

// 5 — The daily loop.
const TOOLS = [
  { label: 'Mission', detail: 'A short daily mission: one concept, one quiz. Keeps the streak alive.', icon: BookOpen },
  { label: 'PYQs', detail: 'Previous year papers, year by year, with explanations for every answer.', icon: Target },
  { label: 'Mocks', detail: 'Full-length mock tests with a diagnosis of where you lost marks.', icon: Trophy },
] as const;
export function CardGrow({ artH, cardW }: CardProps) {
  const [t, set] = useState(0);
  const w = (cardW - 36 - 16) / 3;
  return <Shell n={5} kicker="EVERY DAY" title="Learn. Practise. Test. Repeat." sub="The daily loop that turns hours into marks." art={ART.victory} artH={artH}>
    <View style={s.row}>{TOOLS.map((it, i) => <Option key={it.label} label={it.label} icon={it.icon} selected={t === i} onPress={() => { hap.light(); set(i); }} style={{ width: w }} />)}</View>
    <Feedback id={t}>{TOOLS[t].detail}</Feedback>
  </Shell>;
}

export const CARDS = [CardWin, CardWhy, CardMiga, CardPath, CardGrow];
export { Sparkles };

const s = StyleSheet.create({
  art: { margin: 8, borderRadius: R.md + 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  ring1: { position: 'absolute', width: 260, height: 260, borderRadius: 130, borderWidth: 1, borderColor: 'rgba(11,167,158,0.14)', top: 20 },
  ring2: { position: 'absolute', width: 170, height: 170, borderRadius: 85, backgroundColor: 'rgba(255,255,255,0.55)', top: 65 },
  num: { position: 'absolute', top: 12, left: 12, height: 26, paddingHorizontal: 10, borderRadius: R.full, backgroundColor: 'rgba(255,255,255,0.85)', justifyContent: 'center' },
  numText: { fontFamily: FONT.bodySemi, fontSize: 11, color: NX.primaryInk, letterSpacing: 0.8 },
  body: { flex: 1, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 16 },
  kicker: { fontFamily: FONT.bodySemi, fontSize: 11, letterSpacing: 1.6, color: NX.primaryInk },
  title: { fontFamily: FONT.display, fontSize: 23, lineHeight: 28, letterSpacing: -0.6, color: NX.text, marginTop: 4 },
  sub: { fontFamily: FONT.body, fontSize: 13.5, lineHeight: 19, color: NX.muted, marginTop: 4 },
  play: { marginTop: 'auto', paddingTop: 12 },
  prompt: { fontFamily: FONT.semi, fontSize: 15, lineHeight: 21, color: NX.text, marginBottom: 10 },
  row: { flexDirection: 'row', gap: 8 },
  answer: { height: 50, borderRadius: R.sm + 2, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: NX.bg, alignItems: 'center', justifyContent: 'center' },
  answerText: { fontFamily: FONT.display, fontSize: 17, color: NX.text },
  badge: { position: 'absolute', top: 5, right: 5, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  opt: { height: 56, borderRadius: R.sm + 2, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: NX.bg, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6 },
  optText: { fontFamily: FONT.bodySemi, fontSize: 12, color: NX.text },
  feedback: { marginTop: 8, minHeight: 40, borderRadius: R.sm + 2, backgroundColor: NX.bg, paddingHorizontal: 12, justifyContent: 'center' },
  feedbackText: { fontFamily: FONT.bodyMed, fontSize: 12.5, lineHeight: 17, color: NX.text },
  bubble: { position: 'absolute', top: 14, right: 12, maxWidth: 140, backgroundColor: NX.surface, borderRadius: 16, borderBottomLeftRadius: 4, paddingHorizontal: 11, paddingVertical: 8 },
  bubbleText: { fontFamily: FONT.semi, fontSize: 12, lineHeight: 16, color: NX.text },
});
