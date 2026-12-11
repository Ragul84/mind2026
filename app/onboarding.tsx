// Onboarding · MindGains — flagship interactive journey (image-free).
// A living Live2D Miga reacts to everything you do; a growing streak+XP HUD; the
// app's tactile cards (border + bottom edge, no shadow); choreographed emphasized
// motion; real interactive demos. By sign-up you've claimed a streak, built a
// lesson, asked the textbook-aware AI, and answered a real PYQ.

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, StatusBar, Dimensions, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MotiView, AnimatePresence } from 'moti';
import LottieView from 'lottie-react-native';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { Audio, Video, ResizeMode } from 'expo-av';
import { WebView } from 'react-native-webview';
import { LinearGradient } from 'expo-linear-gradient';
import { LIQUID_CANVAS_HTML } from '@/components/onboarding/liquidCanvas';
import GREET_MOUTH from '@/assets/voice/miga-en-greet.mouth.json';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ChevronLeft, Flame, Zap, Check, Wand2, Headphones, Layers, ListChecks, FileText, Brain,
  MessageCircle, Trophy, Phone, Sigma, Target, BadgeCheck, Languages, Landmark, GraduationCap,
  Banknote, School, Users, Radio, BookOpen,
} from 'lucide-react-native';
import Animated, { useAnimatedStyle, useAnimatedProps, useSharedValue, withTiming, withSpring, withRepeat, withDelay, interpolate, Easing, runOnJS } from '@/utils/reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import MascotRig, { MascotRigRef } from '@/components/MascotRig';
import { DuoButton, hap } from '@/components/onboarding/duo';
import { signInWithGoogle } from '@/utils/googleAuth';

const { width } = Dimensions.get('window');
const N = 7;
// Miga header: a big centred halo on the first slide that glides into a compact chat avatar.
const HALO = 120;                 // ring box at full size
const FACE = HALO - 16;           // circular face window inside the ring
const RIG_SIZE = Math.round(FACE * 2.04); // bigger canvas, clipped to the circle -> face zoomed in
const SMALL = 84;                 // ring box once docked
const K = SMALL / HALO;
const ZONE_BIG = 218, ZONE_SMALL = 96;
const RING_R = HALO / 2 - 4, RING_C = 2 * Math.PI * RING_R;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const EMPHASIZED = Easing.bezier(0.2, 0, 0, 1);
const INK = '#0F172A', MUTED = '#64748B', FAINT = '#94A3B8', LINE = '#E7EDF3';
const TEAL = '#00D4C7', TEAL_DARK = '#0A7A72', TEAL_SOFT = 'rgba(0,212,199,0.10)', TEAL_BD = '#BEEDE8';
const ORANGE = '#FF9600';
const EMPH = Easing.bezier(0.05, 0.7, 0.1, 1);
const enterT = { type: 'timing', duration: 460, easing: EMPH } as const;
const popT = { type: 'spring', damping: 12, stiffness: 200 } as const;

const BUBBLE = [
  "Hey! I'm Miga 👋 your daily learning partner",
  'Here’s your plan. Day 1 starts now: read, then a quick quiz.',
  'Pick any chapter from your books. I’ll build the lesson.',
  "Ask me the hard ones. I answer from the source.",
  '27,000+ real past papers. Here’s one from yours. Try it!',
  'Orbit never sleeps. Come study with India.',
  "You're all set! Let's save your progress 🎉",
];
// Mood arc: calm hello -> warming up -> curious -> excited after a right answer -> proud at the end.
const MOOD: any[] = ['idle', 'playful', 'happy', 'idle', 'idle', 'happy', 'proud'];

