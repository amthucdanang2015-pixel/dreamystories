// ============================================================
// Download manager — durable, resumable narration downloads.
//
//   • One queue of stories; a few clips download at a time.
//   • A clip is written to "<file>.part" and renamed only once complete,
//     so a crash or kill never leaves a truncated MP3 that looks finished.
//   • The manifest (what is on the device) is saved after every clip.
//     A story counts as offline only when *every* clip it needs is in it.
//   • The queue is saved too. After a restart, unfinished work comes back
//     paused (nothing downloads behind the user's back) and continues
//     from the clips it still lacks.
//   • Duplicates are impossible: a story is queued once, a clip already on
//     the device or in flight is never requested again.
//   • Entitlement is checked when a story starts, so a subscription that
//     ends mid-batch never starts new Premium downloads. Files already on
//     the device are never removed because of it.
//
// No React Native imports: the filesystem and storage are injected
// (src/services/downloads/expoDownloadAdapter.ts in the app, fakes in tests).
// ============================================================

import {
  EMPTY_MANIFEST,
  clipFileName,
  selectForBulk,
  storyOfflineState,
  type BulkSelection,
  type ClipRef,
  type DownloadBatch,
  type DownloadManifest,
  type StoryAudioPlan,
  type StoryJob,
} from './audioPlan.ts';

export interface DownloadFs {
  /** Download `url` into `file` (a name inside the downloads directory). Resolves with its size in bytes. */
  download(url: string, file: string, opts: { signal: AbortSignal; onProgress: (fraction: number) => void }): Promise<number>;
  /** Atomically rename `from` to `to` (overwriting `to`). */
  move(from: string, to: string): Promise<void>;
  exists(file: string): Promise<boolean>;
  remove(file: string): Promise<void>;
  /** Every file name in the downloads directory. */
  list(): Promise<string[]>;
}

export interface PersistedDownloads {
  version: 1;
  manifest: DownloadManifest;
  queue: StoryJob[];
  paused: boolean;
  batch: DownloadBatch | null;
}

export interface DownloadStorage {
  load(): Promise<PersistedDownloads | null>;
  save(state: PersistedDownloads): Promise<void>;
}

export interface DownloadManagerDeps {
  fs: DownloadFs;
  storage: DownloadStorage;
  /** May this story be downloaded right now (free, or an active Premium subscription)? */
  canDownload: (storyId: string) => boolean;
  /** Clips downloading at the same time. */
  concurrency?: number;
  /** Extra attempts per clip before it counts as failed. */
  retries?: number;
  now?: () => number;
  /** Minimum ms between progress-only notifications. */
  progressThrottleMs?: number;
  /** Coalesce state saves within this window. */
  persistDebounceMs?: number;
}

export interface DownloadSnapshot {
  ready: boolean;
  manifest: DownloadManifest;
  jobs: Record<string, StoryJob>;
  /** Queue order. */
  order: string[];
  paused: boolean;
  batch: DownloadBatch | null;
  /** In-flight clip key → 0..1. */
  inflight: Record<string, number>;
}

export type DownloadEvent =
  | { type: 'story-done'; storyId: string }
  | { type: 'story-failed'; storyId: string }
  | { type: 'batch-settled'; batch: DownloadBatch };

const isAbort = (e: unknown) =>
  !!e && typeof e === 'object' && ((e as { name?: string }).name === 'AbortError' || /abort|cancel/i.test(String((e as Error).message)));

const isStorageFull = (e: unknown) => /space|full|ENOSPC|quota/i.test(String((e as Error)?.message ?? e));
const isServerError = (e: unknown) => /\b(4\d\d|5\d\d)\b|HTTP/i.test(String((e as Error)?.message ?? e));

export class DownloadManager {
  private deps: Required<Omit<DownloadManagerDeps, 'fs' | 'storage' | 'canDownload'>> &
    Pick<DownloadManagerDeps, 'fs' | 'storage' | 'canDownload'>;
  private manifest: DownloadManifest = structuredClone(EMPTY_MANIFEST);
  private jobs: Record<string, StoryJob> = {};
  private order: string[] = [];
  private paused = false;
  private batch: DownloadBatch | null = null;
  private inflight: Record<string, number> = {};
  private controllers = new Map<string, AbortController>();
  private attempts: Record<string, number> = {};
  private ready = false;
  private listeners = new Set<(s: DownloadSnapshot) => void>();
  private eventListeners = new Set<(e: DownloadEvent) => void>();
  private snapshot: DownloadSnapshot;
  private lastProgressEmit = 0;
  private progressTimer: ReturnType<typeof setTimeout> | null = null;
  private saveChain: Promise<void> = Promise.resolve();
  private batchCounter = 0;

