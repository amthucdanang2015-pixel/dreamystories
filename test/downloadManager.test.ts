/// <reference types="node" />
// Offline narration downloads: the plan of what a story needs, progress
// accounting for "Download all", entitlement (Premium expiry never locks
// downloaded audio), incomplete-audio handling, and the download manager's
// durability (atomic files, dedupe, pause/resume, retry, restart, removal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EMPTY_MANIFEST,
  batchProgress,
  clipKey,
  planStoryAudio,
  playbackSource,
  selectForBulk,
  storyDownloadStatus,
  storyOfflineState,
  type DownloadManifest,
  type PlannableStory,
} from '../src/services/downloads/audioPlan.ts';
import {
  DownloadManager,
  type DownloadFs,
  type DownloadStorage,
  type PersistedDownloads,
} from '../src/services/downloads/downloadManager.ts';
import { canAccessStory, canStreamOrDownload, isFreeStory } from '../src/constants/entitlements.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const CDN = 'https://res.cloudinary.com/dpmczirwo/video/upload/v1/demo';

/** A story with `pages × perPage` sentences; `missing` drops some recordings. */
function story(id: string, pages = 2, perPage = 2, missing: (sid: string, lang: 'en' | 'vi') => boolean = () => false): PlannableStory {
  return {
    id,
    languages: ['en', 'vi'],
    pages: Array.from({ length: pages }, (_, p) => ({
      sentences: Array.from({ length: perPage }, (_, s) => {
        const sid = `p0${p + 1}-s0${s + 1}`;
        const audio: Record<string, { uri: string }> = {};
        for (const lang of ['en', 'vi'] as const) {
          if (!missing(sid, lang)) audio[lang] = { uri: `${CDN}/${id}/${sid}-${lang}.mp3` };
        }
        return { id: sid, audio };
      }),
    })),
  };
}
const noAudio = (id: string): PlannableStory => ({ id, languages: ['en', 'vi'], pages: [{ sentences: [{ id: 'p01-s01' }] }] });

// ─── In-memory filesystem / storage ──────────────────────────

interface FakeFs extends DownloadFs {
  files: Map<string, number>;
  requests: string[];
  failUrls: Set<string>;
  /** When set, downloads wait until released (to test pause/abort). */
  gate: { hold: boolean; waiters: Array<() => void> };
}