export default function Onboarding() {
  const rig = useRef<MascotRigRef>(null);
  const greeted = useRef(false);
  const voiced = useRef(false); // greeting audio drives the mouth itself on step 0
  const greetSound = useRef<Audio.Sound | null>(null);
  const mouthTimer = useRef<any>(null);
  useEffect(() => () => { clearInterval(mouthTimer.current); greetSound.current?.unloadAsync(); }, []);
  const [rigReady, setRigReady] = useState(false);

  const [step, setStep] = useState(0);
  const [exam, setExam] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);
  const [xp, setXp] = useState(0);
  const [claimed, setClaimed] = useState(false);
  const [doseIdx, setDoseIdx] = useState(0);
  const [doseQuiz, setDoseQuiz] = useState<number | null>(null);
  const [built, setBuilt] = useState(false);
  const [source, setSource] = useState<ShelfPick>(null);
  const [building, setBuilding] = useState(false);
  const [asked, setAsked] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [seated, setSeated] = useState(false);
  const [confetti, setConfetti] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const speakGreeting = useCallback(async () => {
    if (greeted.current) return; greeted.current = true;
    // Native playback + a mouth envelope recorded from this exact clip, so the lips match the voice frame by frame.
    try {
      const { sound } = await Audio.Sound.createAsync(require('@/assets/voice/miga-en-greet.mp3'), { shouldPlay: false });
      greetSound.current = sound;
      voiced.current = true;
      await sound.playAsync();
      const t0 = Date.now();
      const env = GREET_MOUTH.open;
      mouthTimer.current = setInterval(() => {
        const i = Math.floor((Date.now() - t0) / GREET_MOUTH.stepMs);
        if (i >= env.length) { clearInterval(mouthTimer.current); rig.current?.setMouth(0, 0.15); return; }
        rig.current?.setMouth(env[i] * 0.95, 0.22);
      }, 33);
    } catch { voiced.current = false; }
  }, []);

  // Miga "says" each bubble: mouth moves while the text types out.
  useEffect(() => {
    if (!rigReady || step === 0) return; // step 0 is lip-synced to the recorded greeting
    const text = BUBBLE[step];
    const len = text.length * 22 + 120;
    const t0 = Date.now();
    // Mouth follows the typed characters: vowels open wide, consonants half, spaces/punctuation close.
    const id = setInterval(() => {
      const ch = (text[Math.floor((Date.now() - t0) / 22)] || ' ').toLowerCase();
      const open = /[aeiou]/.test(ch) ? 0.75 + Math.random() * 0.25 : /[a-z]/.test(ch) ? 0.3 + Math.random() * 0.2 : 0.04;
      rig.current?.setMouth(open, /[ou]/.test(ch) ? 0.05 : 0.3);
    }, 66);
    const stop = setTimeout(() => { clearInterval(id); rig.current?.setMouth(0, 0.15); }, len);
    return () => { clearInterval(id); clearTimeout(stop); };
  }, [step, rigReady]);

  // Halo (step 0) -> docked chat avatar (later steps), plus the ring's progress arc.
  const hero = useSharedValue(1);
  const prog = useSharedValue(1 / N);
  useEffect(() => {
    hero.value = withTiming(step === 0 ? 1 : 0, { duration: 700, easing: EMPHASIZED });
    prog.value = withTiming((step + 1) / N, { duration: 600, easing: EMPHASIZED });
  }, [step]);
  const zoneSt = useAnimatedStyle(() => ({ height: interpolate(hero.value, [0, 1], [ZONE_SMALL, ZONE_BIG]) }));
  const avatarSt = useAnimatedStyle(() => {
    const sc = interpolate(hero.value, [0, 1], [K, 1]);
    const off = (HALO - HALO * sc) / 2; // scale is around the centre; shift so the visual box lands where we want it
    return {
      transform: [
        { translateX: interpolate(hero.value, [0, 1], [20 - off, (width - HALO) / 2]) },
        { translateY: interpolate(hero.value, [0, 1], [ZONE_SMALL - SMALL - 4 - off, 4]) },
        { scale: sc },
      ],
    };
  });
  const tipSt = useAnimatedStyle(() => ({ opacity: interpolate(hero.value, [0.55, 1], [0, 1], 'clamp'), transform: [{ translateY: interpolate(hero.value, [0, 1], [-24, 0]) }, { scale: interpolate(hero.value, [0, 1], [0.9, 1]) }] }));
  const chatSt = useAnimatedStyle(() => ({ opacity: interpolate(hero.value, [0, 0.45], [1, 0], 'clamp'), transform: [{ translateX: interpolate(hero.value, [0, 1], [0, 40]) }] }));
  const arcProps = useAnimatedProps(() => ({ strokeDashoffset: RING_C * (1 - prog.value) }));

  // Miga reacts to the current chapter.
  useEffect(() => { if (rigReady) rig.current?.setExpression(MOOD[step] ?? 'happy'); }, [step, rigReady]);

  const reward = useCallback((add: number, mood: string = 'proud', party = false) => {
    hap.ok(); if (add) setXp((v) => v + add);
    rig.current?.setExpression(mood as any);
    if (party) { setConfetti(true); setTimeout(() => setConfetti(false), 1900); }
  }, []);

  const next = useCallback(() => { hap.med(); setStep((s) => Math.min(N - 1, s + 1)); }, []);
  const back = () => setStep((s) => Math.max(0, s - 1));
  const finish = async () => { try { await AsyncStorage.setItem('hasSeenOnboarding', 'true'); } catch {} };
  const skip = async () => { await finish(); router.replace('/auth'); };

  const pickExam = (id: string) => { hap.light(); setExam(id); rig.current?.setExpression('playful'); if (!exam) setXp((v) => v + 5); };
  const claim = () => { if (claimed) return; setClaimed(true); setStreak(1); reward(10, 'proud', true); };
  const build = () => { if (built || building || !source) return; hap.med(); setBuilding(true); rig.current?.setExpression('idle'); setTimeout(() => { setBuilding(false); setBuilt(true); reward(20, 'happy'); }, 2600); };
  const ask = () => { if (asked) return; setAsked(true); rig.current?.setExpression('happy'); setXp((v) => v + 10); hap.light(); };
  const answerPyq = (correct: boolean) => { if (answered) return; setAnswered(true); if (correct) { reward(15); } else { rig.current?.setExpression('sad'); hap.light(); } };

  const googleSignIn = async () => {
    setGoogleLoading(true);
    try {
      await finish();
      const res = await signInWithGoogle();
      if (res.ok) { hap.ok(); router.replace('/home'); }
      else if (!res.cancelled) { Alert.alert('Sign-in', res.error || 'Could not sign in. Try Phone OTP.'); router.replace('/auth'); }
    } catch { router.replace('/auth'); } finally { setGoogleLoading(false); }
  };

  const cta = (() => {
    if (step === 0) return { label: 'CONTINUE', on: next, dis: !exam };
    if (step === 1) return doseIdx < 3 ? { label: `READING ${doseIdx + 1} OF 3`, on: () => {}, dis: true } : doseQuiz === null ? { label: 'ANSWER THE QUESTION', on: () => {}, dis: true } : claimed ? { label: 'CONTINUE', on: next, dis: false } : { label: 'CLAIM MY STREAK', on: claim, dis: false };
    if (step === 2) return built ? { label: 'CONTINUE', on: next, dis: false } : { label: building ? 'BUILDING…' : 'BUILD MY LESSON', on: build, dis: !source || building };
    if (step === 3) return { label: 'CONTINUE', on: next, dis: !asked };
    if (step === 4) return { label: 'CONTINUE', on: next, dis: !answered };
    if (step === 5) return seated ? { label: 'CONTINUE', on: next, dis: false } : { label: 'TAKE MY SEAT', on: () => { setSeated(true); reward(10, 'happy'); }, dis: false };
    return null;
  })();

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {/* HUD */}
        <View style={styles.hud}>
          <Pressable onPress={step > 0 ? back : skip} hitSlop={10} style={styles.hudBack}><ChevronLeft size={26} color={MUTED} /></Pressable>
          <ProgressBar value={(step + 1) / N} />
          <View style={styles.hudChip}><Flame size={14} color={streak > 0 ? ORANGE : '#C9D2DC'} fill={streak > 0 ? ORANGE : 'transparent'} /><Text style={[styles.hudChipT, { color: streak > 0 ? ORANGE : FAINT }]}>{streak}</Text></View>
          <View style={styles.hudChip}><Zap size={13} color={TEAL} fill={TEAL} /><CountUp value={xp} /></View>
        </View>

        {/* Miga: centred halo on slide 1, glides into a chat avatar for the rest */}
        <Animated.View style={[styles.migaZone, zoneSt]}>
          <Animated.View style={[styles.migaAbs, avatarSt]}>
            <Pressable onPress={() => rig.current?.setExpression('playful')} style={styles.halo}>
              <Svg width={HALO} height={HALO} style={StyleSheet.absoluteFill}>
                <Circle cx={HALO / 2} cy={HALO / 2} r={RING_R} stroke="#E2E8F0" strokeWidth={5} fill="none" />
                <AnimatedCircle cx={HALO / 2} cy={HALO / 2} r={RING_R} stroke={TEAL} strokeWidth={5} fill="none" strokeLinecap="round"
                  strokeDasharray={`${RING_C} ${RING_C}`} animatedProps={arcProps} transform={`rotate(-90 ${HALO / 2} ${HALO / 2})`} />
              </Svg>
              <View style={styles.migaAvatar}>
                <View style={styles.rigInner}>
                  <MascotRig ref={rig} size={RIG_SIZE} onReady={() => { setRigReady(true); rig.current?.setExpression('idle'); speakGreeting(); }} />
                </View>
                {!rigReady && (
                  <View style={styles.rigLoading}>
                    <ActivityIndicator size="small" color={TEAL} />
                  </View>
                )}
              </View>
            </Pressable>
          </Animated.View>

          {/* slide 1: dark tooltip under the halo */}
          <Animated.View pointerEvents="none" style={[styles.tipWrap, tipSt]}>
            <View style={styles.tipArrow} />
            <View style={styles.tip}>{step === 0 && <Typewriter text={BUBBLE[0]} light />}</View>
          </Animated.View>

          {/* later slides: chat bubble beside the docked avatar */}
          <Animated.View pointerEvents="none" style={[styles.chatWrap, chatSt]}>
            <View style={styles.bubble}>{step > 0 && <Typewriter key={step} text={BUBBLE[step]} />}</View>
          </Animated.View>
        </Animated.View>

        {/* Chapter content */}
        <View style={styles.viewport}>
          <AnimatePresence exitBeforeEnter>
            <MotiView key={step} from={{ opacity: 0, translateY: 18 }} animate={{ opacity: 1, translateY: 0 }} exit={{ opacity: 0 }} transition={enterT} style={{ flex: 1 }}>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
              {step === 0 && <ChExam exam={exam} onPick={pickExam} />}
              {step === 1 && <ChDose exam={exam} idx={doseIdx} onNext={() => { hap.light(); setDoseIdx((v) => v + 1); setXp((v) => v + 5); }} quiz={doseQuiz} onAnswer={(i, ok) => { setDoseQuiz(i); if (ok) { hap.ok(); setXp((v) => v + 10); rig.current?.setExpression('happy'); } else { hap.light(); rig.current?.setExpression('sad'); } }} claimed={claimed} streak={streak} />}
              {step === 2 && <ChBuild exam={exam} built={built} building={building} pick={source} onPick={(v) => { setSource(v); if (v) rig.current?.setExpression('playful'); }} />}
              {step === 3 && <ChAsk asked={asked} onAsk={ask} />}
              {step === 4 && <ChPyq exam={exam} answered={answered} onAnswer={answerPyq} />}
              {step === 5 && <ChTheatre seated={seated} />}
              {step === 6 && <ChSave exam={exam} streak={streak} xp={xp} />}
              </ScrollView>
            </MotiView>
          </AnimatePresence>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          {step === 6 ? (
            <>
              <Pressable onPress={googleSignIn} disabled={googleLoading} style={styles.googleBtn}>
                {googleLoading ? <ActivityIndicator color={INK} /> : (<View style={styles.googleRow}><Text style={styles.googleG}>G</Text><Text style={styles.googleText}>CONTINUE WITH GOOGLE</Text></View>)}
              </Pressable>
              <Pressable onPress={() => router.replace('/auth')} hitSlop={10} style={styles.phoneAlt}><Text style={styles.phoneAltText}>or sign in with <Text style={styles.phoneAltLink}>Phone / Email</Text></Text></Pressable>
            </>
          ) : cta ? <DuoButton label={cta.label} onPress={cta.on} disabled={cta.dis} /> : null}
        </View>
      </SafeAreaView>

      {confetti && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <LottieView source={require('@/assets/lotties/confetti.json')} autoPlay loop={false} style={StyleSheet.absoluteFill} resizeMode="cover" />
        </View>
      )}
    </View>
  );
}

