// MindGains store purchases.
// Subscriptions use RevenueCat, which uses Google Play Billing underneath on Android.
// Supabase only grants Pro after server-side RevenueCat entitlement verification.

import { Platform } from 'react-native';
import { supabase } from '@/utils/supabaseService';
import { SupabaseService } from '@/utils/supabaseService';
import HapticService from '@/utils/hapticService';

export interface IAPProduct {
  id: string;
  title: string;
  description: string;
  priceText: string;
  priceAmount: number;
  type: 'consumable' | 'subscription';
  coinsAwarded?: number;
}

// What the store actually charges, read back from RevenueCat offerings.
// The prices in IAP_PRODUCTS below are only a last-resort label; Play localises currency and
// can run promotional pricing, so a hardcoded "₹349" can show a number we do not charge.
export interface PlanPricing {
  productId: string;
  priceString: string;   // exactly as the store formats it, e.g. "₹349.00"
  price: number;
  currencyCode: string;
  periodMonths: number;  // 1 for monthly, 12 for annual
}

export const IAP_PRODUCTS: Record<string, IAPProduct> = {
  'mindgains_coins_100': {
    id: 'mindgains_coins_100',
    title: '100 Study Coins',
    description: 'Perfect for scanning a few textbook chapters or hosting study battles.',
    priceText: '₹49',
    priceAmount: 49,
    type: 'consumable',
    coinsAwarded: 100,
  },
  'mindgains_coins_500': {
    id: 'mindgains_coins_500',
    title: '500 Study Coins',
    description: 'Bulk coins for extensive AI research, blueprints, and custom lobbies.',
    priceText: '₹199',
    priceAmount: 199,
    type: 'consumable',
    coinsAwarded: 500,
  },
  'mindgains_pro_monthly': {
    id: 'mindgains_pro_monthly',
    title: 'MindGains PRO Monthly',
    description: 'Higher daily limits for MIGA, Study Lab, podcasts, blueprints, and quiz rooms.',
    priceText: '₹349/month',
    priceAmount: 349,
    type: 'subscription',
  },
  'mindgains_pro_annual': {
    id: 'mindgains_pro_annual',
    title: 'MindGains PRO Annual',
    description: 'Best value for students who use MindGains every week.',
    priceText: '₹3,499/year',
    priceAmount: 3499,
    type: 'subscription',
  },
};

const REVENUECAT_ANDROID_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;
const PRO_ENTITLEMENT_ID = 'pro';

const getRevenueCat = () => {
  if (Platform.OS !== 'android') {
    throw new Error('Subscriptions are currently enabled for Android Play Billing only.');
  }
  return require('react-native-purchases');
};

export class IAPService {
  private static configuredUserId: string | null = null;

  private static async configureRevenueCat(userId: string | null): Promise<void> {
    if (Platform.OS !== 'android') {
      throw new Error('Subscriptions are currently enabled for Android Play Billing only.');
    }

    if (!REVENUECAT_ANDROID_API_KEY) {
      throw new Error('RevenueCat Android API key is missing.');
    }

    if (IAPService.configuredUserId === userId) return;

    const { default: Purchases, LOG_LEVEL } = getRevenueCat();
    Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
    // A null appUserID configures anonymously, which is enough to read prices before login.
    // Configuring again with a real id afterwards is supported and aliases the anonymous id.
    Purchases.configure({
      apiKey: REVENUECAT_ANDROID_API_KEY,
      appUserID: userId,
    });
    IAPService.configuredUserId = userId;
  }

  // Android product ids come back as "mindgains_pro_monthly:monthly-base" — Play appends the
  // base plan id — so match on the prefix rather than equality.
  private static ourProductId(storeIdentifier: string): string | null {
    const id = String(storeIdentifier || '');
    for (const key of Object.keys(IAP_PRODUCTS)) {
      if (id === key || id.startsWith(`${key}:`)) return key;
    }
    return null;
  }

  private static monthsFor(pkg: any): number {
    const t = String(pkg?.packageType || '').toUpperCase();
    if (t === 'ANNUAL') return 12;
    if (t === 'SIX_MONTH') return 6;
    if (t === 'THREE_MONTH') return 3;
    if (t === 'TWO_MONTH') return 2;
    if (t === 'MONTHLY') return 1;
    // custom packages carry no packageType we recognise — read the ISO-8601 period
    const p = String(pkg?.product?.subscriptionPeriod || '');
    const y = /P(\d+)Y/.exec(p);
    if (y) return Number(y[1]) * 12;
    const m = /P(\d+)M/.exec(p);
    if (m) return Number(m[1]);
    return 1;
  }