function fakeFs(): FakeFs {
  const files = new Map<string, number>();
  const gate = { hold: false, waiters: [] as Array<() => void> };
  const self: FakeFs = {
    files,
    requests: [],
    failUrls: new Set(),
    gate,
    async download(url, file, { signal, onProgress }) {
      self.requests.push(url);
      if (gate.hold) {
        await new Promise<void>((resolve, reject) => {
          gate.waiters.push(resolve);
          signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        });
      }
      if (signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      if (self.failUrls.has(url)) throw new Error('Network request failed');
      onProgress(0.5);
      files.set(file, 1000);
      return 1000;
    },
    async move(from, to) {
      const n = files.get(from);
      if (n === undefined) throw new Error(`no ${from}`);
      files.delete(from);
      files.set(to, n);
    },
    async exists(f) {
      return files.has(f);
    },
    async remove(f) {
      files.delete(f);
    },
    async list() {
      return [...files.keys()];
    },
  };
  return self;
}

function memoryStorage(initial: PersistedDownloads | null = null): DownloadStorage & { state: PersistedDownloads | null } {
  const s = {
    state: initial,
    async load() {
      return s.state ? structuredClone(s.state) : null;
    },
    async save(state: PersistedDownloads) {
      s.state = structuredClone(state);
    },
  };
  return s;
}

/** Let queued promise chains run until the manager is idle. */
async function idle(m: DownloadManager) {
  for (let i = 0; i < 200; i++) {
    await new Promise((r) => setImmediate(r));
    const snap = m.getSnapshot();
    if (Object.keys(snap.inflight).length === 0 && !Object.values(snap.jobs).some((j) => j.status === 'downloading' || j.status === 'queued')) break;
  }
  await m.flush();
}

async function manager(opts: { fs?: FakeFs; storage?: ReturnType<typeof memoryStorage>; canDownload?: (id: string) => boolean } = {}) {
  const fs_ = opts.fs ?? fakeFs();
  const storage = opts.storage ?? memoryStorage();
  const m = new DownloadManager({
    fs: fs_,
    storage,
    canDownload: opts.canDownload ?? (() => true),
    concurrency: 2,
    retries: 1,
    progressThrottleMs: 0,
  });
  await m.init();
  return { m, fs: fs_, storage };
}

// ─── Plans: complete, missing and incomplete narration ───────

test('plan: a story with every recording is ready, keyed by stable ids', () => {
  const plan = planStoryAudio(story('a'));
  assert.equal(plan.availability, 'ready');
  assert.equal(plan.clips.length, 8);
  assert.equal(plan.clips[0].key, 'a/p01-s01/en');
  assert.equal(plan.missing, 0);
});

test('plan: no recordings at all → none; some missing → incomplete (never downloadable)', () => {
  assert.equal(planStoryAudio(noAudio('rabbit')).availability, 'none');
  const viOnly = planStoryAudio(story('vi-only', 2, 2, (_, lang) => lang === 'en'));
  assert.equal(viOnly.availability, 'incomplete');
  assert.equal(viOnly.missing, 4);
  assert.equal(storyOfflineState(viOnly, EMPTY_MANIFEST).complete, false);
});

test('plan: bundled module ids and non-https sources are not downloadable', () => {
  const s: PlannableStory = {
    id: 'b',
    languages: ['en', 'vi'],
    pages: [{ sentences: [{ id: 'p01-s01', audio: { en: 42, vi: { uri: 'http://insecure/x.mp3' } } }] }],
  };
  assert.equal(planStoryAudio(s).availability, 'none');
});

// ─── Bulk selection and progress accounting ──────────────────

test('Download all skips stories already offline, without narration, or locked', () => {
  const plans = [planStoryAudio(story('done')), planStoryAudio(story('todo')), planStoryAudio(noAudio('none')), planStoryAudio(story('premium'))];
  const manifest: DownloadManifest = structuredClone(EMPTY_MANIFEST);
  for (const c of plans[0].clips) {
    manifest.clips[c.key] = { storyId: 'done', sentenceId: c.sentenceId, lang: c.lang, file: 'f', bytes: 1, sourceUrl: c.url, downloadedAt: 0 };
  }
  const sel = selectForBulk(plans, manifest, (id) => id !== 'premium');
  assert.deepEqual(sel.toDownload.map((p) => p.storyId), ['todo']);
  assert.deepEqual(sel.alreadyOffline, ['done']);
  assert.deepEqual(sel.unavailable, ['none']);
  assert.deepEqual(sel.locked, ['premium']);
});

test('progress: "3 of 8 stories · 42%"-style counts by clips, never 100% before the end', () => {
  const ids = Array.from({ length: 8 }, (_, i) => `s${i}`);
  const jobs = Object.fromEntries(
    ids.map((id) => [id, { storyId: id, status: 'queued' as const, clips: planStoryAudio(story(id, 1, 1)).clips, failed: [] }])
  );
  const manifest: DownloadManifest = structuredClone(EMPTY_MANIFEST);
  // 3 stories fully done (2 clips each), one clip of a 4th done, one clip in flight at 40%.
  for (const id of ids.slice(0, 3)) {
    jobs[id].status = 'done' as never;
    for (const c of jobs[id].clips) manifest.clips[c.key] = { storyId: id, sentenceId: c.sentenceId, lang: c.lang, file: c.key, bytes: 1, sourceUrl: c.url, downloadedAt: 0 };
  }
  jobs.s3.status = 'downloading' as never;
  const c3 = jobs.s3.clips;
  manifest.clips[c3[0].key] = { storyId: 's3', sentenceId: c3[0].sentenceId, lang: c3[0].lang, file: 'x', bytes: 1, sourceUrl: '', downloadedAt: 0 };
  const batch = { id: 'b', scope: 'free' as const, storyIds: ids, unavailable: ['rabbit'], alreadyOffline: [], startedAt: 0 };
  const p = batchProgress(batch, jobs, manifest, { [c3[1].key]: 0.4 });
  assert.equal(p.storiesDone, 3);
  assert.equal(p.storiesTotal, 8, 'stories without narration are not part of the total');
  assert.equal(p.clipsTotal, 16);
  assert.equal(p.percent, Math.floor(((7 + 0.4) / 16) * 100));
  assert.equal(p.settled, false);
  assert.equal(p.current, 's3');

  // Everything but one clip done: still capped at 99 until really finished.
  const nearly = structuredClone(manifest);
  for (const id of ids) for (const c of jobs[id].clips) nearly.clips[c.key] = manifest.clips[c.key] ?? { storyId: id, sentenceId: c.sentenceId, lang: c.lang, file: c.key, bytes: 1, sourceUrl: '', downloadedAt: 0 };
  delete nearly.clips[jobs.s7.clips[1].key];
  assert.ok(batchProgress(batch, jobs, nearly, { [jobs.s7.clips[1].key]: 0.999 }).percent <= 99);
});

test('progress: locked stories are skipped (not failures) and a batch of only-unavailable stories settles', () => {
  const jobs = {
    a: { storyId: 'a', status: 'done' as const, clips: [], failed: [] },
    b: { storyId: 'b', status: 'locked' as const, clips: planStoryAudio(story('b', 1, 1)).clips, failed: [] },
  };
  const p = batchProgress({ id: 'x', scope: 'premium', storyIds: ['a', 'b'], unavailable: [], alreadyOffline: [], startedAt: 0 }, jobs, EMPTY_MANIFEST);
  assert.equal(p.storiesLocked, 1);
  assert.equal(p.storiesFailed, 0);
  assert.equal(p.storiesTotal, 1);
  assert.equal(p.settled, true);
});

// ─── Entitlement ─────────────────────────────────────────────

test('entitlement: premium stories need Premium to stream or download; free never do', () => {
  assert.ok(isFreeStory('chu-cuoi'));
  assert.equal(canStreamOrDownload('chu-cuoi', false), true);
  assert.equal(canStreamOrDownload('tam-cam', false), false);
  assert.equal(canStreamOrDownload('tam-cam', true), true);
});

test('entitlement: Premium expiry never locks a fully downloaded premium story', () => {
  assert.equal(canAccessStory('tam-cam', false), false);
  assert.equal(canAccessStory('tam-cam', false, true), true, 'downloaded → still opens');
  assert.equal(canAccessStory('tam-cam', true), true);
});

test('status: downloaded stays "downloaded" after Premium ends; not downloaded becomes "locked"', () => {
  const plan = planStoryAudio(story('tam-cam'));
  const full: DownloadManifest = structuredClone(EMPTY_MANIFEST);
  for (const c of plan.clips) full.clips[c.key] = { storyId: 'tam-cam', sentenceId: c.sentenceId, lang: c.lang, file: c.key, bytes: 1, sourceUrl: c.url, downloadedAt: 0 };
  assert.equal(storyDownloadStatus(plan, full, undefined, false), 'downloaded');
  assert.equal(storyDownloadStatus(plan, EMPTY_MANIFEST, undefined, false), 'locked');
  assert.equal(storyDownloadStatus(plan, EMPTY_MANIFEST, undefined, true), 'notDownloaded');
  assert.equal(storyDownloadStatus(planStoryAudio(noAudio('r')), EMPTY_MANIFEST, undefined, true), 'unavailable');
  assert.equal(storyDownloadStatus(planStoryAudio(story('v', 1, 1, (_, l) => l === 'en')), EMPTY_MANIFEST, undefined, true), 'incomplete');
});

test('playback: the downloaded file wins; streaming only when allowed', () => {
  const m: DownloadManifest = structuredClone(EMPTY_MANIFEST);
  m.clips[clipKey('tam-cam', 'p01-s01', 'en')] = { storyId: 'tam-cam', sentenceId: 'p01-s01', lang: 'en', file: 'local.mp3', bytes: 1, sourceUrl: '', downloadedAt: 0 };
  const toUri = (f: string) => `file:///docs/narration/${f}`;
  const remote = { uri: `${CDN}/x.mp3` };
  assert.deepEqual(playbackSource('tam-cam', 'p01-s01', 'en', remote, m, false, toUri), { uri: 'file:///docs/narration/local.mp3' });
  assert.deepEqual(playbackSource('tam-cam', 'p01-s01', 'vi', remote, m, true, toUri), remote);
  assert.equal(playbackSource('tam-cam', 'p01-s01', 'vi', remote, m, false, toUri), undefined);
});

// ─── Download manager ────────────────────────────────────────

test('manager: downloads every clip, renames .part atomically, marks the story offline only at the end', async () => {
  const { m, fs: f, storage } = await manager();
  const plan = planStoryAudio(story('a'));
  const snaps: boolean[] = [];
  m.subscribe((s) => snaps.push(storyOfflineState(plan, s.manifest).complete));
  m.downloadStory(plan);
  await idle(m);
  const snap = m.getSnapshot();
  assert.equal(storyOfflineState(plan, snap.manifest).complete, true);
  assert.equal(snap.jobs.a.status, 'done');
  assert.ok(snap.manifest.completedAt.a);
  assert.equal([...f.files.keys()].filter((k) => k.endsWith('.part')).length, 0);
  assert.equal(f.files.size, 8);
  // "complete" flips exactly once, after the last clip.
  assert.equal(snaps.indexOf(true), snaps.length - snaps.filter(Boolean).length);
  assert.equal(Object.keys(storage.state!.manifest.clips).length, 8, 'manifest persisted');
});

test('manager: no duplicate downloads (same story twice, overlapping sections)', async () => {
  const { m, fs: f } = await manager();
  f.gate.hold = true;
  const plan = planStoryAudio(story('a'));
  m.downloadStory(plan);
  m.downloadStory(plan);
  m.downloadSection([plan, planStoryAudio(story('b'))], 'free');
  f.gate.hold = false;
  f.gate.waiters.splice(0).forEach((w) => w());
  await idle(m);
  assert.equal(f.requests.length, new Set(f.requests).size, 'each clip requested once');
  assert.equal(f.requests.length, 16);
  assert.deepEqual(m.getSnapshot().order, ['a', 'b']);
});

test('manager: Download all only fetches what is missing', async () => {
  const { m, fs: f } = await manager();
  const a = planStoryAudio(story('a'));
  m.downloadStory(a);
  await idle(m);
  f.requests.length = 0;
  const sel = m.downloadSection([a, planStoryAudio(story('b')), planStoryAudio(noAudio('rabbit'))], 'free');
  await idle(m);
  assert.deepEqual(sel.alreadyOffline, ['a']);
  assert.deepEqual(sel.unavailable, ['rabbit']);
  assert.ok(f.requests.every((u) => u.includes('/b/')));
  const snap = m.getSnapshot();
  const p = batchProgress(snap.batch!, snap.jobs, snap.manifest);
  assert.equal(p.settled, true, 'an unavailable story never leaves progress stuck');
  assert.equal(p.percent, 100);
  assert.deepEqual(snap.batch!.unavailable, ['rabbit']);
});

test('manager: a failing clip is retried, then the story is "failed" with its other clips kept; Retry fetches only what is missing', async () => {
  const { m, fs: f } = await manager();
  const plan = planStoryAudio(story('a'));
  const bad = plan.clips[3].url;
  f.failUrls.add(bad);
  m.downloadStory(plan);
  await idle(m);
  let snap = m.getSnapshot();
  assert.equal(snap.jobs.a.status, 'failed');
  assert.equal(snap.jobs.a.error, 'network');
  assert.equal(f.requests.filter((u) => u === bad).length, 2, 'one automatic retry');
  assert.equal(storyOfflineState(plan, snap.manifest).done, 7);
  assert.equal(storyOfflineState(plan, snap.manifest).complete, false, 'never complete with a clip missing');
  assert.equal(batchProgress(snap.batch!, snap.jobs, snap.manifest).settled, true);

  f.failUrls.clear();
  f.requests.length = 0;
  m.retry('a');
  await idle(m);
  snap = m.getSnapshot();
  assert.deepEqual(f.requests, [bad]);
  assert.equal(snap.jobs.a.status, 'done');
});

test('manager: pause aborts in-flight clips without keeping partial files; resume finishes', async () => {
  const { m, fs: f } = await manager();
  f.gate.hold = true;
  const plan = planStoryAudio(story('a'));
  m.downloadStory(plan);
  await new Promise((r) => setImmediate(r));
  m.pause();
  await idle(m);
  let snap = m.getSnapshot();
  assert.equal(snap.paused, true);
  assert.equal(snap.jobs.a.status, 'paused');
  assert.equal(f.files.size, 0, 'no partial files left behind');
  f.gate.hold = false;
  m.resume();
  await idle(m);
  snap = m.getSnapshot();
  assert.equal(snap.jobs.a.status, 'done');
});

test('manager: after a restart unfinished work comes back paused and resumes from what is missing', async () => {
  const storage = memoryStorage();
  const f = fakeFs();
  const first = await manager({ fs: f, storage });
  const plan = planStoryAudio(story('a'));
  f.failUrls.add(plan.clips[5].url);
  f.failUrls.add(plan.clips[6].url);
  f.failUrls.add(plan.clips[7].url);
  // Simulate the app being killed mid-download: the saved queue says "downloading".
  first.m.downloadStory(plan);
  await idle(first.m);
  storage.state!.queue[0].status = 'downloading';
  storage.state!.queue[0].failed = [];
  // A half-written file from the killed process, and a manifest entry whose file vanished.
  f.files.set('ghost.mp3.part', 10);
  const lost = plan.clips[0];
  f.files.delete(storage.state!.manifest.clips[lost.key].file);

  f.failUrls.clear();
  f.requests.length = 0;
  const second = await manager({ fs: f, storage });
  let snap = second.m.getSnapshot();
  assert.equal(snap.paused, true);
  assert.equal(snap.jobs.a.status, 'paused');
  assert.ok(!f.files.has('ghost.mp3.part'), 'stray partial file removed');
  assert.equal(snap.manifest.clips[lost.key], undefined, 'missing file dropped from the manifest');
  assert.equal(f.requests.length, 0, 'nothing downloads behind the user’s back');

  second.m.resume();
  await idle(second.m);
  snap = second.m.getSnapshot();
  assert.equal(snap.jobs.a.status, 'done');
  assert.deepEqual(new Set(f.requests), new Set([lost.url, plan.clips[5].url, plan.clips[6].url, plan.clips[7].url]));
});

test('manager: Premium ending mid-batch locks unstarted premium stories but keeps downloaded files', async () => {
  let premium = true;
  const { m, fs: f } = await manager({ canDownload: (id) => isFreeStory(id) || premium });
  const done = planStoryAudio(story('tam-cam', 1, 1));
  m.downloadStory(done);
  await idle(m);
  f.gate.hold = true;
  m.downloadSection([planStoryAudio(story('so-dua')), planStoryAudio(story('chu-cuoi'))], 'premium');
  await new Promise((r) => setImmediate(r));
  premium = false;
  m.entitlementChanged();
  f.gate.hold = false;
  f.gate.waiters.splice(0).forEach((w) => w());
  await idle(m);
  const snap = m.getSnapshot();
  assert.equal(snap.jobs['so-dua'].status, 'locked');
  assert.equal(snap.jobs['chu-cuoi'].status, 'done', 'free stories keep downloading');
  assert.equal(storyOfflineState(done, snap.manifest).complete, true, 'downloaded premium audio is untouched');
  const p = batchProgress(snap.batch!, snap.jobs, snap.manifest);
  assert.equal(p.settled, true);
  assert.equal(p.storiesFailed, 0);
});

test('manager: refreshed catalogue URLs are used for queued clips; finished clips match by id, not URL', async () => {
  const { m, fs: f } = await manager();
  const plan = planStoryAudio(story('a', 1, 1));
  m.downloadStory(plan);
  await idle(m);
  // The catalogue moves every file to a new URL: still offline.
  const moved = { ...plan, clips: plan.clips.map((c) => ({ ...c, url: c.url.replace('/v1/', '/v2/') })) };
  assert.equal(storyOfflineState(moved, m.getSnapshot().manifest).complete, true);

  f.gate.hold = true;
  const b = planStoryAudio(story('b', 1, 1));
  m.downloadStory(b);
  m.pause();
  m.refreshPlans([{ ...b, clips: b.clips.map((c) => ({ ...c, url: c.url.replace('/v1/', '/v9/') })) }]);
  f.gate.hold = false;
  f.requests.length = 0;
  m.resume();
  await idle(m);
  assert.ok(f.requests.length > 0 && f.requests.every((u) => u.includes('/v9/')));
});

test('manager: cancel removes unfinished files; remove and removeAll free everything', async () => {
  const { m, fs: f } = await manager();
  const a = planStoryAudio(story('a'));
  m.downloadStory(a);
  await idle(m);
  f.failUrls.add(planStoryAudio(story('b')).clips[0].url);
  m.downloadStory(planStoryAudio(story('b')));
  await idle(m);
  assert.ok(storyOfflineState(planStoryAudio(story('b')), m.getSnapshot().manifest).partial);
  await m.cancel('b');
  assert.equal(storyOfflineState(planStoryAudio(story('b')), m.getSnapshot().manifest).done, 0);
  assert.equal(storyOfflineState(a, m.getSnapshot().manifest).complete, true, 'other stories untouched');
  await m.remove('a');
  assert.equal(f.files.size, 0);
  assert.equal(m.getSnapshot().manifest.completedAt.a, undefined);
  m.downloadStory(a);
  await idle(m);
  await m.removeAll();
  assert.equal(f.files.size, 0);
  assert.deepEqual(m.getSnapshot().manifest.clips, {});
});

test('manager: a full device pauses the queue and reports storage', async () => {
  const { m, fs: f } = await manager();
  const orig = f.download;
  f.download = async (url, file, o) => {
    if (url.includes('p01-s02')) throw new Error('No space left on device');
    return orig(url, file, o);
  };
  m.downloadSection([planStoryAudio(story('a')), planStoryAudio(story('b'))], 'free');
  await idle(m);
  const snap = m.getSnapshot();
  assert.equal(snap.paused, true);
  assert.ok(Object.values(snap.jobs).some((j) => j.error === 'storage'));
});

// ─── Real catalogue ──────────────────────────────────────────

test('premium catalogue: hosted URLs for every recording; EN-less originals are "incomplete", not downloadable', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/data/stories/premiumAudio.generated.ts'), 'utf8');
  const contentDir = path.join(ROOT, 'src/data/stories/content');
  const viOnly = new Set(['dom-dom-soi-duong', 'may-nho-lam-mua', 'ngoi-sao-be-ti', 'thuyen-giay-dam-sen']);
  for (const f of fs.readdirSync(contentDir).filter((x) => x.endsWith('.json'))) {
    const c = JSON.parse(fs.readFileSync(path.join(contentDir, f), 'utf8')) as { id: string; pages: Array<{ sentences: string[][] }> };
    const s: PlannableStory = {
      id: c.id,
      languages: ['en', 'vi'],
      pages: c.pages.map((p, pi) => ({
        sentences: p.sentences.map((_, si) => {
          const sid = `p${String(pi + 1).padStart(2, '0')}-s${String(si + 1).padStart(2, '0')}`;
          const block = new RegExp(`'${sid}': \\{([^}]*)\\}`).exec(src.slice(src.indexOf(`'${c.id}': {`)))?.[1] ?? '';
          const en = /en: '([^']+)'/.exec(block)?.[1];
          const vi = /vi: '([^']+)'/.exec(block)?.[1];
          return { id: sid, audio: { ...(en ? { en: { uri: en } } : null), ...(vi ? { vi: { uri: vi } } : null) } };
        }),
      })),
    };
    const plan = planStoryAudio(s);
    assert.equal(plan.availability, viOnly.has(c.id) ? 'incomplete' : 'ready', c.id);
    for (const clip of plan.clips) assert.ok(clip.url.includes(`/premium-stories/${c.id}/`), clip.url);
  }
});