// ---------- shared premium primitives ----------
function ProgressBar({ value }: { value: number }) {
  const w = useSharedValue(0);
  useEffect(() => { w.value = withTiming(Math.max(0.06, Math.min(1, value)), { duration: 500, easing: EMPH }); }, [value]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  const shimmer = useSharedValue(0);
  useEffect(() => { shimmer.value = withRepeat(withDelay(700, withTiming(1, { duration: 1300, easing: EMPH })), -1, false); }, []);
  const sh = useAnimatedStyle(() => ({ opacity: interpolate(shimmer.value, [0, 0.3, 0.6, 1], [0, 0.5, 0, 0]), transform: [{ translateX: interpolate(shimmer.value, [0, 1], [-30, 120]) }] }));
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.trackFill, fill]}>
        <View style={styles.trackHi} />
        <Animated.View style={[styles.trackShimmer, sh]} />
      </Animated.View>
    </View>
  );
}
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current, delta = value - start; from.current = value;
    if (delta === 0) return;
    const t0 = Date.now(); const dur = 500;
    const id = setInterval(() => {
      const p = Math.min(1, (Date.now() - t0) / dur);
      setShown(Math.round(start + delta * (1 - Math.pow(1 - p, 3))));
      if (p >= 1) clearInterval(id);
    }, 30);
    return () => clearInterval(id);
  }, [value]);
  const pop = useSharedValue(0);
  useEffect(() => { pop.value = 0; pop.value = withTiming(1, { duration: 320 }); }, [value]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(pop.value, [0, 0.4, 1], [1, 1.25, 1]) }] }));
  return <Animated.Text style={[styles.hudChipT, { color: TEAL_DARK }, st]}>{shown}</Animated.Text>;
}
function Typewriter({ text, light, onDone }: { text: string; light?: boolean; onDone?: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => { setN(0); const id = setInterval(() => setN((v) => { if (v >= text.length) { clearInterval(id); onDone?.(); return v; } return v + 1; }), 22); return () => clearInterval(id); }, [text]);
  return <Text style={[styles.bubbleT, light && styles.tipT]}>{text.slice(0, n)}</Text>;
}
function TactileCard({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// ---------- Chapter 0 · exam ----------
const EXAMS = [
  { id: 'upsc', label: 'UPSC', sub: 'Civil Services', Icon: Landmark },
  { id: 'tnpsc', label: 'TNPSC', sub: 'Tamil Nadu PSC', Icon: GraduationCap },
  { id: 'ssc', label: 'SSC', sub: 'Staff Selection', Icon: FileText },
  { id: 'bank', label: 'Banking', sub: 'IBPS / SBI', Icon: Banknote },
  { id: 'school', label: 'School Boards', sub: 'NCERT / Samacheer', Icon: School },
];
function ChExam({ exam, onPick }: { exam: string | null; onPick: (id: string) => void }) {
  return (
    <View style={styles.step}>
      <Text style={styles.h1}>Which exam are you preparing for?</Text>
      <View style={{ gap: 11, marginTop: 16 }}>
        {EXAMS.map((e, i) => {
          const on = exam === e.id;
          return (
            <MotiView key={e.id} from={{ opacity: 0, translateY: 14 }} animate={{ opacity: 1, translateY: 0 }} transition={{ ...enterT, delay: 80 + i * 55 }}>
              <ExamRow on={on} e={e} onPress={() => onPick(e.id)} />
            </MotiView>
          );
        })}
      </View>
    </View>
  );
}
function ExamRow({ on, e, onPress }: any) {
  const p = useSharedValue(0);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(p.value, [0, 1], [1, 0.98]) }] }));
  const Icon = e.Icon;
  return (
    <Pressable onPress={onPress} onPressIn={() => (p.value = withTiming(1, { duration: 60 }))} onPressOut={() => (p.value = withTiming(0, { duration: 110 }))}>
      <Animated.View style={[styles.optRow, on && styles.optRowOn, st]}>
        <View style={[styles.optIcon, on && { backgroundColor: TEAL_SOFT }]}><Icon size={21} color={on ? TEAL : INK} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.optLabel, on && { color: TEAL_DARK }]}>{e.label}</Text>
          <Text style={styles.optSub}>{e.sub}</Text>
        </View>
        {on && <MotiView from={{ scale: 0 }} animate={{ scale: 1 }} transition={popT} style={styles.optCheck}><Check size={13} color="#fff" strokeWidth={3} /></MotiView>}
      </Animated.View>
    </Pressable>
  );
}

// ---------- Chapter 1 · Daily Dose (swipe 3 real facts, then claim the streak) ----------
type Dose = { topic: string; cards: { tag: string; big: string; body: string; src: string }[] };
const DOSE_FR: Dose = {
  topic: 'Fundamental Rights',
  cards: [
    { tag: 'POLITY · ART. 32', big: '“Heart and soul” of the Constitution', body: 'Dr B.R. Ambedkar called Article 32, the right to constitutional remedies, the very soul of the Constitution.', src: 'NCERT Class 11 Polity · Ch 2 · Rights' },
    { tag: 'POLITY · WRITS', big: '5 writs the Supreme Court can issue', body: 'Habeas Corpus, Mandamus, Prohibition, Certiorari and Quo Warranto, to enforce Fundamental Rights.', src: 'NCERT Class 11 Polity · Ch 2 · Rights' },
    { tag: 'PRELIMS TRAP', big: 'Art. 32 vs Art. 226', body: 'The Supreme Court’s writs (Art. 32) are for Fundamental Rights. High Courts (Art. 226) can issue them for any other purpose too, so their writ power is wider.', src: 'Constitution of India' },
  ],
};
const DOSE_TN: Dose = {
  topic: 'Social Reform in Tamil Nadu',
  cards: [
    { tag: 'UNIT 8 · TN HISTORY', big: 'Self-Respect Movement, 1925', body: 'Started by E.V. Ramasamy (Periyar) to fight caste discrimination and promote rational thinking.', src: 'Samacheer Class 10 · Social Transformation in TN' },
    { tag: 'UNIT 8 · TN HISTORY', big: '“Vaikom Veerar”', body: 'Periyar earned this title for his role in the Vaikom Satyagraha (1924–25) for the right of all castes to use temple roads.', src: 'Samacheer Class 10 · Social Transformation in TN' },
    { tag: 'GROUP 1 · 2 FAVOURITE', big: 'Kudi Arasu, 1925', body: 'Periyar used the press to spread rationalist thought, starting with Kudi Arasu (Democracy) in 1925, then Revolt and Puratchi.', src: 'Samacheer Class 10 · Social Transformation in TN' },
  ],
};
const doseFor = (exam: string | null) => (exam === 'tnpsc' ? DOSE_TN : DOSE_FR);

function DoseCard({ c, i, depth, onDone }: { c: Dose['cards'][number]; i: number; depth: number; onDone: () => void }) {
  const x = useSharedValue(0);
  const fly = (dir: number) => { x.value = withTiming(dir * width * 1.2, { duration: 260 }, (f) => { if (f) runOnJS(onDone)(); }); };
  const pan = Gesture.Pan().enabled(depth === 0)
    .onUpdate((e) => { x.value = e.translationX; })
    .onEnd((e) => { if (Math.abs(e.translationX) > 80 || Math.abs(e.velocityX) > 700) runOnJS(fly)(e.translationX < 0 ? -1 : 1); else x.value = withSpring(0, { damping: 15 }); });
  const tap = Gesture.Tap().enabled(depth === 0).onEnd(() => { runOnJS(fly)(-1); });
  const st = useAnimatedStyle(() => ({
    transform: [
      { translateY: withSpring(depth * 12, { damping: 16 }) },
      { scale: withSpring(1 - depth * 0.05, { damping: 16 }) },
      { translateX: x.value },
      { rotate: `${x.value / 22}deg` },
    ],
    opacity: withTiming(depth > 2 ? 0 : 1),
  }));
  const accent = ['#0D9488', '#6366F1', '#F59E0B'][i % 3];
  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <Animated.View style={[styles.doseCard, { zIndex: 10 - depth }, st]}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: accent, opacity: 0.05 }]} />
        {depth === 0 && (
          <View pointerEvents="none" style={styles.doseWave}>
            <WebView source={{ html: LIQUID_CANVAS_HTML }} scrollEnabled={false} style={{ width: '100%', height: 75, backgroundColor: 'transparent' }} containerStyle={{ backgroundColor: 'transparent' }} androidLayerType="hardware" />
            <LinearGradient colors={['transparent', 'rgba(255,255,255,0.40)', '#FFFFFF']} style={StyleSheet.absoluteFill} pointerEvents="none" />
          </View>
        )}
        <View style={styles.doseTop}>
          <View style={styles.doseKickRow}>
            <View style={[styles.doseEmblem, { backgroundColor: accent }]}><BookOpen size={13} color="#FFFFFF" /></View>
            <Text style={styles.doseKick}>DAILY DOSE</Text>
          </View>
          <View style={[styles.dosePill, { borderColor: accent + '33' }]}><Text style={styles.dosePillT}>{i + 1} / 3</Text></View>
        </View>
        <View style={[styles.doseTagPill, { backgroundColor: accent + '14' }]}><Text style={[styles.doseTag, { color: accent }]}>{c.tag}</Text></View>
        <Text style={styles.doseBig}>{c.big}</Text>
        <Text style={styles.doseBody}>{c.body}</Text>
        <View style={styles.doseSrc}><BadgeCheck size={12} color={TEAL_DARK} /><Text style={styles.doseSrcT} numberOfLines={1}>{c.src}</Text></View>
      </Animated.View>
    </GestureDetector>
  );
}

// Your exam's plan -> today's lesson (Reading Notes) -> a quiz on what you just read -> streak.
const PLAN: Record<string, { exam: string; days: string[] }> = {
  upsc: { exam: 'UPSC CSE', days: ['Fundamental Rights', 'Directive Principles', 'Fundamental Duties'] },
  tnpsc: { exam: 'TNPSC Group 1 · 2 · 4', days: ['Social Reform in TN', 'Freedom Struggle in TN', 'Early Revolts in TN'] },
  ssc: { exam: 'SSC CGL', days: ['Fundamental Rights', 'Parliament', 'Constitutional Bodies'] },
  bank: { exam: 'Banking', days: ['Fundamental Rights', 'Parliament', 'Constitutional Bodies'] },
  school: { exam: 'Class 6–12', days: ['Fundamental Rights', 'Directive Principles', 'Fundamental Duties'] },
};
const MISSION = [
  { Icon: BookOpen, t: 'Reading Notes' },
  { Icon: Layers, t: 'Recall Cards' },
  { Icon: Headphones, t: 'Video Lessons' },
  { Icon: ListChecks, t: 'Exam Practice' },
  { Icon: FileText, t: 'Current Affairs' },
];
const DOSE_Q = {
  fr: { q: 'Which Article did Dr Ambedkar call the “heart and soul” of the Constitution?', opts: ['Article 14', 'Article 32', 'Article 21'], right: 1 },
  tn: { q: 'In which year did Periyar start the Self-Respect Movement?', opts: ['1920', '1925', '1937'], right: 1 },
};

