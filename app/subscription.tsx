// MindGains PRO subscription screen
// Rebuilt to actually follow DESIGN.md: one accent color (teal), milky-white
// surfaces, no decorative-only motion, one primary action. The previous
// version had invented its own palette per section (gold/orange for annual,
// purple/pink gradient meters, floating sparkles, a "holographic stage") —
// exactly the kind of per-screen reinvention DESIGN.md exists to prevent.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { AIUsageService, type AIFeatureUsage } from '@/services/aiUsageService';
import { IAP_PRODUCTS, IAPService, type PlanPricing } from '@/services/iapService';
import { RewardService, type SubscriptionTier } from '@/services/rewardService';
import HapticService from '@/utils/hapticService';
import { V2026 } from '@/theme/v2026-tokens';
import { showBrandAlert } from '@/components/ui/BrandAlert';
import { MotiView } from 'moti';

const subscriptionHeroImage = require('@/assets/images/subscription_hero.png');

// Real daily limits (same table the app enforces), so the benefits never go stale.
const LIM = AIUsageService.limits;
// Free vs PRO, side by side (the pattern modern paywalls such as Duolingo Super use): one row per
// tool, the free number greyed, the PRO number bold. 0 on free shows a lock instead of "0".
const COMPARE = [
  { icon: 'chatbubbles' as const, label: 'MIGA doubts a day', free: LIM.free.miga_message, pro: LIM.pro.miga_message },
  { icon: 'mic' as const, label: 'Voice replies', free: LIM.free.miga_call, pro: LIM.pro.miga_call },
  { icon: 'library' as const, label: 'Study Lab builds', free: LIM.free.study_lab_generation, pro: LIM.pro.study_lab_generation },
  { icon: 'headset' as const, label: 'Revision podcasts', free: LIM.free.study_lab_podcast, pro: LIM.pro.study_lab_podcast },
  { icon: 'flash' as const, label: 'Weak-area sprints', free: LIM.free.quiz_sprint_generate, pro: LIM.pro.quiz_sprint_generate },
  { icon: 'map' as const, label: 'Lesson blueprints', free: LIM.free.blueprint_generate, pro: LIM.pro.blueprint_generate },
  { icon: 'people' as const, label: 'AI quiz rooms', free: LIM.free.quiz_room_generate, pro: LIM.pro.quiz_room_generate },
];

const FAQ = [
  { q: 'Can I cancel anytime?', a: 'Yes. Cancel in Google Play > Subscriptions. PRO stays on until the end of the period you paid for.' },
  { q: 'What happens to my progress if I stop?', a: 'Nothing is lost. Your streak, notes, mastery and history stay; only the daily AI limits go back to free.' },
  { q: 'Changed phones?', a: 'Sign in with the same account and tap Restore at the top. Your plan comes back.' },
];

const PLAN_IDS = ['mindgains_pro_annual', 'mindgains_pro_monthly'] as const;

// Derive a per-month figure from a yearly price without Intl: reuse the store's own formatting
// and swap the number inside it, so the currency symbol, its position and the decimal separator
// all stay exactly as Play rendered them. (Hermes can ship without full ICU, and the store is
// the authority on how the price reads in that user's locale anyway.)
function scalePriceString(priceString: string, price: number, divisor: number): string | null {
  if (!priceString || !price || divisor <= 0) return null;
  const match = /\d[\d.,]*/.exec(priceString);
  if (!match) return null;
  const value = price / divisor;
  const text = value >= 10 ? String(Math.round(value)) : value.toFixed(2);
  return priceString.slice(0, match.index) + text + priceString.slice(match.index + match[0].length);
}

