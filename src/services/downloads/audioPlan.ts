// ============================================================
// Offline narration: what a story needs, what is on the device,
// and how far a download batch has got.
//
// Every narration clip is identified by stable ids, never by its URL:
//   "<storyId>/<sentenceId>/<lang>"   e.g. "tam-cam/p01-s02/vi"
//   "<storyId>/<sentenceId>/en-kokoro" for a Kokoro English clip, so the
//   original and Kokoro English voices are downloaded and played apart.
// Sentence ids come from the page/sentence position and never change
// (src/data/stories/index.ts, src/data/freeStories/catalog.ts), so a
// refreshed catalogue or a re-uploaded file with a new URL keeps
// matching the files already downloaded.
//
// Pure (type-only imports) so it is unit-tested with `node --test`.
// ============================================================

import type { Language } from '../../types/story';
import { isKokoroUrl } from '../englishVoice.ts';

/** The parts of a Story this module reads (keeps tests light). */
export interface PlannableStory {
  id: string;
  languages: Language[];
  pages: Array<{
    sentences: Array<{ id: string; audio?: { en?: unknown; vi?: unknown } }>;
  }>;
}

export interface ClipRef {
  key: string;
  storyId: string;
  sentenceId: string;
  lang: Language;
  /** 'kokoro' for a Kokoro English clip; absent for the original voice. */
  voice?: ClipVoice;
  /** Exact remote URL from the catalogue (https). */
  url: string;
}

/** Which English voice a clip is: Kokoro, or (undefined) the original recording. */
export type ClipVoice = 'kokoro';

/** The voice of a clip from its language and remote URL. */
export function clipVoice(lang: Language, url: string | null | undefined): ClipVoice | undefined {
  return lang === 'en' && isKokoroUrl(url) ? 'kokoro' : undefined;
}

/**
 * ready       → every sentence has a recording in every story language
 * none        → no recordings at all (read with on-device voices)
 * incomplete  → some recordings exist, some are missing
 * Only `ready` stories can be downloaded: a story is never "offline"
 * while part of its narration would still need the internet.
 */
export type AudioAvailability = 'ready' | 'none' | 'incomplete';

export interface StoryAudioPlan {
  storyId: string;
  availability: AudioAvailability;
  /** Remote clips (all of them when ready; the existing ones otherwise). */
  clips: ClipRef[];
  /** Sentence × language slots with no recording. */
  missing: number;
}

export const clipKey = (storyId: string, sentenceId: string, lang: Language, voice?: ClipVoice) =>
  `${storyId}/${sentenceId}/${lang}${voice ? `-${voice}` : ''}`;

/** File name on disk for a clip (flat, filesystem-safe, stable). */
export const clipFileName = (key: string) => `${key.replace(/[^a-z0-9-]+/gi, '__')}.mp3`;

/** A streamable https URL from an audio source ({ uri }), else null. Bundled modules (numbers) are not downloadable. */
export function remoteUri(source: unknown): string | null {
  if (!source || typeof source !== 'object') return null;
  const uri = (source as { uri?: unknown }).uri;
  return typeof uri === 'string' && /^https:\/\/[^\s]+$/.test(uri) ? uri : null;
}

export function planStoryAudio(story: PlannableStory): StoryAudioPlan {
  const clips: ClipRef[] = [];
  let missing = 0;
  const langs = story.languages.length ? story.languages : (['en', 'vi'] as Language[]);
  for (const page of story.pages) {
    for (const s of page.sentences) {
      for (const lang of langs) {
        const url = remoteUri(s.audio?.[lang]);
        if (url) {
          const voice = clipVoice(lang, url);
          clips.push({
            key: clipKey(story.id, s.id, lang, voice),
            storyId: story.id,
            sentenceId: s.id,
            lang,
            ...(voice ? { voice } : null),
            url,
          });
        }
        else missing++;
      }
    }
  }
  const availability: AudioAvailability = clips.length === 0 ? 'none' : missing > 0 ? 'incomplete' : 'ready';
  return { storyId: story.id, availability, clips, missing };
}

// ─── What is on the device ───────────────────────────────────

export interface DownloadedClip {
  storyId: string;
  sentenceId: string;
  lang: Language;
  /** 'kokoro' for a Kokoro English clip; absent for the original voice. */
  voice?: ClipVoice;
  /** File name inside the downloads directory. */
  file: string;
  bytes: number;
  /** URL it was downloaded from (informational; matching uses the key). */
  sourceUrl: string;
  downloadedAt: number;
}

