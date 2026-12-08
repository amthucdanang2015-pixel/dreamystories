/// <reference types="node" />
// Storage preflight: download size (only what's missing; exact vs estimated),
// buffer, the insufficient / low (< 1 GB) / ok verdicts, "download what fits"
// for Download all, and that the generated size tables cover every clip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EMPTY_MANIFEST, planStoryAudio, type DownloadManifest, type PlannableStory } from '../src/services/downloads/audioPlan.ts';
import {
  BUFFER_MIN,
  FALLBACK_CLIP_BYTES,
  GB,
  MB,
  bufferFor,
  estimateDownload,
  evaluateSpace,
  fitWithin,
  pendingPlans,
} from '../src/services/downloads/storagePreflight.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const url = (id: string, sid: string, lang: string) => `https://cdn.example/${id}/${sid}-${lang}.mp3`;

function story(id: string, sentences = 2, missingEn = false): PlannableStory {
  return {
    id,
    languages: ['en', 'vi'],
    pages: [
      {
        sentences: Array.from({ length: sentences }, (_, i) => {
          const sid = `p01-s0${i + 1}`;
          return { id: sid, audio: { ...(missingEn ? {} : { en: { uri: url(id, sid, 'en') } }), vi: { uri: url(id, sid, 'vi') } } };
        }),
      },
    ],
  };
}

test('estimate: exact sizes where known, conservative fallback otherwise, already-downloaded clips excluded', () => {
  const plan = planStoryAudio(story('a'));
  const sizes: Record<string, number> = { [plan.clips[0].url]: 50_000, [plan.clips[1].url]: 60_000 };
  const manifest: DownloadManifest = structuredClone(EMPTY_MANIFEST);
  const done = plan.clips[2];
  manifest.clips[done.key] = { storyId: 'a', sentenceId: done.sentenceId, lang: done.lang, file: 'x', bytes: 1, sourceUrl: done.url, downloadedAt: 0 };
  const e = estimateDownload([plan], manifest, (u) => sizes[u]);
  assert.equal(e.clips, 3, 'one clip is already on the device');
  assert.equal(e.estimatedClips, 1);
  assert.equal(e.bytes, 50_000 + 60_000 + FALLBACK_CLIP_BYTES);
  assert.deepEqual(e.perStory, [{ storyId: 'a', bytes: e.bytes }]);
});

test('buffer: at least 25 MB, 10 % for big batches', () => {
  assert.equal(bufferFor(1 * MB), BUFFER_MIN);
  assert.equal(bufferFor(500 * MB), 50 * MB);
});

test('verdict: insufficient when free < size + buffer, with the shortfall to show', () => {
  const v = evaluateSpace(40 * MB, 50 * MB);
  assert.equal(v.kind, 'insufficient');
  if (v.kind !== 'insufficient') return;
  assert.equal(v.required, 40 * MB + BUFFER_MIN);
  assert.equal(v.shortfall, 15 * MB);
});

test('verdict: low (warn, do not block) when < 1 GB would remain; ok when space is healthy', () => {
  const low = evaluateSpace(40 * MB, 800 * MB);
  assert.equal(low.kind, 'low');
  if (low.kind === 'low') assert.equal(low.freeAfter, 760 * MB);
  // Free is above 1 GB now but the download pushes it below: still a heads-up.
  assert.equal(evaluateSpace(40 * MB, 1.02 * GB).kind, 'low');
  assert.equal(evaluateSpace(40 * MB, 5 * GB).kind, 'ok');
});

test('verdict: unknown free space never blocks (the manager still pauses on "device full")', () => {
  assert.equal(evaluateSpace(40 * MB, null).kind, 'unknown');
  assert.equal(evaluateSpace(40 * MB, Number.NaN).kind, 'unknown');
});

test('download what fits: first-fit in shelf order, buffer reserved, empty stories skipped', () => {
  const per = [
    { storyId: 'big', bytes: 30 * MB },
    { storyId: 'a', bytes: 2 * MB },
    { storyId: 'done', bytes: 0 },
    { storyId: 'b', bytes: 3 * MB },
  ];
  const f = fitWithin(per, BUFFER_MIN + 6 * MB);
  assert.deepEqual(f.storyIds, ['a', 'b'], 'the big story is skipped; smaller ones after it still fit');
  assert.equal(f.bytes, 5 * MB);
  assert.deepEqual(fitWithin(per, BUFFER_MIN).storyIds, []);
});

test('pending plans: Download all counts only stories that would download', () => {
  const ready = planStoryAudio(story('ready'));
  const incomplete = planStoryAudio(story('vi-only', 2, true));
  const offline = planStoryAudio(story('offline', 1));
  const manifest: DownloadManifest = structuredClone(EMPTY_MANIFEST);
  for (const c of offline.clips) manifest.clips[c.key] = { storyId: 'offline', sentenceId: c.sentenceId, lang: c.lang, file: c.key, bytes: 1, sourceUrl: c.url, downloadedAt: 0 };
  assert.deepEqual(pendingPlans([ready, incomplete, offline], manifest).map((p) => p.storyId), ['ready']);
});

test('size tables: every hosted narration URL has an exact size', () => {
  const premium = fs.readFileSync(path.join(ROOT, 'src/data/stories/premiumAudio.generated.ts'), 'utf8');
  const urls = new Set([...premium.matchAll(/(?:en|vi): '(https:[^']+)'/g)].map((m) => m[1]));
  const sized = new Set([...premium.matchAll(/^  '(https:[^']+)': (\d+),$/gm)].map((m) => m[1]));
  assert.equal(urls.size, 510);
  assert.deepEqual([...urls].filter((u) => !sized.has(u)), []);
  const free = fs.readFileSync(path.join(ROOT, 'src/data/freeStories/audioSizes.generated.ts'), 'utf8');
  const freeSizes = [...free.matchAll(/^  '(https:[^']+)': (\d+),$/gm)];
  assert.ok(freeSizes.length >= 580);
  assert.ok(freeSizes.every((m) => Number(m[2]) > 1000 && Number(m[2]) < 1_000_000));
});