function ChDose({ exam, idx, onNext, quiz, onAnswer, claimed, streak }: { exam: string | null; idx: number; onNext: () => void; quiz: number | null; onAnswer: (i: number, ok: boolean) => void; claimed: boolean; streak: number }) {
  const d = doseFor(exam);
  const plan = PLAN[exam ?? 'upsc'] ?? PLAN.upsc;
  const Q = exam === 'tnpsc' ? DOSE_Q.tn : DOSE_Q.fr;
  const read = idx >= 3;
  const answered = quiz !== null;
  const activePhase = read ? 3 : 0;
  return (
    <View style={styles.step}>
      {/* the plan for their exam */}
      <View style={styles.planHead}>
        <Text style={styles.kicker}>YOUR {plan.exam.toUpperCase()} PLAN</Text>
        <Text style={styles.planDay}>Day 1</Text>
      </View>
      <View style={styles.planRow}>
        {plan.days.map((t, i) => (
          <View key={t} style={[styles.planChip, i === 0 && styles.planChipOn]}>
            <Text style={[styles.planChipD, i === 0 && { color: '#FFFFFF' }]}>DAY {i + 1}</Text>
            <Text style={[styles.planChipT, i === 0 && { color: '#FFFFFF' }]} numberOfLines={2}>{t}</Text>
          </View>
        ))}
      </View>

      {/* today's mission: the real Daily Mission phases */}
      <View style={styles.phaseRow}>
        {MISSION.map((m, i) => {
          const on = i === activePhase, done = (read && i === 0) || (answered && i === 3);
          return (
            <View key={m.t} style={styles.phaseItem}>
              <View style={[styles.phaseDot, on && styles.phaseDotOn, done && styles.phaseDotDone]}>
                {done ? <Check size={12} color="#fff" strokeWidth={3} /> : <m.Icon size={12} color={on ? '#fff' : FAINT} />}
              </View>
              <Text style={[styles.phaseT, (on || done) && { color: TEAL_DARK }]} numberOfLines={2}>{m.t}</Text>
            </View>
          );
        })}
      </View>

      {!read ? (
        <>
          <GestureHandlerRootView style={styles.doseStack}>
            {d.cards.map((c, i) => i < idx ? null : <DoseCard key={i} c={c} i={i} depth={i - idx} onDone={onNext} />).reverse()}
          </GestureHandlerRootView>
          <Text style={[styles.helper, { textAlign: 'center', marginTop: 2 }]}>Swipe or tap to read today’s notes</Text>
        </>
      ) : !answered || !claimed ? (
        <MotiView from={{ opacity: 0, translateY: 12 }} animate={{ opacity: 1, translateY: 0 }} transition={enterT} style={{ marginTop: 14 }}>
          <Text style={styles.dqKick}>EXAM PRACTICE · FROM WHAT YOU JUST READ</Text>
          <Text style={styles.dqQ}>{Q.q}</Text>
          <View style={{ gap: 8, marginTop: 10 }}>
            {Q.opts.map((o, i) => {
              const show = answered && (i === Q.right || i === quiz);
              const ok = i === Q.right;
              return (
                <Pressable key={o} disabled={answered} onPress={() => onAnswer(i, ok)}>
                  <View style={[styles.pyqOpt, show && (ok ? styles.pyqRight : styles.pyqWrong)]}>
                    <Text style={[styles.pyqOptT, show && { color: ok ? TEAL_DARK : '#DC2626' }]}>{o}</Text>
                    {show && (ok ? <Check size={15} color={TEAL} strokeWidth={3} /> : <Text style={styles.pyqX}>✕</Text>)}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {answered && (
            <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={enterT} style={[styles.streakMini]}>
              <Flame size={18} color={ORANGE} />
              <Text style={styles.streakMiniT}>{quiz === Q.right ? 'Spot on! ' : ''}Day 1 done. Claim your streak.</Text>
            </MotiView>
          )}
        </MotiView>
      ) : (
        <MotiView from={{ opacity: 0, translateY: 14 }} animate={{ opacity: 1, translateY: 0 }} transition={enterT}>
          <TactileCard style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }}>
            <View style={styles.flameCircle}>
              <LottieView source={require('@/assets/lotties/daystreak.json')} autoPlay loop style={{ width: 64, height: 64 }} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.streakLbl}>YOUR STREAK</Text>
              <Text style={styles.streakVal}>{streak} <Text style={styles.streakDays}>day{streak === 1 ? '' : 's'}</Text></Text>
            </View>
            <MotiView from={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={popT} style={styles.claimedPill}><Check size={12} color="#fff" strokeWidth={3} /><Text style={styles.claimedT}>Claimed</Text></MotiView>
          </TactileCard>
          <Text style={styles.helper}>Tomorrow: Day 2 · {plan.days[1]}. A new lesson and quiz every day.</Text>
        </MotiView>
      )}
    </View>
  );
}

// ---------- Chapter 2 · build ----------
const OUTS = [
  { Icon: Headphones, label: 'Podcast', tint: '#0F766E' },
  { Icon: Layers, label: 'Flashcards', tint: '#D97706' },
  { Icon: ListChecks, label: 'Quiz', tint: '#DC2626' },
  { Icon: FileText, label: 'Notes', tint: '#15803D' },
  { Icon: Brain, label: 'Mind Map', tint: '#7C3AED' },
];
// Real books + chapter titles (checked against textbook_source_chapters / textbook_chunks).
type Book = { id: string; board: string; cls: string; title: string; c1: string; c2: string; chapters: { t: string; parts: string[] }[] };
const BOOKS: Book[] = [
  {
    id: 'polity', board: 'NCERT', cls: 'Class 11', title: 'Indian Constitution at Work', c1: '#0F766E', c2: '#134E4A',
    chapters: [
      { t: 'Constitution: Why and How?', parts: ['Why do we need a constitution?', 'The Constituent Assembly', 'Provisions borrowed from other constitutions'] },
      { t: 'Rights in the Indian Constitution', parts: ['Fundamental Rights (Art. 14–32)', 'Right to constitutional remedies and writs', 'Directive Principles of State Policy'] },
      { t: 'Election and Representation', parts: ['First-past-the-post system', 'Reserved constituencies', 'The Election Commission'] },
      { t: 'Executive', parts: ['Parliamentary executive', 'President, Prime Minister and Council of Ministers', 'The permanent executive'] },
      { t: 'Legislature', parts: ['Lok Sabha and Rajya Sabha', 'How a bill becomes a law', 'Parliament controlling the executive'] },
      { t: 'Judiciary', parts: ['Independence of the judiciary', 'Jurisdiction of the Supreme Court', 'Judicial activism and PIL'] },
      { t: 'Federalism', parts: ['Federal features of the Constitution', 'A strong central government', 'Special provisions for some states'] },
      { t: 'Local Governments', parts: ['73rd and 74th Amendments', 'Panchayati Raj', 'Urban local bodies'] },
      { t: 'Constitution as a Living Document', parts: ['How the Constitution is amended', 'Basic structure doctrine', 'Why so many amendments?'] },
      { t: 'The Philosophy of the Constitution', parts: ['Core values in the Preamble', 'Procedural achievements', 'Criticisms and limitations'] },
    ],
  },
  {
    id: 'samacheer', board: 'SAMACHEER', cls: 'Class 10 · History', title: 'Social Science', c1: '#EA580C', c2: '#9A3412',
    chapters: [
      { t: 'Outbreak of World War I and Its Aftermath', parts: ['Causes of the First World War', 'Course of the war', 'Treaty of Versailles'] },
      { t: 'The World between Two World Wars', parts: ['The Great Depression', 'Rise of Fascism in Italy', 'Nazism in Germany'] },
      { t: 'World War II', parts: ['Causes of the Second World War', 'Major turning points', 'Formation of the UNO'] },
      { t: 'The World after World War II', parts: ['The Cold War', 'NATO and the Warsaw Pact', 'Decolonisation'] },
      { t: 'Social and Religious Reform Movements in the 19th Century', parts: ['Brahmo Samaj', 'Arya Samaj', 'Reform movements in Tamil Nadu'] },
      { t: 'Early Revolts against British Rule in Tamil Nadu', parts: ['The Palayakkarar revolts', 'Kattabomman and the Marudhu brothers', 'Vellore Revolt, 1806'] },
      { t: 'Anti-Colonial Movements and the Birth of Nationalism', parts: ['Founding of the Indian National Congress', 'Partition of Bengal, 1905', 'The Swadeshi Movement'] },
      { t: 'Nationalism: Gandhian Phase', parts: ['Non-Cooperation Movement', 'Civil Disobedience and the Salt March', 'Quit India Movement'] },
      { t: 'Freedom Struggle in Tamil Nadu', parts: ['Swadeshi in Tamil Nadu: V.O. Chidambaram', 'Vedaranyam Salt Satyagraha', 'Quit India in Tamil Nadu'] },
      { t: 'Social Transformation in Tamil Nadu', parts: ['Self-Respect Movement, 1925', 'Vaikom Satyagraha', 'Periyar and the press: Kudi Arasu'] },
    ],
  },
];
type ShelfPick = { b: number; c: number } | null;
const BUILD_STEPS = ['Reading the chapter', 'Mapping it to your syllabus', 'Linking past-year questions'];

function BookCover({ book, on, dim, onPress }: { book: Book; on: boolean; dim: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1 }}>
      <MotiView animate={{ translateY: on ? -10 : 0, scale: on ? 1.03 : 1, opacity: dim ? 0.45 : 1 }} transition={popT}>
        <LinearGradient colors={[book.c1, book.c2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.cover, on && styles.coverOn]}>
          <View style={styles.coverSpine} />
          <Text style={styles.coverBoard}>{book.board}</Text>
          <Text style={styles.coverTitle}>{book.title}</Text>
          <Text style={styles.coverCls}>{book.cls}</Text>
        </LinearGradient>
      </MotiView>
    </Pressable>
  );
}

