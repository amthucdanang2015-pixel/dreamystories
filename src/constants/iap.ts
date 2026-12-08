// ============================================================
// In-app purchase configuration — Dreamy Stories Premium
//
// Product IDs must match the auto-renewable subscriptions configured in
// App Store Connect for bundle ID com.lwl.storymoon, character for
// character. Prices never live here: they come from the App Store's
// localized product metadata (see src/services/iapService.ts).
// ============================================================

export const IAP_PRODUCT_IDS = {
  WEEKLY: 'com.lwl.storymoon.weekly',
  YEARLY: 'com.lwl.storymoon.yearly',
} as const;

export type IAPProductId = (typeof IAP_PRODUCT_IDS)[keyof typeof IAP_PRODUCT_IDS];

/** The plans offered on the paywall, in display order. */
export type PlanId = 'weekly' | 'yearly';

export const PLAN_PRODUCT_ID: Record<PlanId, IAPProductId> = {
  weekly: IAP_PRODUCT_IDS.WEEKLY,
  yearly: IAP_PRODUCT_IDS.YEARLY,
};

export const PRODUCT_PLAN: Record<IAPProductId, PlanId> = {
  [IAP_PRODUCT_IDS.WEEKLY]: 'weekly',
  [IAP_PRODUCT_IDS.YEARLY]: 'yearly',
};

export const ALL_PRODUCT_IDS: IAPProductId[] = [IAP_PRODUCT_IDS.WEEKLY, IAP_PRODUCT_IDS.YEARLY];

/** Yearly is the value plan and is preselected on the paywall. */
export const DEFAULT_PLAN: PlanId = 'yearly';

/**
 * Legal documents, opened from the paywall and from Settings.
 * Terms of Use is Apple's standard EULA (also linked in the App Store
 * description, as Guideline 3.1.2(c) requires). The privacy policy URL must
 * match the Privacy Policy URL field in App Store Connect.
 */
export const LEGAL_URLS = {
  terms: 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
  privacy: 'https://regal-dianella-4c2.notion.site/Privacy-Policy-Dreamy-Stories-dd98bb08f7e3837e8bd68124543597fd',
} as const;

/**
 * Grown-up check before purchase, restore and links that leave the app
 * (Apple Kids Category 1.3 / 5.1.4, Google Play Families policy).
 * Keep enabled for a children's app.
 */
export const PARENTAL_GATE_ENABLED = true;
