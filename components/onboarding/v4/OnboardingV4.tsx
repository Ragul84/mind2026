// MindGains onboarding v4: a swipeable deck of five live demo cards, then the
// sign-in destination. Storage key ('hasSeenOnboarding'), Google sign-in and
// navigation targets are unchanged from the previous version.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowRight, ChevronLeft } from 'lucide-react-native';
import Animated, {
  Extrapolate, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from '@/utils/reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { hap } from '@/components/onboarding/duo';
import { signInWithGoogle } from '@/utils/googleAuth';
import { CARDS } from '@/components/onboarding/v4/slides4';
import { FinalScreenV4 } from '@/components/onboarding/v4/FinalScreenV4';
import { PrimaryButton } from '@/components/onboarding/v4/ui';
import { FONT, NX, R, SHADOW } from '@/components/onboarding/v4/theme';

const N = CARDS.length;
const SPRING = { damping: 18, stiffness: 160, mass: 0.9 };

export default function Onboarding() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [final, setFinal] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [deckH, setDeckH] = useState(0);
  const dragX = useSharedValue(0);
  const busy = useRef(false);

  const cardW = width - 40;
  const artH = Math.max(140, Math.min(deckH * 0.4, 300));

  const finish = async () => { try { await AsyncStorage.setItem('hasSeenOnboarding', 'true'); } catch {} };
  const toAuth = async () => { await finish(); router.replace('/auth'); };
  const googleSignIn = async () => {
    setGoogleLoading(true);
    try {
      await finish();
      const res = await signInWithGoogle();
      if (res.ok) { hap.ok(); router.replace('/home'); }
      else if (!res.cancelled) { Alert.alert('Sign-in', res.error || 'Could not sign in. Try Phone OTP.'); router.replace('/auth'); }
    } catch { router.replace('/auth'); } finally { setGoogleLoading(false); }
  };

  const advanced = useCallback((i: number) => {
    busy.current = false;
    if (i >= N) { hap.med(); setFinal(true); return; }
    hap.light();
    setIndex(i);
  }, []);

  // Fly the top card off to the left, then promote the next one.
  const next = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    const target = index + 1;
    if (reduced) { dragX.value = 0; advanced(target); return; }
    dragX.value = withTiming(-width * 1.3, { duration: 260 }, (done) => {
      if (done) { dragX.value = 0; runOnJS(advanced)(target); }
    });
  }, [index, width, reduced]);

  // Bring the previous card back in from the left.
  const back = useCallback(() => {
    if (busy.current || index === 0) return;
    hap.light();
    dragX.value = reduced ? 0 : -width * 1.3;
    setIndex(index - 1);
  }, [index, width, reduced]);
  useEffect(() => { if (dragX.value !== 0) dragX.value = withSpring(0, SPRING); }, [index]);

  const pan = Gesture.Pan()
    .activeOffsetX([-14, 14])
    .failOffsetY([-12, 12])
    .onUpdate((e) => { dragX.value = index === 0 ? Math.min(e.translationX, 40) : e.translationX; })
    .onEnd((e) => {
      const goNext = e.translationX < -width * 0.28 || e.velocityX < -800;
      const goBack = index > 0 && (e.translationX > width * 0.28 || e.velocityX > 800);
      if (goNext) runOnJS(next)();
      else if (goBack) { dragX.value = withTiming(0, { duration: 1 }); runOnJS(back)(); }
      else dragX.value = withSpring(0, SPRING);
    });

  return (
    <GestureHandlerRootView style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={back} disabled={index === 0} hitSlop={10} accessibilityRole="button" accessibilityLabel="Previous card"
          style={[s.iconBtn, SHADOW, index === 0 && { opacity: 0 }]}>
          <ChevronLeft size={20} color={NX.text} strokeWidth={2.4} />
        </Pressable>
        <View style={s.dots}>
          {CARDS.map((_, i) => <Dot key={i} on={i === index} done={i < index} />)}
        </View>
        <Pressable onPress={() => { hap.light(); setFinal(true); }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Skip onboarding">
          <Text style={s.skip}>Skip</Text>
        </Pressable>
      </View>

      <View style={s.deck} onLayout={(e) => setDeckH(e.nativeEvent.layout.height)}>
        {deckH > 0 && CARDS.map((Card, i) => {
          const depth = i - index;
          if (depth < 0 || depth > 2) return null;
          const card = (
            <DeckCard key={i} depth={depth} dragX={dragX} width={width} cardW={cardW} h={deckH - 26}>
              <Card active={depth === 0} cardW={cardW} artH={artH} />
            </DeckCard>
          );
          return depth === 0 ? <GestureDetector key={i} gesture={pan}>{card}</GestureDetector> : card;
        }).reverse()}
      </View>

      <View style={[s.bottom, { paddingBottom: insets.bottom + 14 }]}>
        <Text style={s.hint}>{index === 0 ? 'Swipe the card or tap continue' : `${index + 1} of ${N}`}</Text>
        <PrimaryButton label={index === N - 1 ? "Let's go" : 'Continue'} onPress={next} icon={<ArrowRight size={19} color="#FFFFFF" strokeWidth={2.6} />} />
      </View>

      {final && (
        <FinalScreenV4 onGetStarted={toAuth} onLogin={() => router.replace('/auth')} onSkip={toAuth} onGoogle={googleSignIn} googleLoading={googleLoading} />
      )}
    </GestureHandlerRootView>
  );
}