function ChBuild({ exam, built, building, pick, onPick }: { exam: string | null; built: boolean; building: boolean; pick: ShelfPick; onPick: (p: ShelfPick) => void }) {
  const order = exam === 'tnpsc' ? [1, 0] : [0, 1];
  const [book, setBook] = useState<number | null>(null);
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (!building) { setPhase(0); return; }
    const ids = [800, 1650].map((ms, i) => setTimeout(() => setPhase(i + 1), ms));
    return () => ids.forEach(clearTimeout);
  }, [building]);

  if (built && pick) {
    const B = BOOKS[pick.b], C = B.chapters[pick.c];
    return (
      <View style={styles.step}>
        <Text style={styles.kicker}>YOUR LESSON IS READY</Text>
        <Text style={styles.h1}>{C.t}</Text>
        <TactileCard style={{ marginTop: 14, padding: 14, gap: 10 }}>
          {C.parts.map((t, i) => (
            <MotiView key={t} from={{ opacity: 0, translateX: -10 }} animate={{ opacity: 1, translateX: 0 }} transition={{ ...enterT, delay: i * 90 }} style={styles.lessonRow}>
              <View style={styles.lessonNum}><Text style={styles.lessonNumT}>{i + 1}</Text></View>
              <Text style={styles.lessonT}>{t}</Text>
            </MotiView>
          ))}
          <View style={styles.lessonFoot}><BadgeCheck size={13} color={TEAL} /><Text style={styles.lessonFootT}>{B.board === 'NCERT' ? 'NCERT' : 'Samacheer'} {B.cls} · Ch {pick.c + 1} · with linked PYQs</Text></View>
        </TactileCard>
        <View style={styles.outsWrap}>
          {OUTS.map((o, i) => (
            <MotiView key={o.label} from={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', damping: 14, stiffness: 180, delay: 250 + i * 60 }} style={styles.kitChip}>
              <o.Icon size={14} color={o.tint} /><Text style={styles.kitChipT}>{o.label}</Text>
            </MotiView>
          ))}
        </View>
      </View>
    );
  }

  const open = book !== null ? BOOKS[book] : null;
  return (
    <View style={styles.step}>
      <Text style={styles.kicker}>YOUR TEXTBOOK SHELF</Text>
      <Text style={styles.h1}>Pick a chapter.{'\n'}<Text style={styles.accent}>Get a full lesson.</Text></Text>
      <View style={styles.shelf}>
        {order.map((bi) => (
          <BookCover key={bi} book={BOOKS[bi]} on={book === bi} dim={book !== null && book !== bi} onPress={() => { if (building) return; hap.light(); setBook(bi); onPick(null); }} />
        ))}
        <View style={styles.coverMore}><Text style={styles.coverMoreT}>NCERT &{'\n'}Samacheer{'\n'}Class 6–12</Text></View>
      </View>
      <View style={styles.shelfBoard} />

      {!open ? (
        <Text style={[styles.helper, { textAlign: 'center' }]}>Tap a book to open it</Text>
      ) : building && pick ? (
        <MotiView from={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ marginTop: 14, gap: 10 }}>
          <View style={[styles.chRow, styles.chRowOn]}>
            <View style={[styles.chNum, { backgroundColor: TEAL }]}><Text style={[styles.chNumT, { color: '#fff' }]}>{pick.c + 1}</Text></View>
            <Text style={[styles.chT, { color: TEAL_DARK }]} numberOfLines={1}>{open.chapters[pick.c].t}</Text>
          </View>
          {BUILD_STEPS.map((t, i) => (
            <MotiView key={t} from={{ opacity: 0 }} animate={{ opacity: i <= phase ? 1 : 0.35 }} transition={{ type: 'timing', duration: 250 }} style={styles.buildRow}>
              {i < phase ? <Check size={15} color={TEAL} strokeWidth={3} /> : i === phase ? <ActivityIndicator size="small" color={TEAL} /> : <View style={styles.buildDot} />}
              <Text style={styles.buildT}>{t}</Text>
            </MotiView>
          ))}
        </MotiView>
      ) : (
        <View style={{ marginTop: 12, gap: 7 }}>
          {open.chapters.map((c, i) => {
            const on = pick?.b === book && pick?.c === i;
            return (
              <MotiView key={c.t} from={{ opacity: 0, translateY: 10 }} animate={{ opacity: 1, translateY: 0 }} transition={{ ...enterT, delay: i * 35 }}>
                <Pressable onPress={() => { hap.light(); onPick({ b: book!, c: i }); }} style={[styles.chRow, on && styles.chRowOn]}>
                  <View style={[styles.chNum, on && { backgroundColor: TEAL }]}><Text style={[styles.chNumT, on && { color: '#fff' }]}>{i + 1}</Text></View>
                  <Text style={[styles.chT, on && { color: TEAL_DARK }]} numberOfLines={1}>{c.t}</Text>
                  {on && <Check size={15} color={TEAL} strokeWidth={3} />}
                </Pressable>
              </MotiView>
            );
          })}
        </View>
      )}
      <Text style={[styles.helper, { textAlign: 'center', marginTop: 12 }]}>You can also add your own PDF or link later.</Text>
    </View>
  );
}

// ---------- Chapter 3 · ask ----------
function ChAsk({ asked, onAsk }: { asked: boolean; onAsk: () => void }) {
  const [typed, setTyped] = useState(false);
  return (
    <View style={styles.step}>
      <Text style={styles.h1}>Learn from your textbooks.{'\n'}<Text style={styles.accent}>Not from AI guesses.</Text></Text>
      <Text style={styles.helper}>Miga answers from NCERT and Samacheer, and shows the exact chapter. Tap the question.</Text>
      <View style={{ marginTop: 14, gap: 9 }}>
        <View>
          <Pressable onPress={onAsk} disabled={asked} style={[styles.chatUser, asked && { opacity: 0.9 }]}>
            <Text style={styles.chatUserT}>Is the Supreme Court bound to give advice when the President asks under Article 143?</Text>
          </Pressable>
          {!asked && (
            <View pointerEvents="none" style={styles.handHint}>
              <LottieView source={require('@/assets/lotties/click.json')} autoPlay loop style={{ width: 72, height: 72 }} />
            </View>
          )}
        </View>
        <AnimatePresence>
          {asked && (
            <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={enterT} style={styles.chatMiga}>
              <TypeAnswer onDone={() => setTyped(true)} />
              {typed && (
              <MotiView from={{ opacity: 0, translateY: 6 }} animate={{ opacity: 1, translateY: 0 }} transition={enterT} style={styles.citeCard}>
                <View style={styles.citeHead}><BadgeCheck size={13} color={TEAL} /><Text style={styles.citeHeadT}>FROM YOUR TEXTBOOK · VERIFIED</Text></View>
                <Text style={styles.citeBook}>NCERT Class 11 · Indian Constitution at Work</Text>
                <Text style={styles.citeCh}>Chapter 6 · Judiciary  ›  Advisory Jurisdiction</Text>
              </MotiView>
              )}
            </MotiView>
          )}
        </AnimatePresence>
      </View>
    </View>
  );
}
function TypeAnswer({ onDone }: { onDone?: () => void }) {
  // Grounded in NCERT Class 11 Polity, Ch 6 Judiciary, "Advisory Jurisdiction" (checked against our textbook corpus).
  const en = 'No. The President can refer any matter of public importance, or one that needs the Constitution interpreted, to the Supreme Court. But as your textbook puts it, "the Supreme Court is not bound to give advice on such matters and the President is not bound to accept such an advice."';
  return <Typewriter text={en} onDone={onDone} />;
}

