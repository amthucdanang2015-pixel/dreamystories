// ============================================================
// Storage preflight — "will this download fit?", decided before anything
// is written.
//
//   size     only the clips not yet on the device; exact bytes when known
//            (generated size tables), else a conservative per-clip estimate
//   buffer   max(10 %, 25 MB): clips are written as .part then renamed, so
//            peak use equals the final size; the buffer covers the manifest,
//            temporary files and the headroom iOS needs to keep running
//   verdict  insufficient → free < size + buffer          (block, explain)
//            low          → fits, but < 1 GB would remain  (warn, let go)
//            ok           → no modal at all
//            unknown      → free space couldn't be read: proceed; the
//                           manager still pauses safely on "device full"
//
// Pure (type-only imports) so it is unit-tested with `node --test`.
// ============================================================

import { storyOfflineState, type DownloadManifest, type StoryAudioPlan } from './audioPlan.ts';

/** Decimal units, like iOS Settings › iPhone Storage. */
export const MB = 1_000_000;
export const GB = 1_000_000_000;

/** Below this much free space after a download, say so (once per session). */
export const LOW_SPACE_THRESHOLD = 1 * GB;
/** Bytes assumed for a clip whose size isn't known (≈ 90th percentile of real clips). */
export const FALLBACK_CLIP_BYTES = 90_000;
export const BUFFER_MIN = 25 * MB;
export const BUFFER_RATIO = 0.1;

export interface DownloadEstimate {
  /** Bytes still to download. */
  bytes: number;
  /** Clips still to download. */
  clips: number;
  /** Clips whose size was estimated, not known. */
  estimatedClips: number;
  /** Per story (same order as the input), for "download what fits". */
  perStory: Array<{ storyId: string; bytes: number }>;
}

export function estimateDownload(
  plans: StoryAudioPlan[],
  manifest: DownloadManifest,
  sizeOf: (url: string) => number | undefined,
  fallbackClipBytes = FALLBACK_CLIP_BYTES
): DownloadEstimate {
  let bytes = 0;
  let clips = 0;
  let estimatedClips = 0;
  const perStory: DownloadEstimate['perStory'] = [];
  for (const plan of plans) {
    let storyBytes = 0;
    for (const c of plan.clips) {
      if (manifest.clips[c.key]) continue; // already on the device
      const known = sizeOf(c.url);
      if (!(typeof known === 'number' && known > 0)) estimatedClips++;
      storyBytes += typeof known === 'number' && known > 0 ? known : fallbackClipBytes;
      clips++;
    }
    bytes += storyBytes;
    perStory.push({ storyId: plan.storyId, bytes: storyBytes });
  }
  return { bytes, clips, estimatedClips, perStory };
}

export const bufferFor = (bytes: number) => Math.max(BUFFER_MIN, Math.ceil(bytes * BUFFER_RATIO));

export type SpaceVerdict =
  | { kind: 'ok'; required: number; free: number; freeAfter: number }
  | { kind: 'low'; required: number; free: number; freeAfter: number }
  | { kind: 'insufficient'; required: number; free: number; shortfall: number }
  | { kind: 'unknown'; required: number };

/**
 * Compare a download (bytes) with free space. `free` is null when it can't be
 * read (web, platform error): the download goes ahead and the manager's
 * "device full" handling is the safety net.
 */
export function evaluateSpace(bytes: number, free: number | null, lowThreshold = LOW_SPACE_THRESHOLD): SpaceVerdict {
  const required = bytes + bufferFor(bytes);
  if (free === null || !Number.isFinite(free) || free < 0) return { kind: 'unknown', required };
  if (free < required) return { kind: 'insufficient', required, free, shortfall: required - free };
  const freeAfter = free - bytes;
  return freeAfter < lowThreshold ? { kind: 'low', required, free, freeAfter } : { kind: 'ok', required, free, freeAfter };
}

/**
 * "Download what fits": stories in shelf order, each included if it still
 * fits (first-fit, so one big story doesn't stop smaller ones after it).
 * The buffer is reserved once from the free space.
 */
export function fitWithin(perStory: DownloadEstimate['perStory'], free: number): { storyIds: string[]; bytes: number } {
  let room = free - BUFFER_MIN;
  const storyIds: string[] = [];
  let bytes = 0;
  for (const s of perStory) {
    if (s.bytes === 0) continue;
    // Keep 10 % of each story as headroom, matching bufferFor().
    const need = Math.ceil(s.bytes * (1 + BUFFER_RATIO));
    if (need <= room) {
      storyIds.push(s.storyId);
      bytes += s.bytes;
      room -= need;
    }
  }
  return { storyIds, bytes };
}

/** Plans of stories that would actually download (complete narration, not yet offline). */
export function pendingPlans(plans: StoryAudioPlan[], manifest: DownloadManifest): StoryAudioPlan[] {
  return plans.filter((p) => p.availability === 'ready' && !storyOfflineState(p, manifest).complete);
}
