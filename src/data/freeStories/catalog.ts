// ============================================================
// Free story catalogue (served from Cloudinary)
//
// The free shelf is not bundled. One JSON file in Cloudinary
// (FREE_STORIES_CATALOG_URL, src/constants/freeStories.ts) holds every free
// story's text, metadata, art palette and the exact Secure URLs of its
// narration MP3s and cover. src/store/freeStoriesStore.ts fetches it, caches
// it for offline use and turns it into Story objects here.
//
// Pure (type-only imports) so it is unit-tested with `node --test`.
// Build/upload the catalogue: see docs/FREE_STORIES.md.
// ============================================================

import type { BilingualText, Sentence, Story, StoryArtDirection, StoryPalette } from '../../types/story';
import { exactAudioUrl } from '../../utils/onlineAudioUrl.ts';

export const FREE_CATALOG_SCHEMA_VERSION = 1;

/** Shape of one story in catalog.json (written by scripts/free-stories.mjs). */
export interface FreeCatalogStory {
  id: string;
  title: BilingualText;
  description: BilingualText;
  theme?: BilingualText;
  category: string;
  ageRange: string;
  duration: string;
  estimatedDurationSec?: number | null;
  /** Full art direction, or just a palette (former online stories). */
  artDirection?: Partial<StoryArtDirection> & { palette?: StoryPalette };
  /** Illustration key: '<id>/cover' (vector scene) or an SVG registry key. */
  coverImage: string;
  /** Exact https URL of a cover picture, when the story has one. */
  coverUrl?: string;
  pages: Array<{
    image: string;
    sentences: Array<{ en: string; vi: string; audioUrl?: { en?: string; vi?: string } }>;
  }>;
}

export interface FreeCatalog {
  schemaVersion: number;
  updatedAt?: string;
  stories: FreeCatalogStory[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isBilingual = (v: unknown): v is BilingualText =>
  !!v && typeof v === 'object' && isText((v as BilingualText).en) && isText((v as BilingualText).vi);

/** Throws a short, loggable reason when the payload isn't a usable catalogue. */
export function parseFreeCatalog(json: unknown): FreeCatalog {
  if (!json || typeof json !== 'object') throw new Error('catalog: not an object');
  const c = json as FreeCatalog;
  if (c.schemaVersion !== FREE_CATALOG_SCHEMA_VERSION) {
    throw new Error(`catalog: unsupported schemaVersion ${String(c.schemaVersion)}`);
  }
  if (!Array.isArray(c.stories)) throw new Error('catalog: stories missing');
  const seen = new Set<string>();
  const stories = c.stories.filter((s) => {
    // One broken entry must not take the whole shelf down: skip it.
    const ok =
      !!s &&
      /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id ?? '') &&
      !seen.has(s.id) &&
      isBilingual(s.title) &&
      isBilingual(s.description) &&
      isText(s.coverImage) &&
      Array.isArray(s.pages) &&
      s.pages.length > 0 &&
      s.pages.every(
        (p) =>
          isText(p?.image) &&
          Array.isArray(p.sentences) &&
          p.sentences.every((x) => isText(x?.en) && isText(x?.vi))
      );
    if (ok) seen.add(s.id);
    return ok;
  });
  return { schemaVersion: c.schemaVersion, updatedAt: c.updatedAt, stories };
}

function sentenceAudio(urls?: { en?: string; vi?: string }): Sentence['audio'] {
  const en = exactAudioUrl(urls?.en);
  const vi = exactAudioUrl(urls?.vi);
  if (!en && !vi) return undefined;
  return { ...(en ? { en: { uri: en } } : null), ...(vi ? { vi: { uri: vi } } : null) };
}

function artOf(a: FreeCatalogStory['artDirection']): StoryArtDirection | undefined {
  if (!a?.palette) return undefined;
  return {
    mood: a.mood ?? '',
    setting: a.setting ?? '',
    light: a.light ?? '',
    motifs: a.motifs ?? [],
    avoid: a.avoid ?? [],
    palette: a.palette,
  };
}

/**
 * Catalogue entry → Story. Ids, illustration keys and sentence ids are the
 * ones the bundled build used, so saved reading progress still matches.
 * Stories with recorded narration stream it (`online`); a story without any
 * recording (Little Rabbit) is read with on-device TTS as before.
 */
export function toStory(s: FreeCatalogStory): Story {
  const pages = s.pages.map((page, pi) => ({
    id: `page-${pad(pi + 1)}`,
    image: page.image,
    sentences: page.sentences.map((x, si) => ({
      id: `p${pad(pi + 1)}-s${pad(si + 1)}`,
      en: x.en,
      vi: x.vi,
      audio: sentenceAudio(x.audioUrl),
    })),
  }));
  const sentences = pages.flatMap((p) => p.sentences);
  const recorded = sentences.some((x) => x.audio);
  // Streamed clips never fall back to TTS (playbackController), so narration
  // is offered only when every sentence has a URL in both languages.
  const audioReady = sentences.every((x) => !!x.audio?.en && !!x.audio?.vi);
  const coverUrl = exactAudioUrl(s.coverUrl);
  return {
    id: s.id,
    title: s.title,
    description: s.description,
    theme: s.theme,
    coverImage: s.coverImage,
    coverImageSource: coverUrl ? { uri: coverUrl } : undefined,
    duration: s.duration,
    ageRange: s.ageRange,
    category: s.category,
    languages: ['en', 'vi'],
    art: artOf(s.artDirection),
    online: recorded
      ? {
          requiresInternet: true,
          audioReady,
          hostProblem: audioReady ? undefined : 'missing',
          estimatedDurationSec: s.estimatedDurationSec ?? null,
        }
      : undefined,
    pages,
  };
}

/** Catalogue → Stories, in the order `order` lists ids (unknown ids last). */
export function storiesFromCatalog(catalog: FreeCatalog, order: readonly string[] = []): Story[] {
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return catalog.stories
    .map(toStory)
    .sort((a, b) => rank(a.id) - rank(b.id));
}