// ---------- Chapter 4 · real PYQ from the bank (per exam) + proof of scale ----------
// Each question is copied from our live PYQ bank (official answer keys) and its explanation checked.
const REAL_PYQ: Record<string, { tag: string; q: string; opts: string[]; right: number; why: string }> = {
  upsc: {
    tag: 'UPSC PRELIMS 2024 · GS PAPER I · Q61',
    q: 'Who was the Provisional President of the Constituent Assembly before Dr. Rajendra Prasad took over?',
    opts: ['C.C. Rajagopalachari', 'Dr. B.R. Ambedkar', 'T.T. Krishnamachari', 'Dr. Sachchidananda Sinha'], right: 3,
    why: 'Dr Sachchidananda Sinha, the oldest member, chaired the first sitting on 9 December 1946. Dr Rajendra Prasad was elected President on 11 December 1946.',
  },
  tnpsc: {
    tag: 'TNPSC GROUP I PRELIMS 2024 · Q17',
    q: 'Who was the first accused in the Ashe murder case?',
    opts: ['Sankara Krishnan', 'Nilakanda Brahmachari', 'Madasami', 'Vanchinathan'], right: 1,
    why: 'Nilakanda Brahmachari was named the first accused in the 1911 Ashe murder case. Vanchinathan, who shot Collector Ashe at Maniyachi, died at the spot.',
  },
  ssc: {
    tag: 'SSC CGL TIER I 2023',
    q: 'Which of the following institutions was set up in 1982 in order to streamline credit facilities to farmers at a national level?',
    opts: ['NEDFI', 'NABARD', 'IFCI', 'SIDBI'], right: 1,
    why: 'NABARD was set up on 12 July 1982 to bring rural and agricultural credit under one national institution.',
  },
};
REAL_PYQ.bank = REAL_PYQ.ssc;
REAL_PYQ.school = REAL_PYQ.upsc;
const PROOF = [
  { v: '27,000+', l: 'real PYQs' },
  { v: '190,000+', l: 'practice Qs' },
  { v: '8', l: 'exams' },
];
const PYQ_EXAMS = ['UPSC 1993–2026', 'TNPSC Group 1 · 2 · 4', 'UPPSC', 'BPSC', 'SSC CGL', 'RRB', 'JEE', 'NEET', 'NCERT', 'Samacheer'];

function ExamTicker() {
  const x = useSharedValue(0);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!w) return;
    x.value = 0;
    x.value = withRepeat(withTiming(-w, { duration: w * 30, easing: Easing.linear }), -1, false);
  }, [w]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const row = (k: string) => (
    <View key={k} style={styles.tickRow} onLayout={k === 'a' ? (e) => setW(e.nativeEvent.layout.width) : undefined}>
      {PYQ_EXAMS.map((e, i) => (
        <View key={e} style={[styles.tickChip, i % 3 === 0 && styles.tickChipHot]}>
          <Text style={[styles.tickT, i % 3 === 0 && { color: '#FFFFFF' }]}>{e}</Text>
        </View>
      ))}
    </View>
  );
  return (
    <View style={styles.tickClip}>
      <Animated.View style={[{ flexDirection: 'row' }, st]}>{row('a')}{row('b')}</Animated.View>
    </View>
  );
}

function ChPyq({ exam, answered, onAnswer }: { exam: string | null; answered: boolean; onAnswer: (c: boolean) => void }) {
  const P = REAL_PYQ[exam ?? 'upsc'] ?? REAL_PYQ.upsc;
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <View style={styles.step}>
      {/* scale proof */}
      <View style={styles.proofCard}>
        <View style={styles.proofRow}>
          {PROOF.map((s, i) => (
            <MotiView key={s.l} from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={{ ...enterT, delay: i * 90 }} style={[styles.proofCell, i > 0 && styles.proofDiv]}>
              <Text style={styles.proofV}>{s.v}</Text>
              <Text style={styles.proofL}>{s.l}</Text>
            </MotiView>
          ))}
        </View>
        <ExamTicker />
      </View>

      <View style={styles.realTag}><BadgeCheck size={12} color={TEAL_DARK} /><Text style={styles.realTagT}>{P.tag}</Text></View>
      <Text style={[styles.h1, { fontSize: 19, lineHeight: 26 }]}>{P.q}</Text>
      <View style={{ gap: 9, marginTop: 12 }}>
        {P.opts.map((t, i) => {
          const ok = i === P.right;
          const show = answered && (ok || picked === i);
          return (
            <Pressable key={t} disabled={answered} onPress={() => { setPicked(i); onAnswer(ok); }}>
              <View style={[styles.pyqOpt, show && (ok ? styles.pyqRight : styles.pyqWrong)]}>
                <Text style={styles.pyqLetter}>{String.fromCharCode(65 + i)}</Text>
                <Text style={[styles.pyqOptT, { flex: 1 }, show && { color: ok ? TEAL_DARK : '#DC2626' }]}>{t}</Text>
                {show && (ok ? <Check size={15} color={TEAL} strokeWidth={3} /> : <Text style={styles.pyqX}>✕</Text>)}
              </View>
            </Pressable>
          );
        })}
      </View>
      {answered && (
        <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={enterT} style={styles.explainCard}>
          <Text style={styles.explainT}><Text style={styles.explainWhy}>{picked === P.right ? 'Correct! ' : 'Answer: ' + String.fromCharCode(65 + P.right) + '. '}</Text>{P.why}</Text>
          <Text style={styles.explainFoot}>One of 27,000+ real questions waiting for you, sorted by exam and year.</Text>
        </MotiView>
      )}
    </View>
  );
}

