// 🔐 Auth — MindGains (v4 bento, V2026 tokens)
// A mini bento of Miga + two live tiles sits above a white sheet that holds
// the form. Auth logic (Supabase phone OTP / Google, route resolution,
// redirects) is unchanged — presentation only.

import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, Pressable, StyleSheet, StatusBar, Platform,
  ActivityIndicator, Image, KeyboardAvoidingView, ScrollView, Keyboard, useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, BookOpen, Check, FileText, MessageSquareText, Pencil, ShieldCheck } from 'lucide-react-native';
import LottieView from 'lottie-react-native';
import { SupabaseService, supabase } from '@/utils/supabaseService';
import { getUserProtocol } from '@/utils/protocolService';
import { useAuthContext } from '@/components/AuthProvider';
import { signInWithGoogle } from '@/utils/googleAuth';
import { router } from 'expo-router';
import HapticService from '@/utils/hapticService';
import Animated, {
  useAnimatedStyle, useSharedValue, withTiming, withSpring, withSequence,
  interpolate, Easing, FadeIn, ZoomIn,
} from '@/utils/reanimated';
import { Assemble, Float, GoogleMark, PrimaryButton, SecondaryButton, Tile } from '@/components/onboarding/v4/ui';
import { FONT, NX, R, SHADOW } from '@/components/onboarding/v4/theme';

type AuthStep = 'entry' | 'otp';

// One OTP digit: pops on fill, teal ring while focused.
function OtpBox({ digit, inputRef, onChangeText, onKeyPress, boxW }: {
  digit: string; inputRef: (r: TextInput | null) => void; boxW: number;
  onChangeText: (v: string) => void; onKeyPress: (e: any) => void;
}) {
  const pop = useSharedValue(1);
  const [focused, setFocused] = useState(false);
  const prevFilled = useRef(false);
  useEffect(() => {
    const filled = digit !== '';
    if (filled && !prevFilled.current) {
      pop.value = withSequence(withTiming(1.14, { duration: 90 }), withSpring(1, { damping: 9, stiffness: 260 }));
      void HapticService.light();
    }
    prevFilled.current = filled;
  }, [digit]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <Animated.View style={st}>
      <TextInput
        ref={inputRef}
        style={[styles.otpBox, { width: boxW }, digit !== '' && styles.otpBoxFilled, focused && styles.otpBoxFocused]}
        keyboardType="number-pad" maxLength={6} value={digit}
        onChangeText={onChangeText} onKeyPress={onKeyPress}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        textContentType="oneTimeCode" autoComplete="sms-otp" selectTextOnFocus
        selectionColor={NX.primaryDeep}
        accessibilityLabel="One-time code digit"
      />
    </Animated.View>
  );
}

