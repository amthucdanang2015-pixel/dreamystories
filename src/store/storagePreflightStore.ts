// ============================================================
// Every download starts here: check the size against free space first.
//
//   ok / unknown  → start right away (no modal)
//   low           → modal once per app session ("space is running low"),
//                   then start silently for the rest of the session
//   insufficient  → modal; nothing is downloaded. For "Download all" it can
//                   offer the stories that do fit.
//
// UI calls requestDownload(); <StorageCheckModal/> (root layout) renders the
// pending check. See docs/OFFLINE_AUDIO.md › Storage.
// ============================================================

import { create } from 'zustand';
import type { Story } from '../types/story';
import { getStoryById } from '../data/stories';
import {
  downloadSection,
  downloadStory,
  resumeDownloads,
  retryDownloads,
  storyPlan,
  useDownloadsStore,
} from './downloadsStore';
import {
  estimateDownload,
  evaluateSpace,
  fitWithin,
  pendingPlans,
  type DownloadEstimate,
} from '../services/downloads/storagePreflight';
import { audioSizeOf, getFreeSpace } from '../services/downloads/deviceSpace';

export type DownloadIntent =
  | { kind: 'story'; story: Story }
  | { kind: 'section'; stories: Story[]; scope: 'free' | 'premium' }
  | { kind: 'resume' }
  | { kind: 'retry'; storyId?: string };

export interface StorageCheck {
  verdict: 'low' | 'insufficient';
  /** Batch (Download all, resume, retry-all) vs one story: changes the copy. */
  batch: boolean;
  storyTitle?: string;
  estimate: DownloadEstimate;
  free: number;
  freeAfter?: number;
  shortfall?: number;
  /** Download all: the stories that fit right now. */
  fit?: { stories: Story[]; bytes: number; scope: 'free' | 'premium' };
  /** Runs the download the user asked for. */
  proceed: () => void;
}

interface PreflightStore {
  checking: boolean;
  check: StorageCheck | null;
  /** The low-space note was shown this session (avoid modal fatigue). */
  lowShown: boolean;
  dismiss: () => void;
}

export const useStoragePreflight = create<PreflightStore>((set) => ({
  checking: false,
  check: null,
  lowShown: false,
  dismiss: () => set({ check: null }),
}));

/** Stories of the jobs a resume / retry would continue. */
function storiesForJobs(filter: (status: string, id: string) => boolean): Story[] {
  const { jobs } = useDownloadsStore.getState();
  return Object.values(jobs)
    .filter((j) => filter(j.status, j.storyId))
    .map((j) => getStoryById(j.storyId))
    .filter((s): s is Story => !!s);
}

function plansFor(intent: DownloadIntent): { stories: Story[]; run: () => void; batch: boolean } {
  switch (intent.kind) {
    case 'story':
      return { stories: [intent.story], run: () => downloadStory(intent.story), batch: false };
    case 'section':
      return { stories: intent.stories, run: () => downloadSection(intent.stories, intent.scope), batch: true };
    case 'resume': {
      const stories = storiesForJobs((s) => s === 'paused' || s === 'queued');
      return { stories, run: resumeDownloads, batch: stories.length !== 1 };
    }
    case 'retry': {
      const stories = storiesForJobs((s, id) => s === 'failed' && (!intent.storyId || id === intent.storyId));
      return { stories, run: () => retryDownloads(intent.storyId), batch: !intent.storyId };
    }
  }
}

/** Start a download after checking it fits. Safe to call repeatedly (ignored while checking). */
export async function requestDownload(intent: DownloadIntent): Promise<void> {
  const store = useStoragePreflight.getState();
  if (store.checking || store.check) return;
  useStoragePreflight.setState({ checking: true });
  try {
    const { stories, run, batch } = plansFor(intent);
    const { manifest } = useDownloadsStore.getState();
    const plans = pendingPlans(stories.map((x) => storyPlan(x)), manifest);
    const estimate = estimateDownload(plans, manifest, audioSizeOf);
    if (estimate.clips === 0) {
      // Nothing new to fetch (all offline / no narration): let the manager report it.
      run();
      return;
    }
    // Read free space now, not earlier: it changes while the app is open.
    const free = await getFreeSpace();
    const verdict = evaluateSpace(estimate.bytes, free);
    if (verdict.kind === 'ok' || verdict.kind === 'unknown') {
      run();
      return;
    }
    if (verdict.kind === 'low') {
      if (useStoragePreflight.getState().lowShown) {
        run();
        return;
      }
      useStoragePreflight.setState({
        lowShown: true,
        check: {
          verdict: 'low',
          batch,
          storyTitle: batch ? undefined : stories[0]?.title.en,
          estimate,
          free: verdict.free,
          freeAfter: verdict.freeAfter,
          proceed: run,
        },
      });
      return;
    }
    let fit: StorageCheck['fit'];
    if (intent.kind === 'section') {
      const f = fitWithin(estimate.perStory, verdict.free);
      if (f.storyIds.length > 0) {
        fit = { stories: intent.stories.filter((s) => f.storyIds.includes(s.id)), bytes: f.bytes, scope: intent.scope };
      }
    }
    useStoragePreflight.setState({
      check: {
        verdict: 'insufficient',
        batch,
        storyTitle: batch ? undefined : stories[0]?.title.en,
        estimate,
        free: verdict.free,
        shortfall: verdict.shortfall,
        fit,
        proceed: run,
      },
    });
  } finally {
    useStoragePreflight.setState({ checking: false });
  }
}

/** "Download the stories that fit" from the insufficient-space modal. */
export function downloadWhatFits(): void {
  const fit = useStoragePreflight.getState().check?.fit;
  useStoragePreflight.setState({ check: null });
  if (fit) downloadSection(fit.stories, fit.scope);
}