  /**
   * Live prices for the subscription products, keyed by our own product id.
   * Returns {} rather than throwing when offerings are unreachable (web, no API key, offline,
   * app not yet published to a Play track) so the paywall can fall back to its static labels.
   */
  static async fetchPlanPricing(): Promise<Record<string, PlanPricing>> {
    if (Platform.OS !== 'android' || !REVENUECAT_ANDROID_API_KEY) return {};
    try {
      const user = await SupabaseService.getCurrentUser();
      await IAPService.configureRevenueCat(user?.id ?? null);

      const { default: Purchases } = getRevenueCat();
      const offerings = await Purchases.getOfferings();
      const packages = offerings?.current?.availablePackages ?? [];

      const out: Record<string, PlanPricing> = {};
      for (const pkg of packages) {
        const product = pkg?.product;
        const key = IAPService.ourProductId(product?.identifier);
        if (!key || !product) continue;
        out[key] = {
          productId: key,
          priceString: String(product.priceString ?? ''),
          price: Number(product.price ?? 0),
          currencyCode: String(product.currencyCode ?? ''),
          periodMonths: IAPService.monthsFor(pkg),
        };
      }
      return out;
    } catch (e: any) {
      console.warn('[IAP] Could not read offerings, falling back to static prices:', e?.message);
      return {};
    }
  }

  private static hasActivePro(customerInfo: any): boolean {
    return Boolean(customerInfo?.entitlements?.active?.[PRO_ENTITLEMENT_ID]);
  }

  private static async syncRevenueCatEntitlement(): Promise<{ success: boolean; tier?: string; error?: string }> {
    const { data, error } = await supabase.functions.invoke('revenuecat-sync', {
      body: { entitlementId: PRO_ENTITLEMENT_ID },
    });

    if (error || !data?.success) {
      return { success: false, error: data?.error || error?.message || 'Subscription sync failed.' };
    }

    return { success: true, tier: data.tier || 'free' };
  }
  
  // ── Purchase Consumable Coin Pack ──────────────────────────────────────────
  static async purchaseCoinPack(productId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const product = IAP_PRODUCTS[productId];
      if (!product || product.type !== 'consumable') {
        return { success: false, error: 'Invalid product selection' };
      }

      const user = await SupabaseService.getCurrentUser();
      if (!user) return { success: false, error: 'Please log in to make a purchase' };

      HapticService.selection();
      throw new Error('Coin packs are disabled until consumable purchase verification is enabled.');

    } catch (e: any) {
      console.error('[IAP] Purchase error:', e);
      HapticService.error();
      return { success: false, error: e.message || 'Payment processing failed. Try again.' };
    }
  }

  // ── Purchase Premium Subscription (PRO Pass) ──────────────────────────────
  static async subscribeToPro(productId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const product = IAP_PRODUCTS[productId];
      if (!product || product.type !== 'subscription') {
        return { success: false, error: 'Invalid subscription selection' };
      }

      const user = await SupabaseService.getCurrentUser();
      if (!user) return { success: false, error: 'Please log in to subscribe' };

      HapticService.selection();
      await IAPService.configureRevenueCat(user.id);

      const { default: Purchases, PURCHASE_TYPE } = getRevenueCat();
      const purchase = await Purchases.purchaseProduct(productId, null, PURCHASE_TYPE.SUBS);
      if (!IAPService.hasActivePro(purchase.customerInfo)) {
        throw new Error('Purchase completed, but Pro entitlement is not active yet.');
      }

      const sync = await IAPService.syncRevenueCatEntitlement();
      if (!sync.success || sync.tier !== 'pro') {
        throw new Error(sync.error || 'Could not verify Pro entitlement.');
      }

      HapticService.success();
      console.log(`[IAP] User ${user.id} upgraded to PRO`);
      return { success: true };

    } catch (e: any) {
      console.error('[IAP] Subscription error:', e);
      HapticService.error();
      return { success: false, error: e.message || 'Subscription payment failed.' };
    }
  }

  // ── Restore Past Purchases ──────────────────────────────────────────────────
  static async restorePurchases(): Promise<{ success: boolean; tier?: string; error?: string }> {
    try {
      const user = await SupabaseService.getCurrentUser();
      if (!user) return { success: false, error: 'Please log in' };

      console.log(`[IAP] Restoring purchases for: ${user.id}`);

      await IAPService.configureRevenueCat(user.id);
      const { default: Purchases } = getRevenueCat();
      await Purchases.restorePurchases();

      const sync = await IAPService.syncRevenueCatEntitlement();
      if (!sync.success) throw new Error(sync.error || 'No active purchases found to restore.');

      HapticService.success();
      return { 
        success: true, 
        tier: sync.tier || 'free',
      };

    } catch (e: any) {
      console.error('[IAP] Restore error:', e);
      return { success: false, error: 'No active purchases found to restore.' };
    }
  }
}
