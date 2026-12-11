import React, { useEffect, useMemo, useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import LottieView from 'lottie-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

import { V2026 } from '@/theme/v2026-tokens';
import { localDay } from '@/utils/streakService';

type DayStreakMode = 'prompt' | 'celebration';

interface DayStreakModalProps {
  visible: boolean;
  mode: DayStreakMode;
  currentStreak: number;
  needsDailyDose?: boolean;
  needsDailySnack?: boolean;
  /** Real active days (YYYY-MM-DD). null/undefined hides the week row rather than guessing. */
  activeDays?: Set<string> | null;
  onClose: () => void;
  onCtaPress?: () => void;
}

// Flame only: cut from the LottieFiles "interactive streak" asset, which also baked in fake data
// (a green "3", "day streak", day chips 6-7-8-9, a progress bar and a "Check in today!" button)
// that showed through behind the real number. Those layers were dropped and the frame cropped to
// the flame, so the only number on screen is the user's real streak, drawn below.
const streakAnimation = require('@/assets/mascot/streak-flame.json');
const IGNITE_SEGMENT: [number, number] = [105, 299]; // small spark grows into the full flame
const FLICKER_SEGMENT: [number, number] = [180, 299]; // full flame, seamless 60-frame flicker loop

const FLAME_ORANGE = '#F97316';
const FLAME_DEEP = '#EA580C';
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const FLAME_GLOW_START = '#FFF7ED';
const FLAME_GLOW_END = '#FFE4CC';

export function DayStreakModal({
  visible,
  mode,
  currentStreak,
  needsDailyDose = false,
  needsDailySnack = false,
  activeDays,
  onClose,
  onCtaPress,
}: DayStreakModalProps) {
  const animationRef = useRef<LottieView>(null);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: {
          flex: 1,
          backgroundColor: 'rgba(15, 23, 42, 0.55)',
          justifyContent: 'center',
          alignItems: 'center',
          paddingHorizontal: 24,
        },
        card: {
          width: '100%',
          maxWidth: 340,
          borderRadius: V2026.radius.lg,
          paddingBottom: 22,
          backgroundColor: V2026.colors.surface,
          alignItems: 'center',
          overflow: 'hidden',
          ...V2026.shadows.milky,
        },
        closeBtn: {
          position: 'absolute',
          top: 12,
          right: 12,
          zIndex: 2,
          width: 30,
          height: 30,
          borderRadius: 15,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.7)',
        },
        glowBand: {
          width: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 30,
          paddingBottom: 16,
        },
        flameStack: {
          alignItems: 'center',
          justifyContent: 'center',
        },
        animation: {
          width: 150,
          height: 150,
        },
        flameGlow: {
          position: 'absolute', top: 18, width: 150, height: 150, borderRadius: 75,
          backgroundColor: 'rgba(251, 146, 60, 0.22)',
        },
        numberRow: { alignItems: 'center', marginTop: -10 },
        numberText: {
          fontSize: 64, lineHeight: 70, fontFamily: 'Poppins-Bold', color: FLAME_DEEP, letterSpacing: -2,
          textShadowColor: 'rgba(249, 115, 22, 0.25)', textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 12,
        },
        dayLabel: { fontSize: 12, fontFamily: 'Poppins-SemiBold', color: FLAME_ORANGE, letterSpacing: 2.4, marginTop: -4 },
        week: {
          flexDirection: 'row', justifyContent: 'space-between', width: '100%',
          marginTop: 18, paddingHorizontal: 20, paddingVertical: 12,
          backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: V2026.radius.md, alignSelf: 'center',
        },
        dayCol: { alignItems: 'center', gap: 6 },
        dayLetter: { fontSize: 11, fontFamily: 'Inter-SemiBold', color: V2026.colors.textMuted },
        dayLetterToday: { color: FLAME_DEEP },
        dot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15, 23, 42, 0.06)' },
        dotDone: { backgroundColor: FLAME_ORANGE },
        dotToday: { backgroundColor: 'transparent', borderWidth: 2, borderColor: FLAME_ORANGE, borderStyle: 'dashed' },
        weekWrap: { width: '100%', paddingHorizontal: 18 },
        body: {
          width: '100%',
          paddingHorizontal: 24,
          alignItems: 'center',
          marginTop: 14,
        },
        headline: {
          fontSize: 18,
          fontFamily: 'Poppins-Bold',
          lineHeight: 25,
          color: V2026.colors.text,
          textAlign: 'center',
          marginBottom: 6,
        },
        subline: { fontSize: 13, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted, textAlign: 'center', marginBottom: 6 },
        primaryButton: {
          width: '100%',
          borderRadius: V2026.radius.md,
          marginTop: 12,
          paddingVertical: 15,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: V2026.colors.primary,
          ...V2026.shadows.primary,
        },
        primaryLabel: {
          fontFamily: 'Poppins-Bold',
          fontSize: 16,
          color: '#FFFFFF',
          letterSpacing: 0.2,
        },
      }),
    []
  );

  useEffect(() => {
    if (visible) animationRef.current?.play(IGNITE_SEGMENT[0], IGNITE_SEGMENT[1]);
  }, [visible]);

  const handleCtaPress = () => {
    onCtaPress?.();
    onClose();
  };

  const streakDay = Math.max(currentStreak || 0, 1);
  const secured = mode === 'celebration';

  // This week, Monday first, ticked only on days the learner actually opened the app.
  const week = useMemo(() => {
    if (!activeDays) return null;
    const now = new Date();
    const todayIdx = (now.getDay() + 6) % 7; // Monday = 0
    return DAY_LETTERS.map((letter, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - todayIdx + i);
      return { letter, today: i === todayIdx, done: i <= todayIdx && activeDays.has(localDay(d)) };
    });
  }, [activeDays]);

  // One line only, no separate chip + headline + paragraph repeating the same
  // information three ways.
  const headline = useMemo(() => {
    if (mode === 'celebration') return 'Streak secured!';
    const pending: string[] = [];
    if (needsDailyDose) pending.push('Daily Dose');
    if (needsDailySnack) pending.push('Daily Snack');
    if (!pending.length) return "Finish today to keep your streak alive.";
    return `Finish ${pending.join(' & ')} to keep your streak.`;
  }, [mode, needsDailyDose, needsDailySnack]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose} hitSlop={8}>
            <Ionicons name="close" size={16} color={V2026.colors.textMuted} />
          </TouchableOpacity>

          <LinearGradient colors={[FLAME_GLOW_START, FLAME_GLOW_END]} style={styles.glowBand}>
            <View style={styles.flameGlow} />
            <View style={styles.flameStack}>
              <LottieView
                ref={animationRef}
                source={streakAnimation}
                loop={false}
                onAnimationFinish={(cancelled) => { if (!cancelled && visible) animationRef.current?.play(FLICKER_SEGMENT[0], FLICKER_SEGMENT[1]); }}
                style={styles.animation}
              />
              <View style={styles.numberRow}>
                <Text style={styles.numberText}>{streakDay}</Text>
                <Text style={styles.dayLabel}>DAY STREAK</Text>
              </View>
            </View>
            {week && (
            <View style={styles.weekWrap}>
              <View style={styles.week}>
                {week.map((d, i) => (
                  <View key={i} style={styles.dayCol}>
                    <Text style={[styles.dayLetter, d.today && styles.dayLetterToday]}>{d.letter}</Text>
                    <View style={[styles.dot, d.done && styles.dotDone, d.today && !d.done && styles.dotToday]}>
                      {d.done && <Ionicons name="checkmark" size={15} color="#FFFFFF" />}
                    </View>
                  </View>
                ))}
              </View>
            </View>
            )}
          </LinearGradient>

          <View style={styles.body}>
            <Text style={styles.headline}>{headline}</Text>
            {secured && <Text style={styles.subline}>{'Come back tomorrow to make it ' + (streakDay + 1) + '.'}</Text>}

            <TouchableOpacity
              style={styles.primaryButton}
              activeOpacity={0.9}
              onPress={handleCtaPress}
            >
              <Text style={styles.primaryLabel}>
                {mode === 'celebration' ? 'Nice!' : "I'll finish now"}
              </Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export type { DayStreakMode, DayStreakModalProps };
