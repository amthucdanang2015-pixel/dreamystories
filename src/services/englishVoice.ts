// ============================================================
// English voice selection: Kokoro AI voice (default) or the original
// English recordings. The one place that decides which English clip a
// sentence uses; Vietnamese audio is never touched here.
//
//   kokoro   → the Kokoro clip of the same sentence (kokoroAudio.generated.ts).
//              A sentence without one keeps its original English clip
//              (same words, other voice), never another sentence's audio.
//   original → exactly the pre-Kokoro behaviour: the original clip, or
//              on-device TTS when the sentence has no recording.
//
// Pure (no React Native imports) so it is unit-tested with `node --test`.
// ============================================================

import type { AudioAssetSource, Sentence, Story } from '../types/story';
import { KOKORO_EN_AUDIO_URLS } from '../data/kokoroAudio.generated.ts';
import { exactAudioUrl } from '../utils/onlineAudioUrl.ts';

export type EnglishVoice = 'kokoro' | 'original';
export const ENGLISH_VOICES: readonly EnglishVoice[] = ['kokoro', 'original'];
export const DEFAULT_ENGLISH_VOICE: EnglishVoice = 'kokoro';

export const isEnglishVoice = (v: unknown): v is EnglishVoice => v === 'kokoro' || v === 'original';

/** A saved preference as a voice: missing (saves from before this setting) or invalid → Kokoro. */
export const normalizeEnglishVoice = (v: unknown): EnglishVoice => (isEnglishVoice(v) ? v : DEFAULT_ENGLISH_VOICE);

/** Kokoro clips are hosted under this folder, whichever Cloudinary account serves them. */
export const KOKORO_FOLDER = 'kokoro-en';

/** True for a Kokoro clip URL (used to keep downloaded Kokoro and original clips apart). */
export function isKokoroUrl(url: unknown): boolean {
  return typeof url === 'string' && url.includes(`/${KOKORO_FOLDER}/`);
}

export type KokoroLookup = (storyId: string, sentenceId: string) => string | null;

export function kokoroLookup(map: Record<string, Record<string, string>>): KokoroLookup {
  return (storyId, sentenceId) => {
    const url = exactAudioUrl(map[storyId]?.[sentenceId]);
    return url && isKokoroUrl(url) ? url : null;
  };
}

/** Kokoro URL of a sentence from the generated table, or null. */
export const kokoroEnglishUrl: KokoroLookup = kokoroLookup(KOKORO_EN_AUDIO_URLS);

/**
 * The English audio of one sentence for a voice. `kokoroFallback` is true when
 * Kokoro was asked for but the sentence has no Kokoro clip (its original clip,
 * if any, is used instead).
 */
export function englishSource(
  voice: EnglishVoice,
  storyId: string,
  sentenceId: string,
  original: AudioAssetSource | undefined,
  lookup: KokoroLookup = kokoroEnglishUrl
): { source: AudioAssetSource | undefined; kokoroFallback: boolean } {
  if (voice !== 'kokoro') return { source: original, kokoroFallback: false };
  const url = lookup(storyId, sentenceId);
  return url ? { source: { uri: url }, kokoroFallback: false } : { source: original, kokoroFallback: true };
}

/** A sentence with its English audio set for the voice (Vietnamese unchanged). */
export function sentenceForVoice(
  storyId: string,
  s: Sentence,
  voice: EnglishVoice,
  lookup: KokoroLookup = kokoroEnglishUrl
): Sentence {
  if (voice !== 'kokoro') return s;
  const { source } = englishSource(voice, storyId, s.id, s.audio?.en, lookup);
  if (source === s.audio?.en) return s;
  return { ...s, audio: { ...s.audio, en: source } };
}

const storyCache = new WeakMap<Story, Story>();

/** The story as narrated with the Kokoro voice (memoised per Story object); `original` returns it unchanged. */
export function storyForVoice(story: Story, voice: EnglishVoice, lookup: KokoroLookup = kokoroEnglishUrl): Story {
  if (voice !== 'kokoro') return story;
  const useCache = lookup === kokoroEnglishUrl;
  const hit = useCache ? storyCache.get(story) : undefined;
  if (hit) return hit;
  let changed = false;
  const pages = story.pages.map((p) => {
    const sentences = p.sentences.map((s) => {
      const v = sentenceForVoice(story.id, s, voice, lookup);
      if (v !== s) changed = true;
      return v;
    });
    return { ...p, sentences };
  });
  const out = changed ? { ...story, pages } : story;
  if (useCache) storyCache.set(story, out);
  return out;
}