function DeckCard({ depth, dragX, width, cardW, h, children }: {
  depth: number; dragX: SharedValue<number>; width: number; cardW: number; h: number; children: React.ReactNode;
}) {
  // Each card eases one step forward in the stack as the top card is dragged away.
  const st = useAnimatedStyle(() => {
    if (depth === 0) {
      return {
        zIndex: 3,
        transform: [
          { translateX: dragX.value },
          { translateY: Math.abs(dragX.value) * 0.04 },
          { rotate: `${interpolate(dragX.value, [-width, 0, width], [-12, 0, 12], Extrapolate.CLAMP)}deg` },
        ],
      };
    }
    const p = interpolate(Math.abs(dragX.value), [0, width * 0.6], [0, 1], Extrapolate.CLAMP);
    const d = depth - p;
    return {
      zIndex: 3 - depth,
      opacity: interpolate(d, [0, 1, 2], [1, 1, 0.7]),
      transform: [
        { translateY: interpolate(d, [0, 1, 2], [0, 16, 30]) },
        { scale: interpolate(d, [0, 1, 2], [1, 0.94, 0.88]) },
        { rotate: `${interpolate(d, [0, 1, 2], [0, depth % 2 ? 2.5 : -2.5, 0])}deg` },
      ],
    };
  });
  return <Animated.View style={[s.card, SHADOW, { width: cardW, height: h }, st]}>{children}</Animated.View>;
}

function Dot({ on, done }: { on: boolean; done: boolean }) {
  const st = useAnimatedStyle(() => ({ width: withSpring(on ? 26 : 8, SPRING) }));
  return <Animated.View style={[s.dot, st, (on || done) && { backgroundColor: NX.primary }]} />;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: NX.bg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 6 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: NX.surface, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { height: 8, borderRadius: 4, backgroundColor: '#DCE3EA' },
  skip: { fontFamily: FONT.bodySemi, fontSize: 14, color: NX.muted, width: 40, textAlign: 'right' },
  deck: { flex: 1, alignItems: 'center', paddingTop: 12 },
  card: { position: 'absolute', top: 12, backgroundColor: NX.surface, borderRadius: R.lg },
  bottom: { paddingHorizontal: 20, paddingTop: 22, gap: 10 },
  hint: { fontFamily: FONT.bodyMed, fontSize: 12, color: NX.faint, textAlign: 'center' },
});