export default function Auth() {
  const { width, height } = useWindowDimensions();
  const isMounted = useRef(true);
  const [step, setStep] = useState<AuthStep>('entry');
  const [phone, setPhone] = useState('');
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const { isAuthenticated, loading: authLoading, initialized } = useAuthContext();
  const otpRefs = useRef<(TextInput | null)[]>([]);
  const redirectHandled = useRef(false);
  const pendingRouteRef = useRef<{ needsOnboarding: boolean } | null>(null);
  const otpShake = useSharedValue(0);
  const insets = useSafeAreaInsets();
  const topBarHeight = insets.top + 56;
  const entryScrollRef = useRef<ScrollView>(null);
  const otpScrollRef = useRef<ScrollView>(null);
  const stepRef = useRef<AuthStep>('entry');
  useEffect(() => { stepRef.current = step; }, [step]);

  // One-shot scroll on keyboard-show lifts the active form above the keyboard.
  useEffect(() => {
    const sub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      const ref = stepRef.current === 'otp' ? otpScrollRef : entryScrollRef;
      ref.current?.scrollToEnd({ animated: true });
    });
    return () => sub.remove();
  }, []);

  const compact = height < 720;
  const W = width - 40;
  const bigW = Math.round(W * 0.56);
  const sideW = W - bigW - 12;
  const rowH = compact ? 170 : 200;
  const otpBoxW = Math.min(52, (width - 40 - 40 - 40) / 6);

  // Entry ⇄ OTP: horizontal slide matching the stack push/pop feel.
  const stepProgress = useSharedValue(0);
  useEffect(() => {
    stepProgress.value = withTiming(step === 'otp' ? 1 : 0, { duration: 340, easing: Easing.out(Easing.cubic) });
  }, [step]);
  const entryStyle = useAnimatedStyle(() => ({
    opacity: interpolate(stepProgress.value, [0, 1], [1, 0]),
    transform: [{ translateX: interpolate(stepProgress.value, [0, 1], [0, -width * 0.18]) }],
    display: stepProgress.value > 0.98 ? 'none' : 'flex',
  }));
  const otpStyle = useAnimatedStyle(() => ({
    opacity: interpolate(stepProgress.value, [0, 1], [0, 1]),
    transform: [{ translateX: interpolate(stepProgress.value, [0, 1], [width * 0.35, 0]) }],
    display: stepProgress.value < 0.02 ? 'none' : 'flex',
  }));
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: otpShake.value }] }));

  useEffect(() => { isMounted.current = true; return () => { isMounted.current = false; }; }, []);

  const resolveRoute = async (userId?: string) => {
    const id = userId || (await supabase.auth.getUser()).data.user?.id;
    if (!id) return;
    const [profile, protocol] = await Promise.all([SupabaseService.getUserProfile(id), getUserProtocol(id)]);
    const needsOnboarding = !profile?.full_name || !protocol?.track_id;
    pendingRouteRef.current = { needsOnboarding };
  };

  const goToResolvedRoute = () => {
    const target = pendingRouteRef.current;
    if (!target) return;
    router.replace(target.needsOnboarding ? '/profile-setup' : '/home');
  };

  useEffect(() => {
    if (!initialized || authLoading || !isAuthenticated || redirectHandled.current) return;
    redirectHandled.current = true;
    resolveRoute().then(goToResolvedRoute).catch(() => router.replace('/home'));
  }, [initialized, authLoading, isAuthenticated]);

  useEffect(() => {
    if (countdown > 0) { const t = setTimeout(() => setCountdown(countdown - 1), 1000); return () => clearTimeout(t); }
  }, [countdown]);

  const handleGoogle = async () => {
    void HapticService.light();
    setGoogleLoading(true); setError('');
    const res = await signInWithGoogle();
    if (!res.ok) {
      if (!res.cancelled) { setError(res.error || 'Google sign-in failed.'); void HapticService.error(); }
      if (isMounted.current) setGoogleLoading(false);
      return;
    }
    try {
      await resolveRoute();
      if (isMounted.current) { setGoogleLoading(false); goToResolvedRoute(); }
    } catch {
      router.replace('/home');
    }
  };

  const handlePhoneSubmit = async () => {
    if (phone.length < 10) { setError('Please enter a valid 10-digit number.'); void HapticService.error(); return; }
    Keyboard.dismiss();
    setLoading(true); setError('');
    try {
      const { error } = await supabase.auth.signInWithOtp({ phone: `+91${phone}` });
      if (error) throw error;
      setStep('otp'); setCountdown(60); setOtp(['', '', '', '', '', '']);
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP. Please try again.');
      void HapticService.error();
    } finally { if (isMounted.current) setLoading(false); }
  };

  const handleOtpChange = (value: string, index: number) => {
    const clean = value.replace(/[^0-9]/g, '');
    if (clean.length === 6) { setOtp(clean.split('')); otpRefs.current[5]?.focus(); verifyOtp(clean); return; }
    const next = [...otp]; next[index] = clean.slice(-1); setOtp(next);
    if (clean && index < 5) otpRefs.current[index + 1]?.focus();
    if (next.join('').length === 6) verifyOtp(next.join(''));
  };
  const handleOtpKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) otpRefs.current[index - 1]?.focus();
  };

  const verifyOtp = async (code: string) => {
    setLoading(true); setError('');
    try {
      const { data, error } = await supabase.auth.verifyOtp({ phone: `+91${phone}`, token: code, type: 'sms' });
      if (error) throw error;
      if (data.user) {
        await supabase.from('user_profiles').upsert(
          { id: data.user.id, phone_number: `+91${phone}`, updated_at: new Date().toISOString() }, { onConflict: 'id' });
      }
      await resolveRoute(data.user?.id);
      if (!isMounted.current) return;
      setLoading(false);
      void HapticService.success();
      setCelebrating(true);
      setTimeout(() => { if (isMounted.current) goToResolvedRoute(); }, 1050);
    } catch (err: any) {
      setError(err.message || 'Invalid OTP. Please try again.');
      setOtp(['', '', '', '', '', '']); otpRefs.current[0]?.focus();
      void HapticService.error();
      otpShake.value = withSequence(
        withTiming(-10, { duration: 55 }), withTiming(10, { duration: 55 }),
        withTiming(-8, { duration: 55 }), withTiming(8, { duration: 55 }),
        withTiming(0, { duration: 55 }),
      );
      if (isMounted.current) setLoading(false);
    }
  };


  const resendOtp = async () => { if (countdown === 0) await handlePhoneSubmit(); };
  const canSubmit = phone.length === 10 && !loading;
  const goBack = () => { void HapticService.light(); if (step === 'otp') { setStep('entry'); } else { router.replace('/onboarding'); } };

  if (celebrating) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="dark-content" translucent backgroundColor="transparent" />
        <Animated.View entering={ZoomIn.springify().damping(12)} style={styles.celebrateWrap}>
          <LottieView source={require('@/assets/lotties/success-check.json')} autoPlay loop={false} style={styles.celebrateCheck} />
          <Text style={styles.celebrateTitle}>You're in!</Text>
          <Text style={styles.sub}>Setting up your space…</Text>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" translucent backgroundColor="transparent" />
      <SafeAreaView style={{ flex: 1 }} edges={['bottom']}>
        <View style={[styles.topRow, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <Pressable onPress={goBack} hitSlop={12} style={[styles.backBtn, SHADOW]} accessibilityRole="button" accessibilityLabel={step === 'otp' ? 'Change number' : 'Back'}>
            <ArrowLeft size={18} color={NX.text} strokeWidth={2.4} />
          </Pressable>
          <Text style={styles.brand}>Mind<Text style={{ color: NX.primaryDeep }}>Gains</Text></Text>
          <View style={{ width: 40 }} />
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={-40}>
          {/* ── Entry ─────────────────────────────────────────────── */}
          <Animated.View style={[{ flex: 1 }, entryStyle]} pointerEvents={step === 'entry' ? 'auto' : 'none'}>
            <ScrollView ref={entryScrollRef} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingTop: topBarHeight + 18 }}
              keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
              <Assemble order={0} style={[styles.sheet, { marginTop: 24 }]}>
                <Text style={styles.title}>Save your progress</Text>
                <Text style={[styles.sub, { marginBottom: 24 }]}>Enter your mobile number to sign in or create an account.</Text>

                <View style={[styles.phoneRow, phoneFocused && styles.fieldFocused, !!error && styles.fieldError]}>
                  <View style={styles.codeBox}><Text style={styles.codeText}>🇮🇳  +91</Text></View>
                  <View style={styles.codeDivider} />
                  <TextInput
                    style={styles.phoneInput} placeholder="Mobile number" placeholderTextColor={NX.faint}
                    keyboardType="phone-pad" maxLength={10} value={phone} selectionColor={NX.primaryDeep}
                    onFocus={() => setPhoneFocused(true)} onBlur={() => setPhoneFocused(false)}
                    onChangeText={(t) => { setPhone(t.replace(/[^0-9]/g, '')); setError(''); }}
                    accessibilityLabel="Mobile number"
                  />
                  {phone.length === 10 && <Animated.View entering={ZoomIn.duration(200)} style={styles.okDot}><Check size={13} color="#FFFFFF" strokeWidth={3} /></Animated.View>}
                </View>
                {error ? <Animated.Text entering={FadeIn} accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Animated.Text> : null}

                <PrimaryButton label="Send OTP" onPress={handlePhoneSubmit} disabled={!canSubmit} loading={loading}
                  icon={<ArrowRight size={18} color="#FFFFFF" strokeWidth={2.6} />} style={{ marginTop: 14 }} />

                <View style={styles.orRow}><View style={styles.orLine} /><Text style={styles.orText}>or</Text><View style={styles.orLine} /></View>
                <SecondaryButton label="Continue with Google" onPress={handleGoogle} loading={googleLoading} icon={<GoogleMark />} style={styles.googleBtn} />

                <Text style={[styles.footer, { marginTop: 'auto' }]}>
                  By continuing, you agree to MindGains'{' '}
                  <Text style={styles.footerLink}>Terms of Service</Text> and <Text style={styles.footerLink}>Privacy Policy</Text>.
                </Text>
              </Assemble>
            </ScrollView>
          </Animated.View>

          {/* ── OTP ───────────────────────────────────────────────── */}
          <Animated.View style={[{ flex: 1 }, otpStyle]} pointerEvents={step === 'otp' ? 'auto' : 'none'}>
            <ScrollView ref={otpScrollRef} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingTop: topBarHeight + 18 }}
              keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
              <View style={styles.otpHero}>
                <Tile tint style={styles.otpIcon}><MessageSquareText size={30} color={NX.primaryDeep} strokeWidth={2} /></Tile>
              </View>

              <View style={[styles.sheet, SHADOW]}>
                <Text style={styles.title}>Enter the code</Text>
                <View style={styles.editPhoneRow}>
                  <Text style={styles.sub}>Sent to </Text>
                  <Text style={styles.phoneHi}>+91 {phone}</Text>
                  <Pressable onPress={() => setStep('entry')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit number" style={styles.editBtn}>
                    <Pencil size={12} color={NX.primaryDeep} strokeWidth={2.6} />
                  </Pressable>
                </View>

                <Animated.View style={[styles.otpRow, shakeStyle]}>
                  {otp.map((digit, i) => (
                    <OtpBox key={i} digit={digit} boxW={otpBoxW}
                      inputRef={(r) => { otpRefs.current[i] = r; }}
                      onChangeText={(v) => handleOtpChange(v, i)}
                      onKeyPress={(e) => handleOtpKeyPress(e, i)} />
                  ))}
                </Animated.View>
                {error ? <Animated.Text entering={FadeIn} accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Animated.Text> : null}

                {loading
                  ? <View style={styles.verifyRow}><ActivityIndicator color={NX.primaryDeep} /><Text style={styles.verifyText}>Verifying…</Text></View>
                  : <View style={styles.resendRow}>
                      {countdown > 0
                        ? <Text style={styles.resendText}>Resend code in <Text style={styles.resendCount}>0:{String(countdown).padStart(2, '0')}</Text></Text>
                        : <Pressable onPress={resendOtp} hitSlop={10} accessibilityRole="button"><Text style={styles.resendLink}>Resend OTP</Text></Pressable>}
                    </View>}

                <View style={styles.helpCard}>
                  <Text style={styles.helpTitle}>Didn't get the code?</Text>
                  <Text style={styles.helpSub}>Check your SMS inbox, confirm the number above, or resend once the timer ends.</Text>
                </View>

                <View style={[styles.safeRow, { marginTop: 'auto' }]}>
                  <ShieldCheck size={13} color={NX.muted} />
                  <Text style={styles.safeText}>Your number is only used to sign you in.</Text>
                </View>
              </View>
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NX.bg },
  topRow: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 20, zIndex: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: NX.surface },
  brand: { fontFamily: FONT.display, fontSize: 16, color: NX.text, letterSpacing: -0.3 },

  bento: { flexDirection: 'row', gap: 12, paddingHorizontal: 20 },
  migaOut: { position: 'absolute', top: -36 },
  tileKicker: { fontFamily: FONT.bodySemi, fontSize: 10.5, letterSpacing: 1.4, color: NX.primaryInk },
  tileTitle: { fontFamily: FONT.display, fontSize: 17, lineHeight: 21, color: NX.text, marginTop: 2 },
  small: { flex: 1, padding: 12, justifyContent: 'space-between' },
  iconBadge: { width: 28, height: 28, borderRadius: R.sm, backgroundColor: NX.tint, alignItems: 'center', justifyContent: 'center' },
  smallTitle: { fontFamily: FONT.semi, fontSize: 12.5, lineHeight: 16, color: NX.text },

  sheet: {
    flex: 1, marginTop: 20, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 14,
    backgroundColor: NX.surface, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl,
  },
  title: { fontFamily: FONT.display, fontSize: 24, lineHeight: 30, letterSpacing: -0.5, color: NX.text },
  sub: { fontFamily: FONT.body, fontSize: 14, lineHeight: 20, color: NX.muted, marginTop: 2 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', height: 58, borderRadius: R.md, backgroundColor: NX.bg, borderWidth: 1.5, borderColor: 'transparent' },
  fieldFocused: { borderColor: NX.primary, backgroundColor: NX.surface },
  fieldError: { borderColor: NX.error },
  codeBox: { paddingHorizontal: 14, height: '100%', justifyContent: 'center' },
  codeText: { fontFamily: FONT.bodySemi, fontSize: 15, color: NX.text },
  codeDivider: { width: 1, height: 26, backgroundColor: '#E2E8F0' },
  phoneInput: { flex: 1, minWidth: 0, height: '100%', paddingHorizontal: 14, fontFamily: FONT.bodySemi, fontSize: 17, color: NX.text, letterSpacing: 1 },
  okDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: NX.primary, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  errorText: { color: NX.error, fontFamily: FONT.bodySemi, fontSize: 13, marginTop: 10 },

  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 14 },
  orLine: { flex: 1, height: 1, backgroundColor: NX.line },
  orText: { fontFamily: FONT.bodyMed, fontSize: 12, color: NX.faint },
  googleBtn: { backgroundColor: NX.bg, shadowOpacity: 0, elevation: 0 },

  footer: { fontFamily: FONT.body, fontSize: 11.5, lineHeight: 16, color: NX.faint, textAlign: 'center', paddingTop: 18 },
  footerLink: { color: NX.muted, fontFamily: FONT.bodySemi },

  otpHero: { alignItems: 'center', paddingTop: 8 },
  otpIcon: { width: 84, height: 84, alignItems: 'center', justifyContent: 'center' },
  editPhoneRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginBottom: 18 },
  phoneHi: { fontFamily: FONT.semi, fontSize: 14, color: NX.text, marginTop: 2 },
  editBtn: { marginLeft: 8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: NX.tint },
  otpRow: { flexDirection: 'row', justifyContent: 'space-between' },
  otpBox: {
    height: 60, borderRadius: R.sm + 2, backgroundColor: NX.bg, borderWidth: 1.5, borderColor: 'transparent',
    textAlign: 'center', fontFamily: FONT.display, fontSize: 22, color: NX.text,
  },
  otpBoxFilled: { backgroundColor: NX.tint },
  otpBoxFocused: { borderColor: NX.primary, backgroundColor: NX.surface },
  verifyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 20 },
  verifyText: { fontFamily: FONT.bodyMed, fontSize: 13, color: NX.muted },
  resendRow: { alignItems: 'center', marginTop: 20 },
  resendText: { fontFamily: FONT.body, fontSize: 13.5, color: NX.muted },
  resendCount: { fontFamily: FONT.bodySemi, color: NX.primaryInk },
  resendLink: { fontFamily: FONT.bodySemi, fontSize: 14, color: NX.primaryInk },
  helpCard: { backgroundColor: NX.bg, borderRadius: R.md, padding: 14, marginTop: 20, gap: 3 },
  helpTitle: { fontFamily: FONT.bodySemi, fontSize: 13.5, color: NX.text },
  helpSub: { fontFamily: FONT.body, fontSize: 12.5, lineHeight: 18, color: NX.muted },
  safeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 18 },
  safeText: { fontFamily: FONT.body, fontSize: 12, color: NX.muted },

  celebrateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  celebrateCheck: { width: 170, height: 170 },
  celebrateTitle: { fontFamily: FONT.display, fontSize: 30, color: NX.text, letterSpacing: -0.8 },
});
