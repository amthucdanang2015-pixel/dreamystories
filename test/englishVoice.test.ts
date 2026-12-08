/// <reference types="node" />
// English voice selection: Kokoro is the default (new installs and saves from
// before the setting), the selected voice decides the English clip of each
// sentence, a missing Kokoro clip keeps the *same sentence's* original clip,
// Vietnamese is never touched, downloads of the two voices never mix, and a
// downloaded original clip covers a Kokoro clip that can't be played.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ENGLISH_VOICE,
  isKokoroUrl,
  kokoroLookup,
  normalizeEnglishVoice,
  sentenceForVoice,
  storyForVoice,
} from '../src/services/englishVoice.ts';
import { DEFAULT_PREFERENCES, type Sentence, type Story } from '../src/types/story.ts';
import {
  EMPTY_MANIFEST,
  clipKey,
  planStoryAudio,
  playbackSource,
  storyOfflineState,
  type DownloadManifest,
} from '../src/services/downloads/audioPlan.ts';
import { buildNarrationSequence, narrateItem, type ClipOutcome } from '../src/services/narrationSequence.ts';

const ORIG = (id: string) => `https://res.cloudinary.com/dpmczirwo/video/upload/v1/premium-stories/tam-cam/page-01-sentence-0${id}-en_abc123.mp3`;
const VI = (id: string) => `https://res.cloudinary.com/dpmczirwo/video/upload/v1/premium-stories/tam-cam/page-01-sentence-0${id}-vi_abc123.mp3`;
const KOKO = (id: string) => `https://res.cloudinary.com/newcloud/video/upload/v2/kokoro-en/tam-cam/page-01-sentence-0${id}-en.mp3`;

const sentence = (n: string): Sentence => ({
  id: `p01-s0${n}`,
  en: `English ${n}`,
  vi: `Tiếng Việt ${n}`,
  audio: { en: { uri: ORIG(n) }, vi: { uri: VI(n) } },
});

// Kokoro exists for s01 and s02 only.
const lookup = kokoroLookup({ 'tam-cam': { 'p01-s01': KOKO('1'), 'p01-s02': KOKO('2') } });

const story = (sentences: Sentence[]): Story =>
  ({ id: 'tam-cam', languages: ['en', 'vi'], pages: [{ id: 'page-01', image: '', sentences }] }) as unknown as Story;

test('Kokoro is the default English voice, also for saves made before the setting existed', () => {
  assert.equal(DEFAULT_ENGLISH_VOICE, 'kokoro');
  assert.equal(DEFAULT_PREFERENCES.englishVoice, 'kokoro');
  assert.equal(normalizeEnglishVoice(undefined), 'kokoro'); // existing user, no saved choice
  assert.equal(normalizeEnglishVoice('bogus'), 'kokoro');
  assert.equal(normalizeEnglishVoice('original'), 'original'); // an explicit choice is kept
  assert.equal(normalizeEnglishVoice('kokoro'), 'kokoro');
});

test('Kokoro voice: the sentence plays its own Kokoro clip; Vietnamese is unchanged', () => {
  const s = sentenceForVoice('tam-cam', sentence('1'), 'kokoro', lookup);
  assert.deepEqual(s.audio?.en, { uri: KOKO('1') });
  assert.deepEqual(s.audio?.vi, { uri: VI('1') });
  assert.equal(s.en, 'English 1');
});

test('Original voice: exactly the original clip (object identity kept)', () => {
  const orig = sentence('1');
  assert.equal(sentenceForVoice('tam-cam', orig, 'original', lookup), orig);
});

test('No Kokoro clip for a sentence: its own original clip, never another sentence', () => {
  const orig = sentence('3');
  const s = sentenceForVoice('tam-cam', orig, 'kokoro', lookup);
  assert.deepEqual(s.audio?.en, { uri: ORIG('3') });
  // A sentence with no recording at all stays unrecorded (TTS as before).
  const bare: Sentence = { id: 'p01-s04', en: 'x', vi: 'y' };
  assert.equal(sentenceForVoice('tam-cam', bare, 'kokoro', lookup).audio?.en, undefined);
});

test('Kokoro covers a sentence that has no original English clip', () => {
  const bare: Sentence = { id: 'p01-s02', en: 'x', vi: 'y', audio: { vi: { uri: VI('2') } } };
  const s = sentenceForVoice('tam-cam', bare, 'kokoro', lookup);
  assert.deepEqual(s.audio, { vi: { uri: VI('2') }, en: { uri: KOKO('2') } });
});