  constructor(deps: DownloadManagerDeps) {
    this.deps = { concurrency: 3, retries: 1, now: Date.now, progressThrottleMs: 250, persistDebounceMs: 600, ...deps };
    this.snapshot = this.buildSnapshot();
  }

  // ─── Lifecycle ─────────────────────────────────────────────

  /** Load saved state and reconcile it with the files on disk. Safe to call once at launch. */
  async init(): Promise<void> {
    if (this.ready) return;
    let saved: PersistedDownloads | null = null;
    try {
      saved = await this.deps.storage.load();
    } catch {
      saved = null;
    }
    if (saved && saved.version === 1) {
      this.manifest = saved.manifest ?? structuredClone(EMPTY_MANIFEST);
      this.manifest.completedAt ??= {};
      this.batch = saved.batch ?? null;
      for (const job of saved.queue ?? []) {
        // Work interrupted by the app closing comes back paused.
        const status = job.status === 'downloading' || job.status === 'queued' ? 'paused' : job.status;
        this.jobs[job.storyId] = { ...job, status, failed: job.failed ?? [] };
        this.order.push(job.storyId);
      }
      this.paused = saved.paused || this.order.some((id) => this.jobs[id].status === 'paused');
    }
    await this.reconcile();
    this.ready = true;
    this.persist();
    this.emit();
  }

  /** Drop manifest entries whose file is gone; delete partial and orphaned files. */
  private async reconcile(): Promise<void> {
    let files: string[] = [];
    try {
      files = await this.deps.fs.list();
    } catch {
      return; // Directory unreadable: keep the manifest as is.
    }
    const onDisk = new Set(files);
    const known = new Set<string>();
    for (const [key, clip] of Object.entries(this.manifest.clips)) {
      if (onDisk.has(clip.file)) known.add(clip.file);
      else delete this.manifest.clips[key];
    }
    for (const f of files) {
      if (!known.has(f)) await this.deps.fs.remove(f).catch(() => {});
    }
    // A story whose files vanished is no longer complete.
    for (const storyId of Object.keys(this.manifest.completedAt)) {
      const job = this.jobs[storyId];
      const has = Object.values(this.manifest.clips).some((c) => c.storyId === storyId);
      if (!has && !job) delete this.manifest.completedAt[storyId];
    }
  }

