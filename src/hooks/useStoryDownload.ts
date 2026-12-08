import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { Story } from '../types/story';
import { canStreamOrDownload } from '../constants/entitlements';
import { useSubscriptionStore } from '../store/subscriptionStore';
import { usePreferencesStore } from '../store/preferencesStore';
import { storyPlan, useDownloadsStore } from '../store/downloadsStore';
import {
  batchProgress,
  jobFraction,
  selectForBulk,
  storyDownloadStatus,
  storyOfflineState,
  type StoryDownloadStatus,
} from '../services/downloads/audioPlan';

export interface StoryDownloadInfo {
  status: StoryDownloadStatus;
  /** 0..1 while downloading / paused / failed. */
  fraction: number;
  /** Bytes on the device for this story. */
  bytes: number;
  supported: boolean;
}

/**
 * Download state of one story, for its control on cards and Story Detail.
 * Derived inside the store selector and compared shallowly, so a card only
 * re-renders when *its* status or whole-percent progress changes (dozens of
 * cards are mounted while a bulk download emits progress).
 */
export function useStoryDownload(story: Story | undefined): StoryDownloadInfo {
  const isPremiumUser = useSubscriptionStore((s) => s.entitlement.isPremium);
  usePreferencesStore((p) => p.prefs.englishVoice); // re-plan when the English voice changes
  return useDownloadsStore(
    useShallow((s): StoryDownloadInfo => {
      if (!story) return { status: 'unavailable', fraction: 0, bytes: 0, supported: s.supported };
      const plan = storyPlan(story, s.manifest);
      const job = s.jobs[story.id];
      const status = storyDownloadStatus(plan, s.manifest, job, canStreamOrDownload(story.id, isPremiumUser));
      const offline = storyOfflineState(plan, s.manifest);
      const f = job ? jobFraction(job, s.manifest, s.inflight) : offline.total ? offline.done / offline.total : 0;
      return { status, fraction: Math.floor(f * 100) / 100, bytes: offline.bytes, supported: s.supported };
    })
  );
}

export interface SectionDownloadInfo {
  /** Stories fully on the device. */
  offline: number;
  /** Stories that could be downloaded (complete narration). */
  downloadable: number;
  /** Stories with no (complete) narration to download. */
  unavailable: number;
  /** Would be downloaded by "Download all" now. */
  remaining: number;
  /** Need Premium to download. */
  locked: number;
  /** The running batch belongs to this section (or includes its stories). */
  active: boolean;
  paused: boolean;
  /** Live batch progress (meaningful when active). */
  storiesDone: number;
  storiesTotal: number;
  percent: number;
  settled: boolean;
}

/** Offline summary and live progress for a Library section ("Download all"). */
export function useSectionDownload(stories: Story[], scope: 'free' | 'premium'): SectionDownloadInfo {
  const isPremiumUser = useSubscriptionStore((s) => s.entitlement.isPremium);
  usePreferencesStore((p) => p.prefs.englishVoice); // re-plan when the English voice changes
  return useDownloadsStore(
    useShallow((s): SectionDownloadInfo => {
      const plans = stories.map((x) => storyPlan(x, s.manifest));
      const sel = selectForBulk(plans, s.manifest, (id) => canStreamOrDownload(id, isPremiumUser));
      const ids = new Set(stories.map((x) => x.id));
      const batch = s.batch;
      const active = !!batch && (batch.scope === scope || batch.storyIds.some((id) => ids.has(id)));
      // Remaining = not offline and not already queued/running.
      const remaining = sel.toDownload.filter((p) => {
        const j = s.jobs[p.storyId];
        return !j || j.status === 'failed' || j.status === 'locked';
      }).length;
      const p = active && batch ? batchProgress(batch, s.jobs, s.manifest, s.inflight) : null;
      return {
        offline: sel.alreadyOffline.length,
        downloadable: plans.length - sel.unavailable.length,
        unavailable: sel.unavailable.length,
        remaining,
        locked: sel.locked.length,
        active,
        paused: s.paused,
        storiesDone: p?.storiesDone ?? 0,
        storiesTotal: p?.storiesTotal ?? 0,
        percent: p?.percent ?? 0,
        settled: p?.settled ?? true,
      };
    })
  );
}

/** Whether the bottom download surface is expanded (per-story list). */
export const useDownloadDock = create<{ expanded: boolean; setExpanded: (v: boolean) => void }>((set) => ({
  expanded: false,
  setExpanded: (expanded) => set({ expanded }),
}));