export default function SubscriptionScreen() {
  const [tier, setTier] = useState<SubscriptionTier>('free');
  const [usage, setUsage] = useState<AIFeatureUsage[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyProduct, setBusyProduct] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<'mindgains_pro_annual' | 'mindgains_pro_monthly'>('mindgains_pro_annual');
  const [pricing, setPricing] = useState<Record<string, PlanPricing>>({});
  const insets = useSafeAreaInsets();
  const [sheetH, setSheetH] = useState(220);

  // The page renders straight away. Plan, usage and store prices fill in as they arrive; each has a
  // time limit, so one slow server call (usage is 7 of them) can't hold the whole page on a spinner.
  const load = useCallback(async (force = false) => {
    const within = <T,>(p: Promise<T>, fallback: T, ms = 8000) =>
      Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
    setLoading(false);
    const stats = await within(RewardService.getUserStatsCached({ force }), null as any);
    const currentTier: SubscriptionTier = stats?.subscription_tier || 'free';
    setTier(currentTier);
    void within(AIUsageService.getBatchUsage(currentTier), [] as AIFeatureUsage[]).then(setUsage);
    void within(IAPService.fetchPlanPricing(), {} as Record<string, PlanPricing>).then(setPricing);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => {
    const used = usage.reduce((sum, item) => sum + item.used, 0);
    const limit = usage.reduce((sum, item) => sum + item.limit, 0);
    const remaining = usage.reduce((sum, item) => sum + item.remaining, 0);
    return { used, limit, remaining, pct: limit ? Math.min(100, (used / limit) * 100) : 0 };
  }, [usage]);

  const handleSubscribe = async (productId: string) => {
    if (Platform.OS === 'web') {
      showBrandAlert({ title: 'Use the app to subscribe', message: 'Subscriptions are handled through Google Play Billing in the Android app.', icon: 'phone-portrait-outline' });
      return;
    }
    setBusyProduct(productId);
    HapticService.selection();
    try {
      const result = await IAPService.subscribeToPro(productId);
      if (!result.success) {
        showBrandAlert({ title: 'Subscription failed', message: result.error || 'Please try again.', icon: 'alert-circle-outline' });
        return;
      }
      HapticService.success();
      showBrandAlert({
        title: "You're on PRO",
        message: 'Your higher daily limits are active now.',
        icon: 'checkmark-circle-outline',
        buttons: [{ text: 'Continue', onPress: () => router.back() }],
      });
      await load(true);
    } catch (e: any) {
      showBrandAlert({ title: 'Subscription error', message: e.message || 'Verification failed.', icon: 'alert-circle-outline' });
    } finally {
      setBusyProduct(null);
    }
  };

  const restore = async () => {
    if (Platform.OS === 'web') { await load(true); return; }
    setBusyProduct('restore');
    HapticService.selection();
    try {
      const result = await IAPService.restorePurchases();
      if (!result.success) {
        showBrandAlert({ title: 'Nothing to restore', message: result.error || 'No active subscription was found.', icon: 'refresh-outline' });
        return;
      }
      await load(true);
      showBrandAlert({ title: 'Plan restored', message: 'Your subscription status has been refreshed.', icon: 'checkmark-circle-outline' });
    } finally {
      setBusyProduct(null);
    }
  };

  // How much the annual plan saves against twelve monthly payments, from the live prices.
  // Shown only when both are known — never as a hardcoded claim.
  const savePct = useMemo(() => {
    const annual = pricing['mindgains_pro_annual'];
    const monthly = pricing['mindgains_pro_monthly'];
    if (!annual?.price || !monthly?.price || annual.currencyCode !== monthly.currencyCode) return null;
    const full = monthly.price * 12;
    const pct = Math.round(((full - annual.price) / full) * 100);
    return pct > 0 ? pct : null;
  }, [pricing]);

  const renewText = useMemo(() => {
    const live = pricing[selectedPlan];
    const isAnnual = selectedPlan === 'mindgains_pro_annual';
    const price = live?.priceString || (isAnnual ? '₹3,499' : '₹349');
    return `Renews at ${price}/${isAnnual ? 'year' : 'month'} until cancelled. Cancel anytime in Google Play.`;
  }, [pricing, selectedPlan]);

  const renderPlanCard = (productId: typeof PLAN_IDS[number]) => {
    const isAnnual = productId.includes('annual');
    const isSelected = selectedPlan === productId;

    const live = pricing[productId];
    const period = isAnnual ? 'year' : 'month';
    // Headline is always per-month so the two cards compare directly; for the annual plan that
    // means dividing its yearly price rather than printing a second hardcoded number.
    const monthlyPriceText =
      (live && (isAnnual ? scalePriceString(live.priceString, live.price, live.periodMonths) : live.priceString))
      || (isAnnual ? '₹292' : '₹349');
    const billingText = live
      ? `Billed as ${live.priceString}/${period}`
      : (isAnnual ? 'Billed as ₹3,499/year' : 'Billed as ₹349/month');
    const perkText = isAnnual ? (savePct ? `Save ${savePct}%` : 'Best value') : 'Cancel anytime';

    return (
      <TouchableOpacity
        key={productId}
        style={[styles.planTile, isSelected && styles.planTileSelected]}
        onPress={() => { HapticService.selection(); setSelectedPlan(productId); }}
        activeOpacity={0.9}
      >
        {isAnnual && (
          <View style={styles.bestValueTag}>
            <Text style={styles.bestValueText}>{savePct ? `SAVE ${savePct}%` : 'BEST VALUE'}</Text>
          </View>
        )}
        <View style={styles.planTileTop}>
          <Text style={styles.planTitleText}>{isAnnual ? 'Annual' : 'Monthly'}</Text>
          <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
            {isSelected && <View style={styles.radioInner} />}
          </View>
        </View>
        <Text style={styles.planPriceBig}>{monthlyPriceText}<Text style={styles.planPriceSub}> /month</Text></Text>
        <Text style={styles.planBillingDesc} numberOfLines={1}>{isAnnual ? billingText : perkText}</Text>
      </TouchableOpacity>
    );
  };


  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()} activeOpacity={0.8}>
            <Ionicons name="close" size={22} color={V2026.colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>MindGains PRO</Text>
          <TouchableOpacity onPress={restore} disabled={!!busyProduct} style={styles.restoreHeaderBtn} activeOpacity={0.7}>
            <Text style={styles.restoreHeaderText}>Restore</Text>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loader}>
            <ActivityIndicator size="large" color={V2026.colors.primary} />
            <Text style={styles.loaderText}>Checking your plan...</Text>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={[styles.content, { paddingBottom: sheetH + 12 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

              <View style={styles.heroSection}>
                <View style={styles.heroImageWrap}>
                  <View style={styles.heroGlow} />
                  <MotiView
                    from={{ opacity: 0, scale: 0.9, translateY: 10 }}
                    animate={{ opacity: 1, scale: 1, translateY: 0 }}
                    transition={{ type: 'spring', damping: 14 }}
                    style={styles.heroImageInner}
                  >
                    <Image source={subscriptionHeroImage} style={styles.heroImage} resizeMode="contain" />
                  </MotiView>
                </View>
                <Text style={styles.heroTitle}>Study without limits.</Text>
                <Text style={styles.heroSubText}>
                  Keep your daily AI tools available for deeper lessons, voice tutoring, podcasts, blueprints, and quiz practice.
                </Text>
              </View>

              <View style={styles.compareCard}>
                <View style={styles.compareHead}>
                  <Text style={[styles.compareHeadLabel, { flex: 1 }]}>Every day</Text>
                  <Text style={[styles.compareHeadLabel, styles.compareCol]}>Free</Text>
                  <View style={[styles.compareCol, styles.proPill]}>
                    <MaterialCommunityIcons name="crown" size={11} color="#FFFFFF" />
                    <Text style={styles.proPillText}>PRO</Text>
                  </View>
                </View>
                {COMPARE.map((row, i) => (
                  <View key={row.label} style={[styles.compareRow, i === COMPARE.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={styles.compareLabelWrap}>
                      <Ionicons name={row.icon} size={15} color={V2026.colors.primaryDeep} />
                      <Text style={styles.compareLabel}>{row.label}</Text>
                    </View>
                    <View style={styles.compareCol}>
                      {row.free ? <Text style={styles.compareFree}>{row.free}</Text> : <Ionicons name="lock-closed" size={13} color={V2026.colors.textFaint} />}
                    </View>
                    <View style={[styles.compareCol, styles.compareProCell]}>
                      <Text style={styles.comparePro}>{row.pro}</Text>
                    </View>
                  </View>
                ))}
              </View>


              {usage.length > 0 && (
                <View style={styles.todayRow}>
                  <Ionicons name="time-outline" size={14} color={V2026.colors.textMuted} />
                  <Text style={styles.todayText}>
                    Today: <Text style={styles.highlightText}>{totals.remaining} of {totals.limit}</Text> {tier === 'pro' ? 'PRO' : 'free'} AI actions left · resets at midnight IST
                  </Text>
                </View>
              )}

              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Questions</Text>
                {FAQ.map((f) => (
                  <View key={f.q} style={styles.faqItem}>
                    <Text style={styles.faqQ}>{f.q}</Text>
                    <Text style={styles.faqA}>{f.a}</Text>
                  </View>
                ))}
              </View>

              <Text style={styles.legalText}>
                Payments are handled by Google Play Billing in the Android app. Subscription status is verified server-side.
              </Text>
            </ScrollView>

            <View style={styles.stickyActionBar} onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}>
              <View style={[styles.checkoutButtonContainer, { paddingBottom: insets.bottom + 12 }]}>
                {tier !== 'pro' && <View style={styles.planRow}>{PLAN_IDS.map((id) => renderPlanCard(id))}</View>}
                <TouchableOpacity
                  style={[styles.primaryCheckoutButton, (busyProduct !== null || tier === 'pro') && styles.primaryCheckoutButtonDisabled]}
                  onPress={() => handleSubscribe(selectedPlan)}
                  activeOpacity={0.88}
                  disabled={busyProduct !== null || tier === 'pro'}
                >
                  <LinearGradient
                    colors={tier === 'pro' ? ['#94A3B8', '#94A3B8'] : ['#00D4C7', '#22B8F0']}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                    style={styles.checkoutButtonGradient}
                  >
                    {busyProduct && busyProduct !== 'restore' ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <View style={styles.buttonContent}>
                        {tier === 'pro' && <MaterialCommunityIcons name="crown" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />}
                        <Text style={styles.checkoutButtonText}>
                          {tier === 'pro' ? "You're on PRO" : selectedPlan === 'mindgains_pro_annual' ? 'Continue with Annual' : 'Continue with Monthly'}
                        </Text>
                      </View>
                    )}
                  </LinearGradient>
                </TouchableOpacity>
                {tier !== 'pro' && <Text style={styles.renewText}>{renewText}</Text>}
              </View>
            </View>
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: V2026.colors.background },
  safe: { flex: 1 },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 12,
  },
  iconBtn: {
    width: 40, height: 40, borderRadius: V2026.radius.sm, backgroundColor: V2026.colors.surface,
    alignItems: 'center', justifyContent: 'center', ...V2026.shadows.milky,
  },
  headerTitle: { fontSize: 17, fontFamily: 'Poppins-Bold', color: V2026.colors.text, letterSpacing: -0.3 },
  restoreHeaderBtn: { paddingHorizontal: 12, paddingVertical: 6 },
  restoreHeaderText: { fontSize: 13, fontFamily: 'Poppins-SemiBold', color: V2026.colors.primaryDeep },

  loader: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  loaderText: { fontSize: 13, fontFamily: 'Inter-Medium', color: V2026.colors.textMuted },

  content: {
    paddingHorizontal: 20, paddingTop: 8, gap: 22,
    maxWidth: 600, width: '100%', alignSelf: 'center',
  },

  heroSection: { alignItems: 'center', width: '100%' },
  heroImageWrap: { width: '100%', height: 200, justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
  heroGlow: {
    position: 'absolute', width: 200, height: 200, borderRadius: 100,
    backgroundColor: 'rgba(0, 212, 199, 0.10)',
  },
  heroImageInner: { width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' },
  heroImage: { width: '100%', height: '90%' },
  heroTitle: {
    fontSize: 24, fontFamily: 'Poppins-Bold', color: V2026.colors.text,
    textAlign: 'center', letterSpacing: -0.5, marginBottom: 8,
  },
  heroSubText: {
    fontSize: 13.5, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted,
    textAlign: 'center', lineHeight: 19, paddingHorizontal: 8,
  },

  section: { width: '100%' },
  sectionLabel: { fontSize: 12, fontFamily: 'Inter-SemiBold', color: V2026.colors.textMuted, letterSpacing: 0.3, marginBottom: 10 },

  planRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  planTile: {
    flex: 1, borderRadius: V2026.radius.md, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 10,
    backgroundColor: V2026.colors.surface, borderWidth: 1.5, borderColor: 'rgba(15, 23, 42, 0.10)',
  },
  planTileSelected: { borderColor: V2026.colors.primary, backgroundColor: 'rgba(0, 212, 199, 0.06)' },
  bestValueTag: {
    position: 'absolute', top: -9, left: 12,
    backgroundColor: V2026.colors.primaryDeep, borderRadius: V2026.radius.full,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  bestValueText: { fontSize: 9, fontFamily: 'Poppins-Bold', color: '#FFFFFF', letterSpacing: 0.4 },
  planTileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  radioOuter: {
    width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#CBD5E1',
    alignItems: 'center', justifyContent: 'center',
  },
  radioOuterSelected: { borderColor: V2026.colors.primary },
  radioInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: V2026.colors.primary },
  planTitleContainer: { flex: 1 },
  planTitleText: { fontSize: 15, fontFamily: 'Poppins-SemiBold', color: V2026.colors.text },
  planSubTitleText: { fontSize: 11, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted, marginTop: 1 },
  planPriceContainer: { flexDirection: 'row', alignItems: 'baseline' },
  planPriceBig: { fontSize: 20, fontFamily: 'Poppins-Bold', color: V2026.colors.text },
  planPriceSub: { fontSize: 11, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted },
  planBillingDesc: { fontSize: 11, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted, marginTop: 2 },
  highlightText: { color: V2026.colors.text, fontFamily: 'Inter-SemiBold' },

  card: {
    borderRadius: V2026.radius.lg, padding: 18,
    backgroundColor: V2026.colors.surface, ...V2026.shadows.milky,
  },
  walletHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  walletKicker: { fontSize: 11, fontFamily: 'Inter-SemiBold', color: V2026.colors.textMuted, marginBottom: 2 },
  walletTitle: { fontSize: 16, fontFamily: 'Poppins-SemiBold', color: V2026.colors.text },
  walletBadge: { backgroundColor: 'rgba(0, 212, 199, 0.12)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: V2026.radius.sm },
  walletBadgeText: { fontSize: 10, fontFamily: 'Poppins-Bold', color: V2026.colors.primaryDeep },
  walletBarRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 12 },
  walletLargeNum: { fontSize: 36, fontFamily: 'Poppins-Bold', color: V2026.colors.text, lineHeight: 40 },
  walletSubText: { fontSize: 12, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted, marginTop: 1 },
  gaugeText: { fontSize: 12, fontFamily: 'Inter-SemiBold', color: V2026.colors.primaryDeep },
  gaugeTextWarn: { color: V2026.colors.error },
  meterTrack: { height: 8, borderRadius: V2026.radius.full, backgroundColor: V2026.colors.background, overflow: 'hidden', marginBottom: 10 },
  meterFill: { height: '100%', borderRadius: V2026.radius.full },
  walletHintText: { fontSize: 11, fontFamily: 'Inter-Regular', color: V2026.colors.textFaint },

  breakdownHeader: { fontSize: 11, fontFamily: 'Inter-SemiBold', color: V2026.colors.textMuted, marginBottom: 8 },
  breakdownRow: { paddingVertical: 9 },
  breakdownRowTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  breakdownRowLabel: { fontSize: 13.5, fontFamily: 'Poppins-SemiBold', color: V2026.colors.text },
  breakdownRowMeta: { fontSize: 12, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted },
  breakdownRowMetaDepleted: { color: V2026.colors.error, fontFamily: 'Inter-SemiBold' },
  breakdownProgressTrack: { height: 6, borderRadius: V2026.radius.full, backgroundColor: V2026.colors.background, overflow: 'hidden' },
  breakdownProgressFill: { height: '100%', borderRadius: V2026.radius.full },

  compareCard: { borderRadius: V2026.radius.lg, backgroundColor: V2026.colors.surface, paddingHorizontal: 16, paddingVertical: 6, ...V2026.shadows.milky },
  compareHead: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  compareHeadLabel: { fontSize: 12, fontFamily: 'Inter-SemiBold', color: V2026.colors.textMuted },
  compareCol: { width: 58, alignItems: 'center', justifyContent: 'center', textAlign: 'center' },
  proPill: { flexDirection: 'row', gap: 3, backgroundColor: V2026.colors.primaryDeep, borderRadius: V2026.radius.full, paddingVertical: 4 },
  proPillText: { fontSize: 11, fontFamily: 'Poppins-Bold', color: '#FFFFFF', letterSpacing: 0.4 },
  compareRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(15, 23, 42, 0.06)' },
  compareLabelWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  compareLabel: { fontSize: 13.5, fontFamily: 'Inter-Medium', color: V2026.colors.text },
  compareFree: { fontSize: 14, fontFamily: 'Inter-Medium', color: V2026.colors.textFaint },
  compareProCell: { alignSelf: 'stretch', backgroundColor: 'rgba(0, 212, 199, 0.08)', marginVertical: -12, paddingVertical: 12 },
  comparePro: { fontSize: 15, fontFamily: 'Poppins-Bold', color: V2026.colors.primaryDeep },

  todayRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  todayText: { flex: 1, fontSize: 12, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted, lineHeight: 17 },

  faqItem: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(15, 23, 42, 0.06)' },
  faqQ: { fontSize: 14, fontFamily: 'Poppins-SemiBold', color: V2026.colors.text, marginBottom: 3 },
  faqA: { fontSize: 12.5, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted, lineHeight: 18 },
  renewText: { marginTop: 8, textAlign: 'center', fontSize: 10.5, fontFamily: 'Inter-Regular', color: V2026.colors.textMuted },

  legalText: { textAlign: 'center', fontSize: 11, fontFamily: 'Inter-Regular', color: V2026.colors.textFaint, lineHeight: 16, paddingHorizontal: 8, marginTop: 2 },

  stickyActionBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0, paddingTop: 18,
    backgroundColor: V2026.colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderTopWidth: 1, borderColor: 'rgba(15, 23, 42, 0.06)',
  },
  checkoutButtonContainer: { paddingHorizontal: 20, paddingBottom: 22 },
  primaryCheckoutButton: { width: '100%', height: 56, borderRadius: V2026.radius.full, overflow: 'hidden', ...V2026.shadows.primary },
  primaryCheckoutButtonDisabled: { opacity: 0.75 },
  checkoutButtonGradient: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  buttonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  checkoutButtonText: { fontSize: 15, fontFamily: 'Poppins-SemiBold', color: '#FFFFFF', letterSpacing: 0.2 },
});