test('Only URLs under the kokoro-en folder are accepted as Kokoro clips', () => {
  assert.ok(isKokoroUrl(KOKO('1')));
  assert.ok(!isKokoroUrl(ORIG('1')));
  const wrong = kokoroLookup({ 'tam-cam': { 'p01-s01': ORIG('1') } });
  assert.equal(wrong('tam-cam', 'p01-s01'), null);
});

test('Downloads keep the two English voices apart', () => {
  const st = story([sentence('1'), sentence('3')]);
  const kokoroPlan = planStoryAudio(storyForVoice(st, 'kokoro', lookup));
  const keys = kokoroPlan.clips.map((c) => c.key).sort();
  assert.deepEqual(keys, ['tam-cam/p01-s01/en-kokoro', 'tam-cam/p01-s01/vi', 'tam-cam/p01-s03/en', 'tam-cam/p01-s03/vi']);
  const originalPlan = planStoryAudio(storyForVoice(st, 'original', lookup));
  assert.deepEqual(originalPlan.clips.map((c) => c.key).sort(), [
    'tam-cam/p01-s01/en',
    'tam-cam/p01-s01/vi',
    'tam-cam/p01-s03/en',
    'tam-cam/p01-s03/vi',
  ]);
  // A story downloaded in the original voice is not "complete" for Kokoro.
  const manifest: DownloadManifest = { ...EMPTY_MANIFEST, clips: {}, completedAt: {} };
  for (const c of originalPlan.clips)
    manifest.clips[c.key] = { storyId: c.storyId, sentenceId: c.sentenceId, lang: c.lang, file: c.key, bytes: 1, sourceUrl: c.url, downloadedAt: 0 };
  assert.equal(storyOfflineState(originalPlan, manifest).complete, true);
  assert.equal(storyOfflineState(kokoroPlan, manifest).complete, false);
});

test('playbackSource never plays the other voice’s downloaded file', () => {
  const manifest: DownloadManifest = {
    ...EMPTY_MANIFEST,
    clips: {
      [clipKey('tam-cam', 'p01-s01', 'en')]: {
        storyId: 'tam-cam', sentenceId: 'p01-s01', lang: 'en', file: 'orig.mp3', bytes: 1, sourceUrl: ORIG('1'), downloadedAt: 0,
      },
    },
    completedAt: {},
  };
  const toUri = (f: string) => `file:///${f}`;
  // Kokoro URL: the original download does not count; it streams.
  assert.deepEqual(playbackSource('tam-cam', 'p01-s01', 'en', { uri: KOKO('1') }, manifest, true, toUri), { uri: KOKO('1') });
  // Original URL: the downloaded original plays.
  assert.deepEqual(playbackSource('tam-cam', 'p01-s01', 'en', { uri: ORIG('1') }, manifest, true, toUri), { uri: 'file:///orig.mp3' });
  // Kokoro downloaded: plays from the device.
  manifest.clips[clipKey('tam-cam', 'p01-s01', 'en', 'kokoro')] = {
    storyId: 'tam-cam', sentenceId: 'p01-s01', lang: 'en', voice: 'kokoro', file: 'k.mp3', bytes: 1, sourceUrl: KOKO('1'), downloadedAt: 0,
  };
  assert.deepEqual(playbackSource('tam-cam', 'p01-s01', 'en', { uri: KOKO('1') }, manifest, false, toUri), { uri: 'file:///k.mp3' });
});

test('A Kokoro clip that fails (offline) plays the downloaded original of the same sentence', async () => {
  const s: Sentence = { ...sentence('1'), audio: { en: { uri: KOKO('1') }, vi: { uri: VI('1') }, enFallback: { uri: 'file:///orig.mp3' } } };
  const [en, vi] = buildNarrationSequence([s], 'en', 'bilingual_parallel');
  assert.deepEqual(en.fallbackAudio, { uri: 'file:///orig.mp3' });
  assert.equal(vi.fallbackAudio, undefined); // Vietnamese has no voice fallback
  const played: string[] = [];
  const outcomes: ClipOutcome[] = [{ result: 'failed', reason: 'network', progress: 0 }, { result: 'finished' }];
  const r = await narrateItem(en, 1, { storyId: 'tam-cam', pageIndex: 0 }, {
    playClip: async (src) => {
      played.push((src as { uri: string }).uri);
      return outcomes.shift()!;
    },
    speak: async () => {
      played.push('tts');
    },
    isCurrent: () => true,
    report: () => {},
    fallbackToSpeech: false,
  });
  assert.equal(r, 'clip');
  assert.deepEqual(played, [KOKO('1'), 'file:///orig.mp3']);
});