// ---------- Chapter 5 · theatre (24x7 live study hall) ----------
function ChTheatre({ seated }: { seated: boolean }) {
  const pulse = useSharedValue(0);
  useEffect(() => { pulse.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }), -1, false); }, []);
  const ring = useAnimatedStyle(() => ({ opacity: 1 - pulse.value, transform: [{ scale: 1 + pulse.value * 1.6 }] }));
  return (
    <View style={styles.step}>
      <Text style={styles.kicker}>MINDGAINS ORBIT</Text>
      <Text style={styles.h1}>Study together with{'\n'}<Text style={styles.accent}>all of India, 24×7</Text></Text>
      <View style={styles.theatre}>
        {/* glimpse of the real Theatre trailer (muted, loops) */}
        <Video source={require('@/assets/onboarding/theatre-glimpse.mp4')} style={StyleSheet.absoluteFill} resizeMode={ResizeMode.COVER} shouldPlay isLooping isMuted />
        <LinearGradient colors={['rgba(2,6,23,0.55)', 'transparent', 'transparent', 'rgba(2,6,23,0.85)']} locations={[0, 0.25, 0.6, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={styles.liveRow}>
          <View style={{ width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={[styles.liveDot, { position: 'absolute' }, ring]} />
            <View style={styles.liveDot} />
          </View>
          <Text style={styles.liveT}>LIVE · 24×7</Text>
        </View>
        <View style={{ marginTop: 'auto' }}>
          {seated ? (
            <MotiView from={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={popT} style={styles.seatBadge}>
              <Check size={13} color="#043D38" strokeWidth={3} /><Text style={styles.seatBadgeT}>Your seat is saved</Text>
            </MotiView>
          ) : (
            <Text style={styles.stageT}>One hall. The whole country. Daily classes, live quizzes and reactions together.</Text>
          )}
        </View>
      </View>
      <View style={styles.hallRow}>
        {['English & Tamil TNPSC halls', 'Live quiz every 4 min', 'Top 5 on screen'].map((h) => <View key={h} style={styles.hallChip}><Text style={styles.hallChipT}>{h}</Text></View>)}
      </View>
    </View>
  );
}

// ---------- Chapter 5 · save ----------
function ChSave({ exam, streak, xp }: { exam: string | null; streak: number; xp: number }) {
  const items = [
    { icon: Flame, tint: ORANGE, t: `${streak}-day streak`, ok: streak > 0 },
    { icon: Zap, tint: TEAL, t: `${xp} XP earned`, ok: xp > 0 },
    { icon: FileText, tint: '#7C3AED', t: 'Lesson built', ok: true },
    { icon: MessageCircle, tint: '#0EA5E9', t: 'Asked Miga', ok: true },
    { icon: Trophy, tint: '#F59E0B', t: 'PYQ answered', ok: true },
    { icon: Users, tint: '#E11D48', t: 'Seat in Orbit', ok: true },
  ];
  return (
    <View style={styles.step}>
      <LottieView source={require('@/assets/lotties/success-check.json')} autoPlay loop={false} style={{ width: 84, height: 84, alignSelf: 'center' }} />
      <Text style={styles.h1c}>You're all set!</Text>
      <Text style={styles.subc}>Save your progress and start today.</Text>
      <TactileCard style={{ marginTop: 14, padding: 6 }}>
        {items.map((it, i) => (
          <MotiView key={it.t} from={{ opacity: 0, translateX: -12 }} animate={{ opacity: 1, translateX: 0 }} transition={{ ...enterT, delay: 100 + i * 70 }} style={[styles.saveItem, i < items.length - 1 && styles.saveDiv]}>
            <View style={[styles.saveIcon, { backgroundColor: it.tint + '1E' }]}><it.icon size={17} color={it.tint} fill={it.tint} /></View>
            <Text style={styles.saveText}>{it.t}</Text>
            <View style={styles.saveCheck}><Check size={12} color="#10B981" strokeWidth={3} /></View>
          </MotiView>
        ))}
      </TactileCard>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  safe: { flex: 1 },

  // HUD
  hud: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 8 },
  hudBack: { width: 26 },
  hudChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: LINE, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, minWidth: 46, justifyContent: 'center' },
  hudChipT: { fontFamily: 'Poppins-Bold', fontSize: 12.5 },
  track: { flex: 1, height: 14, borderRadius: 7, backgroundColor: '#EDF1F5', overflow: 'hidden' },
  trackFill: { height: '100%', borderRadius: 7, backgroundColor: TEAL, paddingHorizontal: 3, paddingTop: 3, overflow: 'hidden' },
  trackHi: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.5)' },
  trackShimmer: { position: 'absolute', top: 0, bottom: 0, width: 24, backgroundColor: 'rgba(255,255,255,0.6)', transform: [{ skewX: '-20deg' }] },

  // Miga zone
  migaZone: { width: '100%', marginTop: 8 },
  migaAbs: { position: 'absolute', left: 0, top: 0, width: HALO, height: HALO },
  halo: { width: HALO, height: HALO, alignItems: 'center', justifyContent: 'center' },
  tipWrap: { position: 'absolute', top: HALO + 14, left: 24, right: 24, alignItems: 'center' },
  tipArrow: { width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: INK },
  tip: { backgroundColor: INK, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 10, minHeight: 42, justifyContent: 'center' },
  tipT: { color: '#FFFFFF', textAlign: 'center' },
  chatWrap: { position: 'absolute', left: 20 + SMALL + 12, right: 20, bottom: 4, minHeight: SMALL, justifyContent: 'center' },
  migaAvatar: { width: FACE, height: FACE, borderRadius: FACE / 2, overflow: 'hidden', backgroundColor: '#DDF7F5', alignItems: 'center', justifyContent: 'flex-start' },
  rigInner: { width: RIG_SIZE, height: RIG_SIZE, alignItems: 'center', justifyContent: 'center', marginTop: -18 },
  rigLoading: { ...StyleSheet.absoluteFillObject, backgroundColor: TEAL_SOFT, alignItems: 'center', justifyContent: 'center' },
  bubble: { backgroundColor: '#FFFFFF', borderRadius: 20, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 11, minHeight: 48, justifyContent: 'center', shadowColor: '#0F172A', shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  bubbleT: { fontFamily: 'Inter-Medium', fontSize: 14, lineHeight: 20, color: INK },
  bubbleTail: { position: 'absolute', left: -8, top: 20, width: 0, height: 0, borderTopWidth: 7, borderBottomWidth: 7, borderRightWidth: 8, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderRightColor: TEAL_BD },

  viewport: { flex: 1, paddingHorizontal: 22, paddingTop: 14 },
  step: { flex: 1 },
  h1: { fontFamily: 'Poppins-Bold', fontSize: 22, lineHeight: 29, color: INK, letterSpacing: -0.4 },
  h1c: { fontFamily: 'Poppins-Bold', fontSize: 24, color: INK, textAlign: 'center', marginTop: 0 },
  accent: { color: TEAL },
  kicker: { fontFamily: 'Poppins-Bold', fontSize: 10.5, color: TEAL_DARK, letterSpacing: 1, marginBottom: 8 },
  helper: { fontFamily: 'Inter-Medium', fontSize: 12.5, color: MUTED, marginTop: 14 },
  subc: { fontFamily: 'Inter-Medium', fontSize: 14, color: MUTED, textAlign: 'center', marginTop: 4 },

  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 2, borderColor: '#E2E8F0', borderBottomWidth: 4, borderBottomColor: '#CBD5E1' },

  // exam rows
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 2, borderColor: '#E7EDF3', borderBottomWidth: 4, borderBottomColor: '#D9E1EA', paddingHorizontal: 14, minHeight: 66 },
  optRowOn: { borderColor: TEAL, borderBottomColor: TEAL, backgroundColor: TEAL_SOFT },
  optIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.04)' },
  optLabel: { fontFamily: 'Poppins-Bold', fontSize: 15.5, color: INK },
  optSub: { fontFamily: 'Inter-Regular', fontSize: 12, color: MUTED, marginTop: 1 },
  optCheck: { width: 24, height: 24, borderRadius: 12, backgroundColor: TEAL, alignItems: 'center', justifyContent: 'center' },

  // streak
  doseStack: { height: 268, marginTop: 14 },
  doseCard: { position: 'absolute', left: 0, right: 0, top: 0, height: 248, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#E7EEF4', backgroundColor: '#FFFFFF', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 14, shadowColor: '#0F172A', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  doseWave: { position: 'absolute', top: 0, left: 0, right: 0, height: 75, overflow: 'hidden' },
  doseTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  doseKickRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  doseEmblem: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  doseKick: { fontFamily: 'Poppins-Bold', fontSize: 12, letterSpacing: 0.8, color: INK },
  dosePill: { backgroundColor: '#FFFFFF', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  dosePillT: { fontFamily: 'Poppins-Bold', fontSize: 11, color: '#0F766E' },
  doseTagPill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, marginTop: 16 },
  doseTag: { fontFamily: 'Inter-SemiBold', fontSize: 10.5, letterSpacing: 0.8 },
  doseBig: { fontFamily: 'Poppins-Bold', fontSize: 19, lineHeight: 25, color: INK, marginTop: 10 },
  doseBody: { fontFamily: 'Inter-Medium', fontSize: 13.5, lineHeight: 20, color: '#475569', marginTop: 6 },
  doseSrc: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 'auto', paddingTop: 10, borderTopWidth: 1, borderTopColor: '#EEF2F6' },
  doseSrcT: { fontFamily: 'Inter-Medium', fontSize: 11.5, color: TEAL_DARK, flex: 1 },
  doseDots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 4 },
  doseDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#E2E8F0' },
  doseDotOn: { width: 22, backgroundColor: TEAL },
  doseDotDone: { backgroundColor: TEAL_BD },
  doseDoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, backgroundColor: TEAL_SOFT, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  doseDoneT: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: TEAL_DARK },
  planHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  planDay: { fontFamily: 'Poppins-SemiBold', fontSize: 12, color: TEAL_DARK, backgroundColor: TEAL_SOFT, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  planRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  planChip: { flex: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: LINE },
  planChipOn: { backgroundColor: TEAL_DARK, borderColor: TEAL_DARK },
  planChipD: { fontFamily: 'Inter-SemiBold', fontSize: 9.5, letterSpacing: 0.8, color: FAINT },
  planChipT: { fontFamily: 'Inter-SemiBold', fontSize: 11.5, lineHeight: 15, color: INK, marginTop: 2, minHeight: 30 },
  phaseRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  phaseItem: { width: 62, alignItems: 'center', gap: 5 },
  phaseDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  phaseDotOn: { backgroundColor: TEAL },
  phaseDotDone: { backgroundColor: '#10B981' },
  phaseT: { fontFamily: 'Inter-Medium', fontSize: 10, lineHeight: 12, color: FAINT, textAlign: 'center' },
  dqKick: { fontFamily: 'Inter-SemiBold', fontSize: 10.5, letterSpacing: 0.8, color: TEAL_DARK },
  dqQ: { fontFamily: 'Poppins-SemiBold', fontSize: 16, lineHeight: 22, color: INK, marginTop: 6 },
  streakMini: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, backgroundColor: '#FFF3E0', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  streakMiniT: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: '#9A3412', flex: 1 },
  flameCircle: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#FFF3E0', alignItems: 'center', justifyContent: 'center' },
  streakLbl: { fontFamily: 'Poppins-Bold', fontSize: 10, color: '#C2660A', letterSpacing: 0.8 },
  streakVal: { fontFamily: 'Poppins-Bold', fontSize: 24, color: '#9A4E06', lineHeight: 28 },
  streakDays: { fontSize: 14 },
  claimedPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#10B981', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  claimedT: { fontFamily: 'Poppins-Bold', fontSize: 11, color: '#fff' },

  // build
  sourcePlus: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#F3E8FF', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  sourceBadge: { position: 'absolute', top: -2, right: -2, width: 16, height: 16, borderRadius: 8, backgroundColor: '#7C3AED', alignItems: 'center', justifyContent: 'center' },
  sourceBadgeT: { fontFamily: 'Poppins-Bold', fontSize: 10, color: '#fff' },
  shelf: { flexDirection: 'row', gap: 10, marginTop: 18, alignItems: 'flex-end', paddingHorizontal: 4 },
  shelfBoard: { height: 8, borderRadius: 4, backgroundColor: '#E2E8F0', marginTop: -2, marginHorizontal: -4, shadowColor: '#0F172A', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 4 } },
  cover: { height: 138, borderRadius: 10, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, padding: 10, paddingLeft: 16, overflow: 'hidden', shadowColor: '#0F172A', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  coverOn: { shadowOpacity: 0.32, shadowRadius: 16, shadowOffset: { width: 0, height: 12 }, elevation: 9 },
  coverSpine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 7, backgroundColor: 'rgba(0,0,0,0.22)' },
  coverBoard: { fontFamily: 'Inter-SemiBold', fontSize: 9.5, letterSpacing: 1, color: 'rgba(255,255,255,0.75)' },
  coverTitle: { fontFamily: 'Poppins-Bold', fontSize: 13, lineHeight: 17, color: '#FFFFFF', marginTop: 6 },
  coverCls: { fontFamily: 'Inter-Medium', fontSize: 10.5, color: 'rgba(255,255,255,0.8)', marginTop: 'auto' },
  coverMore: { width: 74, height: 118, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center' },
  coverMoreT: { fontFamily: 'Inter-Medium', fontSize: 10.5, lineHeight: 15, color: MUTED, textAlign: 'center' },
  chRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: LINE },
  chRowOn: { borderColor: TEAL, backgroundColor: TEAL_SOFT },
  chNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  chNumT: { fontFamily: 'Poppins-SemiBold', fontSize: 11.5, color: MUTED },
  chT: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 13, color: INK },
  lessonRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lessonNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: TEAL_SOFT, alignItems: 'center', justifyContent: 'center' },
  lessonNumT: { fontFamily: 'Poppins-SemiBold', fontSize: 12, color: TEAL_DARK },
  lessonT: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 13.5, color: INK },
  lessonFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: LINE, paddingTop: 10 },
  lessonFootT: { fontFamily: 'Inter-Medium', fontSize: 12, color: TEAL_DARK },
  kitChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: LINE },
  kitChipT: { fontFamily: 'Inter-Medium', fontSize: 12, color: INK },
  buildRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 22 },
  buildDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#CBD5E1', marginHorizontal: 4 },
  buildT: { fontFamily: 'Inter-Medium', fontSize: 13, color: INK },
  handHint: { position: 'absolute', right: -6, bottom: -60 },
  citeCard: { backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1, borderColor: TEAL_BD, padding: 10, gap: 3 },
  citeHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  citeHeadT: { fontFamily: 'Poppins-SemiBold', fontSize: 10, letterSpacing: 0.6, color: TEAL_DARK },
  citeBook: { fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: INK },
  citeCh: { fontFamily: 'Inter-Medium', fontSize: 12, color: MUTED },
  theatre: { marginTop: 16, backgroundColor: '#020617', borderRadius: 20, padding: 14, height: 330, overflow: 'hidden' },
  seatBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: TEAL, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  seatBadgeT: { fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: '#043D38' },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#EF4444' },
  liveT: { fontFamily: 'Poppins-SemiBold', fontSize: 11, letterSpacing: 1, color: '#FCA5A5' },
  stageT: { fontFamily: 'Inter-Medium', fontSize: 13, color: '#CBD5E1', lineHeight: 19 },
  seats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 4 },
  seat: { width: 30, height: 22, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, alignItems: 'center', justifyContent: 'center' },
  seatOn: { backgroundColor: '#334155' },
  seatOff: { backgroundColor: '#1E293B' },
  seatFree: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: TEAL, borderStyle: 'dashed' },
  seatMe: { backgroundColor: TEAL },
  seatMeT: { fontFamily: 'Poppins-SemiBold', fontSize: 9, color: '#043D38' },
  hallRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  hallChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: TEAL_SOFT },
  hallChipT: { fontFamily: 'Inter-Medium', fontSize: 11.5, color: TEAL_DARK },
  sourceTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 13.5, color: INK },
  wandRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  wandT: { fontFamily: 'Poppins-SemiBold', fontSize: 12, color: TEAL },
  outsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  outChip: { width: 96, alignItems: 'center', gap: 8, paddingVertical: 14, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: '#E7EDF3', borderBottomWidth: 4, borderBottomColor: '#D9E1EA' },
  outIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  outT: { fontFamily: 'Poppins-SemiBold', fontSize: 10.5, color: INK },

  // ask
  chatUser: { alignSelf: 'flex-end', backgroundColor: TEAL, borderRadius: 14, borderBottomRightRadius: 4, paddingHorizontal: 13, paddingVertical: 9, maxWidth: '86%' },
  chatUserT: { fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: '#043D38' },
  chatMiga: { alignSelf: 'flex-start', backgroundColor: '#F4F7FA', borderRadius: 14, borderBottomLeftRadius: 4, padding: 12, gap: 8, maxWidth: '96%' },
  demoFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  srcChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: TEAL_SOFT, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  srcChipT: { fontFamily: 'Poppins-Bold', fontSize: 10, color: TEAL_DARK },
  langTog: { flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderColor: TEAL_BD, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  langTogT: { fontFamily: 'Poppins-Bold', fontSize: 10, color: TEAL_DARK },

  // pyq
  pyqOpt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 2, borderColor: '#E7EDF3', borderBottomWidth: 4, borderBottomColor: '#D9E1EA', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14 },
  pyqRight: { borderColor: TEAL, borderBottomColor: TEAL, backgroundColor: TEAL_SOFT },
  pyqWrong: { borderColor: '#FECACA', borderBottomColor: '#FCA5A5', backgroundColor: '#FEF2F2' },
  pyqOptT: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: INK },
  pyqX: { fontFamily: 'Poppins-Bold', fontSize: 14, color: '#DC2626' },
  pyqBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', marginTop: 14 },
  pyqBadgeT: { fontFamily: 'Poppins-Bold', fontSize: 11, color: TEAL_DARK },
  proofCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E7EEF4', paddingTop: 12, paddingBottom: 10, gap: 10, overflow: 'hidden', shadowColor: '#0F172A', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  proofRow: { flexDirection: 'row' },
  proofCell: { flex: 1, alignItems: 'center', gap: 1 },
  proofDiv: { borderLeftWidth: 1, borderLeftColor: '#EEF2F6' },
  proofV: { fontFamily: 'Poppins-Bold', fontSize: 17, color: TEAL_DARK, letterSpacing: -0.3 },
  proofL: { fontFamily: 'Inter-Medium', fontSize: 10.5, color: MUTED },
  tickClip: { overflow: 'hidden', height: 28, justifyContent: 'center' },
  tickRow: { flexDirection: 'row', gap: 7, paddingRight: 7 },
  tickChip: { height: 26, paddingHorizontal: 11, borderRadius: 999, backgroundColor: '#F1F5F9', justifyContent: 'center' },
  tickChipHot: { backgroundColor: TEAL_DARK },
  tickT: { fontFamily: 'Inter-SemiBold', fontSize: 11.5, color: INK },
  realTag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: TEAL_SOFT, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginTop: 14, marginBottom: 8 },
  realTagT: { fontFamily: 'Inter-SemiBold', fontSize: 10.5, letterSpacing: 0.6, color: TEAL_DARK },
  pyqLetter: { width: 22, fontFamily: 'Poppins-SemiBold', fontSize: 13, color: MUTED },
  explainFoot: { fontFamily: 'Inter-Medium', fontSize: 11.5, color: TEAL_DARK, marginTop: 6 },
  explainCard: { marginTop: 16, marginBottom: 8, backgroundColor: TEAL_SOFT, borderRadius: 12, borderWidth: 1, borderColor: TEAL_BD, padding: 12 },
  explainT: { fontFamily: 'Inter-Medium', fontSize: 12.5, lineHeight: 18, color: INK },
  explainWhy: { fontFamily: 'Poppins-Bold', color: TEAL_DARK },

  // save
  saveItem: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 12, paddingVertical: 10 },
  saveDiv: { borderBottomWidth: 1.5, borderBottomColor: '#F1F5F9' },
  saveIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  saveText: { flex: 1, fontFamily: 'Poppins-Bold', fontSize: 14, color: INK },
  saveCheck: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#DCFCE7', alignItems: 'center', justifyContent: 'center' },

  // footer
  footer: { paddingHorizontal: 22, paddingBottom: 18, paddingTop: 26 },
  googleBtn: { height: 54, borderRadius: 16, borderWidth: 2, borderColor: '#E2E8F0', borderBottomWidth: 4, borderBottomColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  googleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  googleG: { fontFamily: 'Poppins-Bold', fontSize: 18, color: '#4285F4' },
  googleText: { fontFamily: 'Poppins-Bold', fontSize: 14.5, color: INK, letterSpacing: 0.5 },
  phoneAlt: { alignItems: 'center', marginTop: 12, paddingVertical: 4 },
  phoneAltText: { fontFamily: 'Inter-Regular', fontSize: 13, color: MUTED },
  phoneAltLink: { fontFamily: 'Inter-SemiBold', color: TEAL },
});