export interface DownloadManifest {
  version: 1;
  clips: Record<string, DownloadedClip>;
  /** When each story became fully available offline. */
  completedAt: Record<string, number>;
}

export const EMPTY_MANIFEST: DownloadManifest = { version: 1, clips: {}, completedAt: {} };

export interface StoryOfflineState {
  done: number;
  total: number;
  bytes: number;
  /** Every required clip is on the device. Never true for incomplete/none stories. */
  complete: boolean;
  /** Some clips are on the device, but not all. */
  partial: boolean;
}

export function storyOfflineState(plan: StoryAudioPlan, manifest: DownloadManifest): StoryOfflineState {
  let done = 0;
  let bytes = 0;
  for (const c of plan.clips) {
    const d = manifest.clips[c.key];
    if (d) {
      done++;
      bytes += d.bytes;
    }
  }
  const total = plan.clips.length;
  const complete = plan.availability === 'ready' && total > 0 && done === total;
  return { done, total, bytes, complete, partial: done > 0 && !complete };
}

/** Local file name for a clip, when it is on the device. */
export function localClipFile(
  manifest: DownloadManifest,
  storyId: string,
  sentenceId: string,
  lang: Language,
  voice?: ClipVoice
) {
  return manifest.clips[clipKey(storyId, sentenceId, lang, voice)]?.file ?? null;
}

/** Bytes per story (every clip on the device, whatever the current catalogue says). */
export function storageByStory(manifest: DownloadManifest): Record<string, { bytes: number; clips: number }> {
  const out: Record<string, { bytes: number; clips: number }> = {};
  for (const c of Object.values(manifest.clips)) {
    const s = (out[c.storyId] ??= { bytes: 0, clips: 0 });
    s.bytes += c.bytes;
    s.clips += 1;
  }
  return out;
}

export function totalStorage(manifest: DownloadManifest): number {
  let n = 0;
  for (const c of Object.values(manifest.clips)) n += c.bytes;
  return n;
}

// ─── Bulk "Download all" ─────────────────────────────────────

export interface BulkSelection {
  /** Will be downloaded (missing clips only). */
  toDownload: StoryAudioPlan[];
  /** Already fully on the device. */
  alreadyOffline: string[];
  /** No (complete) narration to download. Not a failure. */
  unavailable: string[];
  /** Needs an active Premium subscription for a new download. */
  locked: string[];
}

export function selectForBulk(
  plans: StoryAudioPlan[],
  manifest: DownloadManifest,
  canDownload: (storyId: string) => boolean
): BulkSelection {
  const sel: BulkSelection = { toDownload: [], alreadyOffline: [], unavailable: [], locked: [] };
  for (const plan of plans) {
    if (plan.availability !== 'ready') sel.unavailable.push(plan.storyId);
    else if (storyOfflineState(plan, manifest).complete) sel.alreadyOffline.push(plan.storyId);
    else if (!canDownload(plan.storyId)) sel.locked.push(plan.storyId);
    else sel.toDownload.push(plan);
  }
  return sel;
}

// ─── Progress accounting ─────────────────────────────────────

export type JobStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'done'
  /** Some clips failed after retries; finished ones are kept. */
  | 'failed'
  /** Premium ended before this story started; nothing new is downloaded. */
  | 'locked';

export interface StoryJob {
  storyId: string;
  status: JobStatus;
  /** Every clip the story needs (URLs refreshed from the catalogue when it changes). */
  clips: ClipRef[];
  /** Clips that failed in the last run. */
  failed: string[];
  /** Why it failed (last error). */
  error?: 'network' | 'storage' | 'server';
}

export interface DownloadBatch {
  id: string;
  /** 'story' for a single story, or the section that started it. */
  scope: 'story' | 'free' | 'premium';
  storyIds: string[];
  /** Skipped because they have no downloadable narration (shown, not counted). */
  unavailable: string[];
  /** Skipped because they were already offline. */
  alreadyOffline: string[];
  startedAt: number;
}

export interface BatchProgress {
  storiesTotal: number;
  storiesDone: number;
  storiesFailed: number;
  storiesLocked: number;
  clipsTotal: number;
  clipsDone: number;
  /** 0..100, by clips (partially transferred clips count by their bytes). */
  percent: number;
  /** Nothing left to do (every story done, failed or locked). */
  settled: boolean;
  /** Story being downloaded now, if any. */
  current: string | null;
}

