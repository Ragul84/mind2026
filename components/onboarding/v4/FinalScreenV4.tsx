// End of onboarding: the bento re-assembles around a celebrating Miga.
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, BookOpen, Target, Trophy } from 'lucide-react-native';
import Animated, { FadeIn } from '@/utils/reanimated';
import { Assemble, Float, GoogleMark, PrimaryButton, SecondaryButton, Tile } from './ui';
import { FONT, NX, R } from './theme';

const STEPS = [
  { icon: BookOpen, label: 'Daily mission' },
  { icon: Target, label: 'PYQs' },
  { icon: Trophy, label: 'Mock tests' },
];

export function FinalScreenV4({ onGetStarted, onLogin, onSkip, onGoogle, googleLoading }: {
  onGetStarted: () => void; onLogin: () => void; onSkip: () => void; onGoogle: () => void; googleLoading: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = height < 720;
  const W = width - 40;
  const heroH = Math.min(height * (compact ? 0.3 : 0.34), 300);
  return (
    <Animated.View entering={FadeIn.duration(260)} style={[StyleSheet.absoluteFill, s.root]}>
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={onSkip} hitSlop={12} accessibilityRole="button" accessibilityLabel="Skip to sign in"><Text style={s.skip}>Skip</Text></Pressable>
      </View>

      <View style={{ paddingHorizontal: 20, gap: 12, paddingTop: 26 }}>
        <Assemble order={0} tilt={-2} style={{ height: heroH }}>
          <Tile tint style={{ flex: 1, padding: 16, justifyContent: 'flex-end' }}>
            <Text style={s.kicker}>YOUR PREP IS SET UP</Text>
          </Tile>
          <Float style={[s.miga, { height: heroH, width: W, top: -48 }]}>
            <Image source={require('@/assets/onboarding/v5/miga-final.png')} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
          </Float>
        </Assemble>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {STEPS.map(({ icon: Icon, label }, i) => (
            <Assemble key={label} order={1 + i} tilt={i % 2 ? 3 : -3} style={{ flex: 1 }}>
              <Tile style={s.step}>
                <View style={s.stepIcon}><Icon size={17} color={NX.primaryDeep} strokeWidth={2.4} /></View>
                <Text style={s.stepText}>{label}</Text>
              </Tile>
            </Assemble>
          ))}
        </View>
      </View>

      <View style={s.copy}>
        <Assemble order={4}><Text style={[s.title, compact && { fontSize: 28, lineHeight: 34 }]}>Your rank starts{'\n'}<Text style={{ color: NX.primaryDeep }}>with today.</Text></Text></Assemble>
        <Assemble order={5}><Text style={s.sub}>Sign in to save your streak, PYQ progress and study plan across devices.</Text></Assemble>
      </View>

      <Assemble order={6} style={[s.bottom, { paddingBottom: insets.bottom + 10 }]}>
        <PrimaryButton label="Sign in to start" onPress={onGetStarted} icon={<ArrowRight size={19} color="#FFFFFF" strokeWidth={2.6} />} />
        <SecondaryButton label="Continue with Google" onPress={onGoogle} loading={googleLoading} icon={<GoogleMark />} />
        <Pressable onPress={onLogin} hitSlop={10} accessibilityRole="button" accessibilityLabel="Log in" style={s.login}>
          <Text style={s.loginText}>Already have an account? <Text style={s.loginStrong}>Log in</Text></Text>
        </Pressable>
      </Assemble>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: { zIndex: 30, backgroundColor: NX.bg },
  top: { paddingHorizontal: 20, alignItems: 'flex-end' },
  skip: { fontFamily: FONT.bodySemi, fontSize: 14, color: NX.muted, paddingVertical: 8 },
  kicker: { fontFamily: FONT.bodySemi, fontSize: 11, letterSpacing: 1.5, color: NX.primaryInk },
  miga: { position: 'absolute', left: 0 },
  step: { height: 74, alignItems: 'center', justifyContent: 'center', gap: 6 },
  stepIcon: { width: 32, height: 32, borderRadius: R.sm, backgroundColor: NX.tint, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: FONT.bodySemi, fontSize: 12.5, color: NX.text },
  copy: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 8 },
  title: { fontFamily: FONT.display, fontSize: 32, lineHeight: 38, letterSpacing: -1, color: NX.text },
  sub: { fontFamily: FONT.body, fontSize: 14.5, lineHeight: 21, color: NX.muted, maxWidth: 330 },
  bottom: { paddingHorizontal: 20, gap: 10 },
  login: { alignItems: 'center', paddingVertical: 8 },
  loginText: { fontFamily: FONT.bodyMed, fontSize: 13.5, color: NX.muted },
  loginStrong: { fontFamily: FONT.bodySemi, color: NX.primaryInk },
});
