// ============================================================
// Offline narration downloads — app binding of the DownloadManager.
//
// Screens read the manager's snapshot through `useDownloadsStore` and call
// the actions below. Entitlement follows the subscription store: free
// stories always, premium stories with an active subscription. A premium
// story that is already downloaded stays playable after Premium ends.
// See docs/OFFLINE_AUDIO.md.
// ============================================================

import { create } from 'zustand';
import { AccessibilityInfo, AppState } from 'react-native';
import type { Story } from '../types/story';
import { canStreamOrDownload } from '../constants/entitlements';
import { useSubscriptionStore } from './subscriptionStore';
import { usePreferencesStore } from './preferencesStore';
import { storyForVoice, type EnglishVoice } from '../services/englishVoice';
import {
  EMPTY_MANIFEST,
  planStoryAudio,
  storyOfflineState,
  type BulkSelection,
  type StoryAudioPlan,
} from '../services/downloads/audioPlan';
import { DownloadManager, type DownloadSnapshot } from '../services/downloads/downloadManager';
import {
  DOWNLOADS_SUPPORTED,
  asyncStorageDownloads,
  expoDownloadFs,
} from '../services/downloads/expoDownloadAdapter';
import i18n from '../i18n';
import { getStoryById } from '../data/stories';

const canDownload = (storyId: string) =>
  canStreamOrDownload(storyId, useSubscriptionStore.getState().entitlement.isPremium);

export const downloadManager = new DownloadManager({
  fs: expoDownloadFs,
  storage: asyncStorageDownloads,
  canDownload,
});

const EMPTY_SNAPSHOT: DownloadSnapshot = {
  ready: false,
  manifest: EMPTY_MANIFEST,
  jobs: {},
  order: [],
  paused: false,
  batch: null,
  inflight: {},
};

interface DownloadsStore extends DownloadSnapshot {
  supported: boolean;
  init: () => Promise<void>;
}

export const useDownloadsStore = create<DownloadsStore>(() => ({
  ...EMPTY_SNAPSHOT,
  supported: DOWNLOADS_SUPPORTED,
  init: async () => {
    if (!DOWNLOADS_SUPPORTED) return;
    try {
      await downloadManager.init();
    } catch (e) {
      // Never hold the launch screen: the app works without downloads.
      console.warn('[downloads] init failed', e);
      useDownloadsStore.setState({ ready: true });
    }
  },
}));

downloadManager.subscribe((snap) => useDownloadsStore.setState(snap));
// Save the queue right away when the app leaves the foreground (it may be killed there).
AppState.addEventListener('change', (state) => {
  if (state !== 'active') downloadManager.flush();
});

// Premium ended mid-batch: stop starting premium downloads (files stay).
let wasPremium = useSubscriptionStore.getState().entitlement.isPremium;
useSubscriptionStore.subscribe((s) => {
  if (s.entitlement.isPremium !== wasPremium) {
    wasPremium = s.entitlement.isPremium;
    downloadManager.entitlementChanged();
  }
});

// Screen-reader announcements for long-running work (no visual change needed).
downloadManager.onEvent((e) => {
  if (e.type !== 'batch-settled') return;
  const snap = downloadManager.getSnapshot();
  const ids = e.batch.storyIds.filter((id) => snap.jobs[id]);
  const failed = ids.filter((id) => snap.jobs[id].status === 'failed').length;
  const done = ids.filter((id) => snap.jobs[id].status === 'done').length;
  AccessibilityInfo.announceForAccessibility(
    failed
      ? i18n.t('downloads.a11yDoneWithErrors', { count: done, failed })
      : i18n.t('downloads.a11yDone', { count: done })
  );
});

// ─── Plans (memoised per Story object and English voice) ─────

const plans = new WeakMap<Story, Partial<Record<EnglishVoice, StoryAudioPlan>>>();
function voicePlan(story: Story, voice: EnglishVoice): StoryAudioPlan {
  let byVoice = plans.get(story);
  if (!byVoice) plans.set(story, (byVoice = {}));
  return (byVoice[voice] ??= planStoryAudio(storyForVoice(story, voice)));
}

/**
 * What a story's offline narration is: the clips of the English voice chosen
 * in Settings, unless the story is already fully downloaded in the other
 * voice. Then that download counts (it stays offline, and playable after
 * Premium ends) instead of asking for a second copy.
 */
export function storyPlan(story: Story, manifest = useDownloadsStore.getState().manifest): StoryAudioPlan {
  const voice = usePreferencesStore.getState().prefs.englishVoice;
  const selected = voicePlan(story, voice);
  if (storyOfflineState(selected, manifest).complete) return selected;
  const other = voicePlan(story, voice === 'kokoro' ? 'original' : 'kokoro');
  return other !== selected && storyOfflineState(other, manifest).complete ? other : selected;
}

/** The free catalogue was refreshed: point queued downloads at its current URLs. */
export function refreshDownloadPlans(stories: Story[]): void {
  downloadManager.refreshPlans(stories.map((x) => storyPlan(x)));
}

/** Every clip this story needs is on the device. */
export function isStoryOffline(story: Story | undefined, manifest = useDownloadsStore.getState().manifest): boolean {
  return !!story && storyOfflineState(storyPlan(story, manifest), manifest).complete;
}

/** Same, by id (premium stories are bundled; free ones come from the catalogue). */
export function isStoryIdOffline(storyId: string, manifest = useDownloadsStore.getState().manifest): boolean {
  return isStoryOffline(getStoryById(storyId), manifest);
}

// ─── Actions (with screen-reader feedback) ───────────────────

function announceStart(sel: BulkSelection) {
  const n = sel.toDownload.length;
  if (n > 0) AccessibilityInfo.announceForAccessibility(i18n.t('downloads.a11yStarted', { count: n }));
}

export function downloadStory(story: Story): BulkSelection {
  const sel = downloadManager.downloadStory(storyPlan(story));
  announceStart(sel);
  return sel;
}

export function downloadSection(stories: Story[], scope: 'free' | 'premium'): BulkSelection {
  const sel = downloadManager.downloadSection(stories.map((x) => storyPlan(x)), scope);
  announceStart(sel);
  return sel;
}

export const pauseDownloads = () => downloadManager.pause();
export const resumeDownloads = () => downloadManager.resume();
export const retryDownloads = (storyId?: string) => downloadManager.retry(storyId);
export const cancelDownloads = (storyId?: string) => downloadManager.cancel(storyId);
export const removeDownload = (storyId: string) => downloadManager.remove(storyId);
export const removeAllDownloads = () => downloadManager.removeAll();
export const dismissDownloadBatch = () => downloadManager.dismissBatch();