const FINAL: JobStatus[] = ['done', 'failed', 'locked'];

export function batchProgress(
  batch: DownloadBatch,
  jobs: Record<string, StoryJob>,
  manifest: DownloadManifest,
  /** In-flight clip → 0..1 transferred. */
  inflight: Record<string, number> = {}
): BatchProgress {
  let storiesDone = 0;
  let storiesFailed = 0;
  let storiesLocked = 0;
  let clipsTotal = 0;
  let clipsDone = 0;
  let partial = 0;
  let current: string | null = null;
  let counted = 0;
  for (const id of batch.storyIds) {
    const job = jobs[id];
    if (!job) continue; // cancelled: no longer part of the batch
    counted++;
    if (job.status === 'locked') {
      // Not attempted: not a failure, and not part of the percentage.
      storiesLocked++;
      continue;
    }
    if (job.status === 'done') storiesDone++;
    if (job.status === 'failed') storiesFailed++;
    if (job.status === 'downloading' && current === null) current = id;
    for (const c of job.clips) {
      clipsTotal++;
      if (manifest.clips[c.key]) clipsDone++;
      else if (inflight[c.key] !== undefined) partial += Math.max(0, Math.min(1, inflight[c.key]));
    }
  }
  const percent = clipsTotal === 0 ? 100 : Math.floor(((clipsDone + partial) / clipsTotal) * 100);
  const settled = batch.storyIds.every((id) => !jobs[id] || FINAL.includes(jobs[id].status));
  return {
    storiesTotal: counted - storiesLocked,
    storiesDone,
    storiesFailed,
    storiesLocked,
    clipsTotal,
    clipsDone,
    // Never show 100 % before the last clip is really on the device.
    percent: settled || clipsDone === clipsTotal ? percent : Math.min(percent, 99),
    settled,
    current,
  };
}

/** One story's own progress (0..1), for its row and its download button. */
export function jobFraction(job: StoryJob, manifest: DownloadManifest, inflight: Record<string, number> = {}): number {
  if (job.clips.length === 0) return 0;
  let n = 0;
  for (const c of job.clips) {
    if (manifest.clips[c.key]) n += 1;
    else if (inflight[c.key] !== undefined) n += Math.max(0, Math.min(1, inflight[c.key]));
  }
  return n / job.clips.length;
}

// ─── What a story's download control shows ───────────────────

export type StoryDownloadStatus =
  /** Nothing to download: no recordings at all. */
  | 'unavailable'
  /** Some narration is missing, so it can't be fully offline. */
  | 'incomplete'
  /** Premium story, no active subscription, not on the device. */
  | 'locked'
  | 'notDownloaded'
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'failed'
  /** Every clip is on the device. */
  | 'downloaded';

export function storyDownloadStatus(
  plan: StoryAudioPlan,
  manifest: DownloadManifest,
  job: StoryJob | undefined,
  canDownload: boolean
): StoryDownloadStatus {
  if (plan.availability === 'none') return 'unavailable';
  if (plan.availability === 'incomplete') return 'incomplete';
  // Already on the device: available offline whatever the subscription says.
  if (storyOfflineState(plan, manifest).complete) return 'downloaded';
  if (job) {
    if (job.status === 'queued') return 'queued';
    if (job.status === 'downloading') return 'downloading';
    if (job.status === 'paused') return 'paused';
    if (job.status === 'failed') return 'failed';
  }
  return canDownload ? 'notDownloaded' : 'locked';
}

// ─── Playback source per clip ────────────────────────────────

/**
 * The audio to play for one sentence and language:
 *   1. the downloaded file, when it is on the device (works offline, and
 *      after a Premium subscription ends);
 *   2. otherwise the hosted URL, only when streaming is allowed;
 *   3. otherwise nothing (the caller reads it with on-device voices or
 *      reports it).
 */
export function playbackSource(
  storyId: string,
  sentenceId: string,
  lang: Language,
  remote: unknown,
  manifest: DownloadManifest,
  allowStream: boolean,
  toUri: (file: string) => string
): { uri: string } | undefined {
  const url = remoteUri(remote);
  // The downloaded copy of the same voice (a Kokoro URL never matches an original-voice file).
  const file = localClipFile(manifest, storyId, sentenceId, lang, clipVoice(lang, url));
  if (file) return { uri: toUri(file) };
  return url && allowStream ? { uri: url } : undefined;
}