  subscribe(listener: (s: DownloadSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onEvent(listener: (e: DownloadEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  getSnapshot(): DownloadSnapshot {
    return this.snapshot;
  }

  // ─── Commands ──────────────────────────────────────────────

  /** Download one story (missing clips only). */
  downloadStory(plan: StoryAudioPlan): BulkSelection {
    return this.enqueue([plan], 'story');
  }

  /**
   * "Download all" for a section: skips stories already offline and stories
   * with no downloadable narration, and downloads only what is missing.
   */
  downloadSection(plans: StoryAudioPlan[], scope: 'free' | 'premium'): BulkSelection {
    return this.enqueue(plans, scope);
  }

  private enqueue(plans: StoryAudioPlan[], scope: DownloadBatch['scope']): BulkSelection {
    const sel = selectForBulk(plans, this.manifest, this.deps.canDownload);
    const added: string[] = [];
    for (const plan of sel.toDownload) {
      const existing = this.jobs[plan.storyId];
      if (existing && existing.status !== 'done' && existing.status !== 'locked') {
        // Already queued: refresh its URLs (catalogue may have changed) and wake it up.
        existing.clips = plan.clips;
        if (existing.status === 'failed' || existing.status === 'paused') existing.status = 'queued';
        existing.failed = [];
        added.push(plan.storyId);
        continue;
      }
      this.jobs[plan.storyId] = { storyId: plan.storyId, status: 'queued', clips: plan.clips, failed: [] };
      if (!this.order.includes(plan.storyId)) this.order.push(plan.storyId);
      added.push(plan.storyId);
    }

    if (added.length || sel.unavailable.length) {
      const live = this.batch && !this.isBatchSettled(this.batch);
      if (live && this.batch) {
        // One surface for everything in flight: extend the running batch.
        for (const id of added) if (!this.batch.storyIds.includes(id)) this.batch.storyIds.push(id);
        if (this.batch.scope !== scope) this.batch.scope = this.batch.scope === 'story' && scope === 'story' ? 'story' : scope;
        for (const id of sel.unavailable) if (!this.batch.unavailable.includes(id)) this.batch.unavailable.push(id);
      } else if (added.length) {
        this.batch = {
          id: `b${this.deps.now()}-${++this.batchCounter}`,
          scope,
          storyIds: added,
          unavailable: sel.unavailable,
          alreadyOffline: sel.alreadyOffline,
          startedAt: this.deps.now(),
        };
      }
    }
    if (added.length) this.paused = false;
    this.persist();
    this.emit();
    this.pump();
    return sel;
  }

  /** Re-point queued jobs at the current catalogue URLs (stable keys are unchanged). */
  refreshPlans(plans: StoryAudioPlan[]): void {
    let changed = false;
    for (const plan of plans) {
      const job = this.jobs[plan.storyId];
      if (!job || job.status === 'done') continue;
      if (plan.availability !== 'ready') continue;
      job.clips = plan.clips;
      changed = true;
    }
    if (changed) this.persist();
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    for (const job of Object.values(this.jobs)) {
      if (job.status === 'queued' || job.status === 'downloading') job.status = 'paused';
    }
    for (const c of this.controllers.values()) c.abort();
    this.persist();
    this.emit();
  }

  resume(): void {
    this.paused = false;
    for (const job of Object.values(this.jobs)) {
      if (job.status === 'paused') {
        // Entitlement may have changed while paused.
        job.status = this.deps.canDownload(job.storyId) ? 'queued' : 'locked';
      }
    }
    this.persist();
    this.emit();
    this.pump();
  }

  /** Retry failed stories (or one). Only clips still missing are requested. */
  retry(storyId?: string): void {
    for (const job of Object.values(this.jobs)) {
      if (storyId && job.storyId !== storyId) continue;
      if (job.status !== 'failed') continue;
      job.status = this.deps.canDownload(job.storyId) ? 'queued' : 'locked';
      job.failed = [];
      delete job.error;
      for (const c of job.clips) delete this.attempts[c.key];
      if (this.batch && !this.batch.storyIds.includes(job.storyId)) this.batch.storyIds.push(job.storyId);
    }
    this.paused = false;
    this.persist();
    this.emit();
    this.pump();
  }

  /**
   * Stop downloading (one story, or everything in the queue). Clips of a
   * story that was not finished are deleted, so nothing half-downloaded
   * lingers; stories already offline are untouched.
   */
  async cancel(storyId?: string): Promise<void> {
    const ids = storyId ? [storyId] : [...this.order];
    for (const id of ids) {
      const job = this.jobs[id];
      if (!job || job.status === 'done') continue;
      for (const c of job.clips) this.controllers.get(c.key)?.abort();
      delete this.jobs[id];
      this.order = this.order.filter((x) => x !== id);
      if (!storyOfflineState({ storyId: id, availability: 'ready', clips: job.clips, missing: 0 }, this.manifest).complete) {
        await this.deleteClipsOf(id);
      }
    }
    if (!storyId) this.batch = null;
    else if (this.batch) {
      this.batch.storyIds = this.batch.storyIds.filter((x) => x !== storyId);
      if (this.batch.storyIds.length === 0) this.batch = null;
    }
    if (!this.order.some((id) => this.jobs[id] && this.jobs[id].status !== 'done')) this.paused = false;
    this.persist();
    this.emit();
  }

  /** Delete a story's downloaded audio. */
  async remove(storyId: string): Promise<void> {
    const job = this.jobs[storyId];
    if (job) {
      for (const c of job.clips) this.controllers.get(c.key)?.abort();
      delete this.jobs[storyId];
      this.order = this.order.filter((x) => x !== storyId);
      if (this.batch) {
        this.batch.storyIds = this.batch.storyIds.filter((x) => x !== storyId);
        if (this.batch.storyIds.length === 0) this.batch = null;
      }
    }
    await this.deleteClipsOf(storyId);
    this.persist();
    this.emit();
  }

  async removeAll(): Promise<void> {
    for (const c of this.controllers.values()) c.abort();
    this.jobs = {};
    this.order = [];
    this.batch = null;
    this.paused = false;
    const files = Object.values(this.manifest.clips).map((c) => c.file);
    this.manifest = structuredClone(EMPTY_MANIFEST);
    for (const f of files) await this.deps.fs.remove(f).catch(() => {});
    // Leftovers (.part files) too.
    for (const f of await this.deps.fs.list().catch(() => [] as string[])) await this.deps.fs.remove(f).catch(() => {});
    this.persist();
    this.emit();
  }

  /** Hide a settled batch (the bottom surface's Done / close). */
  dismissBatch(): void {
    if (this.batch && !this.isBatchSettled(this.batch)) return;
    this.batch = null;
    // Finished jobs are no longer needed; failed ones stay retryable from the story.
    for (const id of [...this.order]) {
      const job = this.jobs[id];
      if (job && (job.status === 'done' || job.status === 'locked')) {
        delete this.jobs[id];
        this.order = this.order.filter((x) => x !== id);
      }
    }
    this.persist();
    this.emit();
  }

  /** Entitlement changed (e.g. Premium ended): stop starting locked stories. Downloads already on the device stay. */
  entitlementChanged(): void {
    let changed = false;
    for (const job of Object.values(this.jobs)) {
      if ((job.status === 'queued' || job.status === 'paused') && !this.deps.canDownload(job.storyId)) {
        job.status = 'locked';
        changed = true;
      }
      if (job.status === 'downloading' && !this.deps.canDownload(job.storyId)) {
        for (const c of job.clips) this.controllers.get(c.key)?.abort();
        job.status = 'locked';
        changed = true;
      }
    }
    if (changed) {
      this.persist();
      this.emit();
      this.maybeSettle();
    }
  }

  // ─── Engine ────────────────────────────────────────────────

  private pump(): void {
    if (!this.ready || this.paused) return;
    while (this.controllers.size < this.deps.concurrency) {
      const next = this.nextClip();
      if (!next) break;
      this.startClip(next.job, next.clip);
    }
    this.maybeSettle();
  }

  private nextClip(): { job: StoryJob; clip: ClipRef } | null {
    for (const id of this.order) {
      const job = this.jobs[id];
      if (!job || (job.status !== 'queued' && job.status !== 'downloading')) continue;
      if (job.status === 'queued') {
        if (!this.deps.canDownload(id)) {
          job.status = 'locked';
          this.emit();
          continue;
        }
        job.status = 'downloading';
      }
      for (const clip of job.clips) {
        if (this.manifest.clips[clip.key]) continue;
        if (this.controllers.has(clip.key)) continue;
        if (job.failed.includes(clip.key)) continue;
        return { job, clip };
      }
      // Nothing left to start for this story; it settles when its in-flight clips finish.
      this.settleJob(job);
    }
    return null;
  }

  private startClip(job: StoryJob, clip: ClipRef): void {
    const controller = new AbortController();
    this.controllers.set(clip.key, controller);
    this.inflight[clip.key] = 0;
    const file = clipFileName(clip.key);
    const part = `${file}.part`;
    this.emit();

    (async () => {
      try {
        const bytes = await this.deps.fs.download(clip.url, part, {
          signal: controller.signal,
          onProgress: (f) => {
            this.inflight[clip.key] = f;
            this.emitProgress();
          },
        });
        if (controller.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        if (!(bytes > 0)) throw new Error('empty file');
        await this.deps.fs.move(part, file);
        // The job may have been cancelled/removed while finishing.
        if (this.jobs[job.storyId] !== job) {
          await this.deps.fs.remove(file).catch(() => {});
          return;
        }
        this.manifest.clips[clip.key] = {
          storyId: clip.storyId,
          sentenceId: clip.sentenceId,
          lang: clip.lang,
          ...(clip.voice ? { voice: clip.voice } : null),
          file,
          bytes,
          sourceUrl: clip.url,
          downloadedAt: this.deps.now(),
        };
      } catch (e) {
        await this.deps.fs.remove(part).catch(() => {});
        if (isAbort(e) || controller.signal.aborted) return;
        const n = (this.attempts[clip.key] ?? 0) + 1;
        this.attempts[clip.key] = n;
        if (n > this.deps.retries && this.jobs[job.storyId] === job) {
          job.failed.push(clip.key);
          job.error = isStorageFull(e) ? 'storage' : isServerError(e) ? 'server' : 'network';
          if (job.error === 'storage') {
            // The device is full: everything else would fail the same way.
            this.pause();
          }
        }
      } finally {
        this.controllers.delete(clip.key);
        delete this.inflight[clip.key];
        if (this.jobs[job.storyId] === job) this.settleJob(job);
        this.persist();
        this.emit();
        this.pump();
      }
    })();
  }

  /** A story with nothing left to start and nothing in flight is done or failed. */
  private settleJob(job: StoryJob): void {
    if (job.status !== 'downloading') return;
    const pending = job.clips.some(
      (c) => !this.manifest.clips[c.key] && !job.failed.includes(c.key)
    );
    const flying = job.clips.some((c) => this.controllers.has(c.key));
    if (pending || flying) return;
    if (job.failed.length === 0) {
      job.status = 'done';
      this.manifest.completedAt[job.storyId] = this.deps.now();
      this.fire({ type: 'story-done', storyId: job.storyId });
    } else {
      job.status = 'failed';
      this.fire({ type: 'story-failed', storyId: job.storyId });
    }
  }

  private isBatchSettled(batch: DownloadBatch): boolean {
    return batch.storyIds.every((id) => {
      const s = this.jobs[id]?.status;
      return !s || s === 'done' || s === 'failed' || s === 'locked';
    });
  }

  private settledBatchId: string | null = null;
  private maybeSettle(): void {
    const b = this.batch;
    if (!b || this.settledBatchId === b.id || !this.isBatchSettled(b)) return;
    if (this.controllers.size > 0) return;
    this.settledBatchId = b.id;
    this.fire({ type: 'batch-settled', batch: b });
  }

  private async deleteClipsOf(storyId: string): Promise<void> {
    for (const [key, clip] of Object.entries(this.manifest.clips)) {
      if (clip.storyId !== storyId) continue;
      delete this.manifest.clips[key];
      await this.deps.fs.remove(clip.file).catch(() => {});
    }
    delete this.manifest.completedAt[storyId];
  }

  // ─── State out ─────────────────────────────────────────────

  private buildSnapshot(): DownloadSnapshot {
    return {
      ready: this.ready,
      manifest: { ...this.manifest, clips: { ...this.manifest.clips }, completedAt: { ...this.manifest.completedAt } },
      jobs: Object.fromEntries(Object.entries(this.jobs).map(([k, j]) => [k, { ...j, failed: [...j.failed] }])),
      order: [...this.order],
      paused: this.paused,
      batch: this.batch ? { ...this.batch, storyIds: [...this.batch.storyIds] } : null,
      inflight: { ...this.inflight },
    };
  }

  private emit(): void {
    if (this.progressTimer) {
      clearTimeout(this.progressTimer);
      this.progressTimer = null;
    }
    this.lastProgressEmit = this.deps.now();
    this.snapshot = this.buildSnapshot();
    for (const l of this.listeners) l(this.snapshot);
  }

  private emitProgress(): void {
    const wait = this.deps.progressThrottleMs - (this.deps.now() - this.lastProgressEmit);
    if (wait <= 0) this.emit();
    else if (!this.progressTimer) this.progressTimer = setTimeout(() => this.emit(), wait);
  }

  private fire(e: DownloadEvent): void {
    for (const l of this.eventListeners) l(e);
  }

  /**
   * Save soon (coalesced): a bulk download finishes many small clips per
   * second, and serialising the whole queue each time would starve the UI.
   * Losing the last moment of work in a crash is safe: reconcile() deletes
   * files the manifest doesn't know, and they are downloaded again.
   */
  private persist(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistNow();
    }, this.deps.persistDebounceMs);
  }

  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  private persistNow(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const state: PersistedDownloads = {
      version: 1,
      manifest: this.manifest,
      queue: this.order.map((id) => this.jobs[id]).filter(Boolean),
      paused: this.paused,
      batch: this.batch,
    };
    const json = structuredClone(state);
    // Serialise writes so an older state never lands after a newer one.
    this.saveChain = this.saveChain.then(() => this.deps.storage.save(json)).catch(() => {});
  }

  /** Write pending state now (app going to the background, tests). */
  flush(): Promise<void> {
    if (this.persistTimer) this.persistNow();
    return this.saveChain;
  }
}
