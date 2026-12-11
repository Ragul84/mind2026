// Shared building blocks for the v4 first-run flow (V2026 system).
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from '@/utils/reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { FONT, NX, R, SHADOW, SHADOW_PRIMARY } from './theme';

// ---------- Surfaces ----------
export function Tile({ children, style, tint = false }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; tint?: boolean }) {
  if (tint) {
    return (
      <View style={[s.tile, style]}>
        <LinearGradient colors={[NX.tint, NX.tint2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: R.lg }]} />
        {children}
      </View>
    );
  }
  return <View style={[s.tile, s.tileWhite, style]}>{children}</View>;
}

// ---------- Press feedback ----------
export function Pressy({ children, onPress, style, disabled, label, scaleTo = 0.96, selected }: {
  children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; disabled?: boolean; label?: string; scaleTo?: number; selected?: boolean;
}) {
  const p = useSharedValue(0);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(p.value, [0, 1], [1, scaleTo]) }] }));
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => { p.value = withTiming(1, { duration: 70 }); }}
      onPressOut={() => { p.value = withSpring(0, { damping: 10, stiffness: 260 }); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected }}
    >
      <Animated.View style={[style, st]}>{children}</Animated.View>
    </Pressable>
  );
}

// ---------- Primary CTA (teal → sky gradient, white label) ----------
export function PrimaryButton({ label, onPress, disabled, loading, icon, style }: {
  label: string; onPress: () => void; disabled?: boolean; loading?: boolean; icon?: React.ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || loading;
  return (
    <Pressy onPress={off ? undefined : onPress} disabled={off} label={label} style={[s.cta, !disabled && SHADOW_PRIMARY, style]}>
      {disabled && !loading
        ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#CBD5E1', borderRadius: R.full }]} />
        : <LinearGradient colors={[NX.primary, NX.ctaTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: R.full }]} />}
      {loading ? <ActivityIndicator color="#FFFFFF" /> : <><Text style={s.ctaText}>{label}</Text>{icon}</>}
    </Pressy>
  );
}

export function SecondaryButton({ label, onPress, loading, icon, style }: {
  label: string; onPress: () => void; loading?: boolean; icon?: React.ReactNode; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressy onPress={loading ? undefined : onPress} disabled={loading} label={label} style={[s.second, SHADOW, style]}>
      {loading ? <ActivityIndicator color={NX.text} /> : <>{icon}<Text style={s.secondText}>{label}</Text></>}
    </Pressy>
  );
}

export function GoogleMark() {
  return (
    <View style={s.gWrap}>
      <Text style={[s.g, { color: '#4285F4' }]}>G</Text>
    </View>
  );
}

// ---------- Assemble-in: spring from below with slight scale + tilt ----------
export function Assemble({ order = 0, children, style, active = true, tilt = 0 }: {
  order?: number; children: React.ReactNode; style?: StyleProp<ViewStyle>; active?: boolean; tilt?: number;
}) {
  const reduced = useReducedMotion();
  const t = useSharedValue(reduced ? 1 : 0);
  const played = React.useRef(false);
  useEffect(() => {
    if (active && !played.current) {
      played.current = true;
      t.value = reduced ? 1 : withDelay(80 + order * 90, withSpring(1, { damping: 15, stiffness: 130, mass: 0.9 }));
    }
  }, [active, reduced]);
  const st = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.5, 1], [0, 1, 1]),
    transform: [
      { translateY: interpolate(t.value, [0, 1], [36, 0]) },
      { scale: interpolate(t.value, [0, 1], [0.88, 1]) },
      { rotate: `${interpolate(t.value, [0, 1], [tilt, 0])}deg` },
    ],
  }));
  return <Animated.View style={[style, st]}>{children}</Animated.View>;
}

// ---------- Gentle float for mascots ----------
export function Float({ children, amp = 6, duration = 2800, style }: { children: React.ReactNode; amp?: number; duration?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduced) t.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduced]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: -t.value * amp }] }));
  return <Animated.View style={[style, st]}>{children}</Animated.View>;
}

// ---------- Marquee: an endless slow row (pauses under reduced motion) ----------
export function Marquee({ children, speed = 28 }: { children: React.ReactNode; speed?: number }) {
  const reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const x = useSharedValue(0);
  useEffect(() => {
    if (!w || reduced) return;
    x.value = 0;
    x.value = withRepeat(withTiming(-w, { duration: (w / speed) * 1000, easing: Easing.linear }), -1, false);
  }, [w, reduced]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={{ overflow: 'hidden' }}>
      <Animated.View style={[{ flexDirection: 'row' }, st]}>
        <View style={s.marqueeRow} onLayout={(e) => setW(e.nativeEvent.layout.width)}>{children}</View>
        <View style={s.marqueeRow}>{children}</View>
      </Animated.View>
    </View>
  );
}

export function Pill({ label, icon, active, style }: { label: string; icon?: React.ReactNode; active?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.pill, active && s.pillActive, style]}>
      {icon}
      <Text style={[s.pillText, active && { color: NX.primaryInk }]}>{label}</Text>
    </View>
  );
}

export function shake(v: SharedValue<number>) {
  v.value = withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 50 }), withTiming(-6, { duration: 50 }), withTiming(6, { duration: 50 }), withTiming(0, { duration: 50 }));
}

const s = StyleSheet.create({
  tile: { borderRadius: R.lg, overflow: 'hidden' },
  tileWhite: { backgroundColor: NX.surface, overflow: 'visible', ...SHADOW },
  cta: { height: 58, borderRadius: R.full, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  ctaText: { fontFamily: FONT.semi, fontSize: 16, color: '#FFFFFF', letterSpacing: 0.2 },
  second: { height: 54, borderRadius: R.full, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: NX.surface },
  secondText: { fontFamily: FONT.semi, fontSize: 15, color: NX.text },
  gWrap: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  g: { fontFamily: FONT.display, fontSize: 14, lineHeight: 18 },
  marqueeRow: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 13, borderRadius: R.full, backgroundColor: NX.bg },
  pillActive: { backgroundColor: NX.tint },
  pillText: { fontFamily: FONT.bodySemi, fontSize: 12.5, color: NX.text },
});
