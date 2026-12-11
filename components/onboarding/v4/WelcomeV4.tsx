// Welcome — a bento of live app tiles that assembles in.
// Navigation unchanged: "Start" pushes /onboarding, "Log in" replaces to /auth.
import React, { useState } from 'react';
import { Image, Pressable, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowRight, BookOpen, Check, Flame, Landmark, School, Target, Compass, FileText } from 'lucide-react-native';
import Animated, { FadeIn, ZoomIn } from '@/utils/reanimated';
import { hap } from '@/components/onboarding/duo';
import { Assemble, Float, Marquee, Pill, PrimaryButton, Pressy, Tile } from './ui';
import { FONT, NX, R } from './theme';

const EXAMS = [
  { label: 'UPSC CSE', icon: Landmark }, { label: 'TNPSC Group 1', icon: Compass }, { label: 'Group 2', icon: Compass },
  { label: 'Group 4', icon: Compass }, { label: 'SSC CGL', icon: Target }, { label: 'Samacheer 6–12', icon: School },
  { label: 'PYQs by year', icon: FileText }, { label: 'NCERT', icon: BookOpen },
];
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function WelcomeV4() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = height < 720;
  const [answer, setAnswer] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);

  const W = width - 40;
  const gap = 12;
  const bigW = Math.round(W * 0.56);
  const sideW = W - bigW - gap;
  const rowH = Math.min(height * (compact ? 0.3 : 0.35), 300);
  const smallH = (rowH - gap) / 2;

  const start = () => {
    if (leaving) return;
    setLeaving(true);
    hap.med();
    router.push('/onboarding');
    setTimeout(() => setLeaving(false), 800);
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      <Assemble order={0} style={[s.header, { paddingTop: insets.top + 12 }]}>
        <View style={s.logo}><Text style={s.logoText}>M</Text></View>
        <Text style={s.brand}>Mind<Text style={{ color: NX.primaryDeep }}>Gains</Text></Text>
      </Assemble>

      <View style={s.bento}>
        <View style={{ flexDirection: 'row', gap }}>
          {/* Miga hero tile — the mascot breaks out of the top edge */}
          <Assemble order={1} tilt={-3} style={{ width: bigW, height: rowH }}>
            <Tile tint style={{ flex: 1, padding: 14, justifyContent: 'flex-end' }}>
              <Text style={s.tileKicker}>MEET MIGA</Text>
              <Text style={s.tileTitle}>Your AI exam{'\n'}mentor</Text>
            </Tile>
            <Float style={[s.migaOut, { width: bigW * 1.05, height: rowH * 0.74, left: bigW * 0.04, top: -rowH * 0.1 }]}>
              <Image source={require('@/assets/onboarding/v5/miga-welcome.png')} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
            </Float>
          </Assemble>

          <View style={{ width: sideW, gap }}>
            <Assemble order={2} tilt={4} style={{ height: smallH }}>
              <Tile style={s.small}>
                <View style={s.rowBetween}>
                  <View style={s.iconBadge}><Flame size={15} color={NX.primaryDeep} strokeWidth={2.4} /></View>
                  <Text style={s.smallMeta}>Day 1</Text>
                </View>
                <Text style={s.smallTitle}>Daily mission</Text>
                <View style={s.days}>
                  {DAYS.map((d, i) => (
                    <View key={i} style={[s.day, i === 0 && s.dayOn]}>
                      <Text style={[s.dayText, i === 0 && { color: '#FFFFFF' }]}>{d}</Text>
                    </View>
                  ))}
                </View>
              </Tile>
            </Assemble>

            <Assemble order={3} tilt={-4} style={{ height: smallH }}>
              <Tile style={s.small}>
                <Text style={s.smallMeta}>Polity · Prelims</Text>
                <Text style={s.smallQ}>Untouchability is abolished by Article…</Text>
                <View style={s.answers}>
                  {['14', '17'].map((v, i) => {
                    const on = answer === i;
                    const ok = i === 1;
                    return (
                      <Pressy key={v} label={`Answer ${v}`} onPress={() => { setAnswer(i); ok ? hap.ok() : hap.light(); }}
                        style={[s.ans, on && { backgroundColor: ok ? NX.tint : '#FDECEC' }]}>
                        <Text style={[s.ansText, on && { color: ok ? NX.primaryInk : NX.error }]}>{v}</Text>
                        {on && ok && <Animated.View entering={ZoomIn.duration(180)}><Check size={12} color={NX.primaryInk} strokeWidth={3} /></Animated.View>}
                      </Pressy>
                    );
                  })}
                </View>
              </Tile>
            </Assemble>
          </View>
        </View>

        <Assemble order={4} tilt={2}>
          <Tile style={s.wide}>
            <Marquee>
              {EXAMS.map(({ label, icon: Icon }) => <Pill key={label} label={label} icon={<Icon size={13} color={NX.primaryDeep} strokeWidth={2.4} />} />)}
            </Marquee>
          </Tile>
        </Assemble>
      </View>

      <View style={s.copy}>
        <Assemble order={5}>
          <Text style={[s.title, compact && s.titleCompact]}>Crack UPSC & TNPSC.{'\n'}<Text style={{ color: NX.primaryDeep }}>One day at a time.</Text></Text>
        </Assemble>
        <Assemble order={6}>
          <Text style={s.sub}>Textbook-grounded answers, past papers by year and a daily plan, with MIGA beside you.</Text>
        </Assemble>
      </View>

      <Assemble order={7} style={[s.bottom, { paddingBottom: insets.bottom + 12 }]}>
        <PrimaryButton label="Start preparing" onPress={start} icon={<ArrowRight size={19} color="#FFFFFF" strokeWidth={2.6} />} />
        <Pressable onPress={() => { hap.light(); router.replace('/auth'); }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Log in" style={s.login}>
          <Text style={s.loginText}>Already learning with us? <Text style={s.loginStrong}>Log in</Text></Text>
        </Pressable>
      </Assemble>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: NX.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20 },
  logo: { width: 32, height: 32, borderRadius: 10, backgroundColor: NX.primary, alignItems: 'center', justifyContent: 'center' },
  logoText: { fontFamily: FONT.display, fontSize: 16, lineHeight: 20, color: '#FFFFFF' },
  brand: { fontFamily: FONT.display, fontSize: 18, color: NX.text, letterSpacing: -0.4 },

  bento: { paddingHorizontal: 20, paddingTop: 40, gap: 12 },
  migaOut: { position: 'absolute' },
  tileKicker: { fontFamily: FONT.bodySemi, fontSize: 10.5, letterSpacing: 1.4, color: NX.primaryInk },
  tileTitle: { fontFamily: FONT.display, fontSize: 17, lineHeight: 21, color: NX.text, marginTop: 2 },
  small: { flex: 1, padding: 12, justifyContent: 'space-between' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBadge: { width: 28, height: 28, borderRadius: R.sm, backgroundColor: NX.tint, alignItems: 'center', justifyContent: 'center' },
  smallMeta: { fontFamily: FONT.bodySemi, fontSize: 11, color: NX.muted },
  smallQ: { fontFamily: FONT.semi, fontSize: 12.5, lineHeight: 16, color: NX.text },
  smallTitle: { fontFamily: FONT.semi, fontSize: 15, color: NX.text },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 15, height: 15, borderRadius: 8, backgroundColor: NX.bg, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: NX.primary },
  dayText: { fontFamily: FONT.bodySemi, fontSize: 8, color: NX.faint },
  answers: { flexDirection: 'row', gap: 6 },
  ans: { flexDirection: 'row', gap: 4, height: 30, paddingHorizontal: 12, borderRadius: R.sm, backgroundColor: NX.bg, alignItems: 'center', justifyContent: 'center' },
  ansText: { fontFamily: FONT.semi, fontSize: 13, color: NX.text },
  wide: { paddingVertical: 12, paddingLeft: 12 },

  copy: { paddingHorizontal: 24, paddingTop: 28, gap: 10 },
  title: { fontFamily: FONT.display, fontSize: 34, lineHeight: 40, letterSpacing: -1, color: NX.text },
  titleCompact: { fontSize: 29, lineHeight: 35 },
  sub: { fontFamily: FONT.body, fontSize: 14.5, lineHeight: 21, color: NX.muted, maxWidth: 340 },
  bottom: { paddingHorizontal: 20, gap: 4, marginTop: 'auto' },
  login: { alignItems: 'center', paddingVertical: 12 },
  loginText: { fontFamily: FONT.bodyMed, fontSize: 13.5, color: NX.muted },
  loginStrong: { fontFamily: FONT.bodySemi, color: NX.primaryInk },
});
