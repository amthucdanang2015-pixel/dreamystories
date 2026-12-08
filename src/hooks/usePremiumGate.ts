// ============================================================
// Premium content gate
//   • free stories open normally
//   • premium stories send non-subscribers to the paywall
//   • subscribers open everything
//   • a premium story whose narration is fully downloaded stays open
//     after Premium ends (downloads are never locked)
// ============================================================

import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { canAccessStory, isPremiumStory } from '../constants/entitlements';
import { useSubscriptionStore } from '../store/subscriptionStore';
import { isStoryIdOffline, useDownloadsStore } from '../store/downloadsStore';
import type { PaywallSource } from '../types/subscription';

export interface StoryAccess {
  /** Story is part of Premium (regardless of the user's subscription). */
  premium: boolean;
  /** User can't open it right now. */
  locked: boolean;
  /** Its narration is fully downloaded (opens even without Premium). */
  offline: boolean;
}

export function getStoryAccess(storyId: string, isPremiumUser: boolean, offline = false): StoryAccess {
  const premium = isPremiumStory(storyId);
  return { premium, locked: !canAccessStory(storyId, isPremiumUser, offline), offline };
}

export function useStoryAccess(storyId: string | undefined): StoryAccess {
  const isPremiumUser = useSubscriptionStore((s) => s.entitlement.isPremium);
  // A boolean selector: cards don't re-render on every download progress tick.
  const offline = useDownloadsStore((s) => (storyId ? isStoryIdOffline(storyId, s.manifest) : false));
  if (!storyId) return { premium: false, locked: false, offline: false };
  return getStoryAccess(storyId, isPremiumUser, offline);
}

export function paywallHref(source: PaywallSource, storyId?: string) {
  return `/paywall?source=${source}${storyId ? `&storyId=${encodeURIComponent(storyId)}` : ''}` as const;
}

/** Returns `guard(storyId, open)`: runs `open` when allowed, otherwise shows the paywall. */
export function usePremiumGate() {
  const router = useRouter();
  const isPremiumUser = useSubscriptionStore((s) => s.entitlement.isPremium);
  return useCallback(
    (storyId: string, open: () => void) => {
      if (canAccessStory(storyId, isPremiumUser, isStoryIdOffline(storyId))) open();
      else router.push(paywallHref('premium_story', storyId));
    },
    [isPremiumUser, router]
  );
}
