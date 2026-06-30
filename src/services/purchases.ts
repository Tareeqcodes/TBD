import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { useAppStore } from '../store/useAppStore';

// RevenueCat (store in-app purchases). Like expo-notifications, the native
// module is NOT available in Expo Go — so we lazy-`require` it and no-op there.
// Everything here is best-effort and must never block launch or throw into a
// screen. `isSubscribed` in the store is the single source of truth the rest of
// the app reads (via entitled()); this service keeps it in sync with the store.

const isExpoGo = Constants.executionEnvironment === 'storeClient';

/** True when real purchases can run (a dev/production build, not Expo Go). */
export const purchasesSupported = !isExpoGo;

// The entitlement identifier configured in the RevenueCat dashboard.
const ENTITLEMENT_ID = 'pro';

let Purchases: any = null;
function getPurchases(): any {
  if (isExpoGo) return null;
  if (!Purchases) {
    try {
      Purchases = require('react-native-purchases').default;
    } catch {
      return null;
    }
  }
  return Purchases;
}

function apiKey(): string | null {
  const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;
  const key = Platform.OS === 'ios' ? extra.revenueCatApiKeyIos : extra.revenueCatApiKeyAndroid;
  return key && !key.startsWith('REPLACE_WITH') ? key : null;
}

/** True once a RevenueCat API key is present in app.json (paywall can go live). */
export const purchasesConfigured = purchasesSupported && !!apiKey();

export interface PlanOption {
  id: string;
  period: 'monthly' | 'annual' | 'other';
  priceString: string; // localized, e.g. "$4.99"
  pkg: any; // the RevenueCat Package to purchase
}

let configured = false;

/** Configure RevenueCat + sync entitlement. Safe to call on every launch. */
export async function initPurchases(): Promise<void> {
  const P = getPurchases();
  const key = apiKey();
  if (!P || !key) return;
  try {
    if (!configured) {
      P.configure({ apiKey: key, appUserID: useAppStore.getState().userId ?? null });
      configured = true;
    }
    await syncEntitlement();
  } catch {
    // never block launch on billing
  }
}

/** Pull the current entitlement from the store receipts → store.isSubscribed. */
export async function syncEntitlement(): Promise<boolean> {
  const P = getPurchases();
  if (!P) return useAppStore.getState().isSubscribed;
  try {
    const info = await P.getCustomerInfo();
    const active = !!info?.entitlements?.active?.[ENTITLEMENT_ID];
    useAppStore.getState().setSubscribed(active);
    return active;
  } catch {
    return useAppStore.getState().isSubscribed;
  }
}

/** Available subscription packages from the current RevenueCat offering. */
export async function getPlans(): Promise<PlanOption[]> {
  const P = getPurchases();
  if (!P) return [];
  try {
    const offerings = await P.getOfferings();
    const pkgs = offerings?.current?.availablePackages ?? [];
    return pkgs.map((pkg: any) => ({
      id: pkg.identifier,
      period:
        pkg.packageType === 'ANNUAL' ? 'annual' : pkg.packageType === 'MONTHLY' ? 'monthly' : 'other',
      priceString: pkg.product?.priceString ?? '',
      pkg,
    }));
  } catch {
    return [];
  }
}

/** Purchase a package. Returns true if Pro is now active. */
export async function purchase(pkg: any): Promise<boolean> {
  const P = getPurchases();
  if (!P) return false;
  try {
    const { customerInfo } = await P.purchasePackage(pkg);
    const active = !!customerInfo?.entitlements?.active?.[ENTITLEMENT_ID];
    useAppStore.getState().setSubscribed(active);
    return active;
  } catch {
    // includes the normal user-cancelled flow
    return false;
  }
}

/** Restore prior purchases (store-required). Returns true if Pro is active. */
export async function restore(): Promise<boolean> {
  const P = getPurchases();
  if (!P) return false;
  try {
    const info = await P.restorePurchases();
    const active = !!info?.entitlements?.active?.[ENTITLEMENT_ID];
    useAppStore.getState().setSubscribed(active);
    return active;
  } catch {
    return false;
  }
}
