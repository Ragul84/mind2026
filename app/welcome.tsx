// Welcome · MindGains
// 100% Accurate Master Illustration Layout + Duolingo/Home Tab 3D Micro-Cards:
// - Hero Section: User's Master Hero Artwork (Miga Mascot + Cyan Ring + Soft Clouds + 3D Decor Icons) - Scaled Up & Pushed Down
// - Header: MindGains wordmark
// - Copy: "Make learning a daily habit" with electric blue highlight & cyan underline dash
// - Buttons: Rocket "GET STARTED ->" & Profile "I ALREADY HAVE AN ACCOUNT"
// - Feature Badges: 3 Modern 3D Tactile Micro-Cards (Textbook AI / 120k+ Quizzes / Compete)

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Dimensions, StatusBar, Image, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import LottieView from 'lottie-react-native';
import { Rocket, User } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, Easing } from '@/utils/reanimated';
import MascotRig from '@/components/MascotRig';
import { hap } from '@/components/onboarding/duo';
import { useEntrance } from '@/components/onboarding/kit';

const { width, height } = Dimensions.get('window');
const HERO_CONTAINER_WIDTH = width * 0.86;
const HERO_ASPECT = 644 / 487; // trimmed artwork ratio (hugs the mascot, no gap)
const HERO_LOTTIE = Math.min(width * 0.74, 290);
const FREEZE_FRAME = 120; // stop after Miga lands, before the end drop (op=169).

const INK = '#0F172A';
const MUTED = '#64748B';
const TEAL = '#00D4C7';
const TEAL_DARK = '#0D9488';
const BLUE_ACCENT = '#3B82F6';

export default function Welcome() {
  const enter = useEntrance(100);
  const lottieRef = useRef<LottieView>(null);
  // Teal circle grows out of the button and floods the screen, then onboarding fades in.
  const wipe = useSharedValue(0);
  const [leaving, setLeaving] = useState(false);
  const wipeD = Math.hypot(width, height) * 2;
  const wipeStyle = useAnimatedStyle(() => ({ opacity: wipe.value > 0 ? 1 : 0, transform: [{ scale: wipe.value }] }));
  const start = () => {
    if (leaving) return;
    setLeaving(true); hap.med();
    wipe.value = withTiming(1, { duration: 420, easing: Easing.inOut(Easing.cubic) });
    setTimeout(() => router.push('/onboarding'), 430);
    setTimeout(() => { wipe.value = 0; setLeaving(false); }, 1200);
  };
  useEffect(() => {
    const t = setTimeout(() => lottieRef.current?.play(0, FREEZE_FRAME), 60);
    return () => clearTimeout(t);
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {/* Top Header Section */}
        <Animated.View style={[styles.topHeader, enter]}>
          <Text style={styles.brandWordmark}>
            Mind<Text style={styles.brandTeal}>Gains</Text>
          </Text>
        </Animated.View>

        <View style={{ flex: 1.6 }} />

        {/* Hero Section: mascot Lottie (emblem -> Miga, plays once) */}
        <Animated.View style={[styles.heroContainer, enter]}>
          <LottieView
            ref={lottieRef}
            source={require('@/assets/lotties/welcomescreen.json')}
            autoPlay={false}
            loop={false}
            resizeMode="contain"
            style={{ width: HERO_LOTTIE, height: HERO_LOTTIE }}
          />
        </Animated.View>

        {/* Headline Section */}
        <Animated.View style={[styles.copyContainer, enter]}>
          <Text style={styles.headline}>
            Make learning a{'\n'}
            <Text style={styles.headlineBlue}>daily habit</Text>
          </Text>

          {/* Curved underline accent under "daily habit" */}
          <View style={styles.curveContainer}>
            <Svg width={90} height={10} viewBox="0 0 90 10" fill="none">
              <Path d="M 4 7 C 30 1.5, 60 1.5, 86 7" stroke={TEAL} strokeWidth="3.5" strokeLinecap="round" />
            </Svg>
          </View>

        </Animated.View>

        <View style={{ flex: 0.7 }} />

        {/* Action Buttons Section */}
        <Animated.View style={[styles.actionsContainer, enter]}>
          {/* Primary Rocket Button */}
          <Pressable
            onPress={start}
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && { transform: [{ translateY: 2 }] },
            ]}
          >
            <View style={styles.primaryBtnRow}>
              <Rocket size={17} color="#043D38" fill="#043D38" />
              <Text style={styles.primaryBtnText}>GET STARTED</Text>
            </View>
          </Pressable>

          {/* Secondary Account Button */}
          <Pressable
            onPress={() => {
              hap.light();
              router.replace('/auth');
            }}
            style={({ pressed }) => [
              styles.secondaryBtn,
              pressed && { backgroundColor: '#F0FDFA' },
            ]}
          >
            <View style={styles.secondaryBtnRow}>
              <User size={18} color={TEAL_DARK} />
              <Text style={styles.secondaryBtnText}>I ALREADY HAVE AN ACCOUNT</Text>
            </View>
          </Pressable>

          <Text style={styles.subtitle} numberOfLines={1} adjustsFontSizeToFit>
            Supercharge your prep with textbook-aware AI
          </Text>
        </Animated.View>
      </SafeAreaView>

      {/* Warm up the Live2D Miga (CDN scripts + model) so onboarding shows her instantly. */}
      <View pointerEvents="none" style={styles.rigWarm}><MascotRig size={60} /></View>

      <Animated.View pointerEvents="none" style={[styles.wipe, { width: wipeD, height: wipeD, borderRadius: wipeD / 2, left: width / 2 - wipeD / 2, top: height - 150 - wipeD / 2 }, wipeStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  rigWarm: { position: 'absolute', width: 60, height: 60, left: -200, top: 0, opacity: 0 },
  wipe: { position: 'absolute', backgroundColor: TEAL },
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  safe: {
    flex: 1,
    paddingHorizontal: 22,
  },

  // Top Header
  topHeader: {
    alignItems: 'center',
    marginTop: 16,
  },
  brandWordmark: {
    fontFamily: 'Poppins-Bold',
    fontSize: 28,
    color: INK,
    letterSpacing: -0.6,
  },
  brandTeal: {
    color: TEAL,
  },

  // Centered middle group
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Hero Section
  heroContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: -22,
  },

  // Copy Container
  copyContainer: {
    alignItems: 'center',
    marginTop: 6,
  },
  headline: {
    fontFamily: 'Poppins-Bold',
    fontSize: 27,
    lineHeight: 34,
    color: INK,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  headlineBlue: {
    color: TEAL,
  },
  curveContainer: {
    marginTop: 1,
    marginBottom: 4,
    marginLeft: 82,
    alignSelf: 'center',
  },
  subtitle: {
    fontFamily: 'Poppins-SemiBold',
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },
  wMind: {
    fontFamily: 'Poppins-Bold',
    color: INK,
  },
  wGains: {
    fontFamily: 'Poppins-Bold',
    color: TEAL,
  },

  // Action Buttons & Footer
  actionsContainer: {
    width: '100%',
    paddingBottom: 24,
    gap: 14,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: TEAL,
    borderRadius: 20,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 4,
    borderBottomColor: '#00B4A2',
  },
  primaryBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryBtnText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 15,
    color: '#043D38',
    letterSpacing: 0.6,
  },

  secondaryBtn: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  secondaryBtnText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 13.5,
    color: TEAL_DARK,
    letterSpacing: 0.5,
  },

  // Subtitle Row
  subtitleRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },

  // Pagination
  paginationRail: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
