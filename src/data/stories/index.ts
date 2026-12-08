// ============================================================
// Story catalogue
//
// Bundled (premium) stories: bilingual text lives in ./content/*.json (also
// read by the asset scripts) and illustrations come from the generated
// static-require registry ./storyAssets.generated.ts, so reading works
// offline. Narration is hosted on Cloudinary (./premiumAudio.generated.ts):
// streamed with Premium, or played from the device once downloaded.
// Regenerate: node scripts/story-assets.mjs, node scripts/premium-audio.mjs
//
// Free stories are NOT bundled: they are fetched from Cloudinary at runtime
// (src/store/freeStoriesStore.ts, docs/FREE_STORIES.md). getStoryById and the
// image lookup resolve both kinds, so Story Detail and the reader open either.
// ============================================================

import { ImageSourcePropType } from 'react-native';
import { BilingualText, Sentence, Story, StoryArtDirection, StoryPalette } from '../../types/story';
import { STORY_ASSETS } from './storyAssets.generated';
import { PREMIUM_AUDIO_URLS } from './premiumAudio.generated';
import { exactAudioUrl } from '../../utils/onlineAudioUrl';
import { useFreeStoriesStore } from '../../store/freeStoriesStore';

import tamCam from './content/tam-cam.json';
import banhChungBanhGiay from './content/banh-chung-banh-giay.json';
import sonTinhThuyTinh from './content/son-tinh-thuy-tinh.json';
import thanhGiong from './content/thanh-giong.json';
import maiAnTiem from './content/mai-an-tiem.json';
import hoGuom from './content/ho-guom.json';
import cocKienTroi from './content/coc-kien-troi.json';
import tichChu from './content/tich-chu.json';
import soDua from './content/so-dua.json';
import suTichTrauCau from './content/su-tich-trau-cau.json';
import nangTienOc from './content/nang-tien-oc.json';
import ruaVaTho from './content/rua-va-tho.json';
import suTuVaChuot from './content/su-tu-va-chuot.json';
import quaVaBinhNuoc from './content/qua-va-binh-nuoc.json';
import domDomSoiDuong from './content/dom-dom-soi-duong.json';
import mayNhoLamMua from './content/may-nho-lam-mua.json';
import thuyenGiayDamSen from './content/thuyen-giay-dam-sen.json';
import ngoiSaoBeTi from './content/ngoi-sao-be-ti.json';

interface StoryContent {
  id: string;
  title: BilingualText;
  description: BilingualText;
  theme: BilingualText;
  category: string;
  ageRange: string;
  duration: string;
  artDirection?: StoryArtDirection;
  pages: Array<{ sentences: string[][] }>;
}

const pad = (n: number) => String(n).padStart(2, '0');

function sentenceAudio(storyId: string, sentenceId: string): Sentence['audio'] {
  const urls = PREMIUM_AUDIO_URLS[storyId]?.[sentenceId];
  const en = exactAudioUrl(urls?.en);
  const vi = exactAudioUrl(urls?.vi);
  if (!en && !vi) return undefined;
  return { ...(en ? { en: { uri: en } } : null), ...(vi ? { vi: { uri: vi } } : null) };
}

function buildStory(content: StoryContent): Story {
  const assets = STORY_ASSETS[content.id];
  const pages = content.pages.map((page, pi) => {
    const pageAssets = assets?.pages[pi];
    return {
      id: `page-${pad(pi + 1)}`,
      image: `${content.id}/page-${pad(pi + 1)}`,
      imageSource: pageAssets?.image,
      sentences: page.sentences.map(([en, vi], si) => {
        const id = `p${pad(pi + 1)}-s${pad(si + 1)}`;
        return { id, en, vi, audio: sentenceAudio(content.id, id) };
      }),
    };
  });
  const sentences = pages.flatMap((p) => p.sentences);
  const recorded = sentences.some((x) => x.audio);
  const audioReady = sentences.every((x) => !!x.audio?.en && !!x.audio?.vi);
  return {
    id: content.id,
    title: content.title,
    description: content.description,
    theme: content.theme,
    coverImage: `${content.id}/cover`,
    coverImageSource: assets?.cover,
    duration: content.duration,
    ageRange: content.ageRange,
    category: content.category,
    languages: ['en', 'vi'],
    art: content.artDirection,
    // Hosted narration: needs the internet until downloaded. Sentences with
    // no recording yet keep using on-device voices, as when bundled.
    online: recorded
      ? { requiresInternet: true, audioReady, hostProblem: audioReady ? undefined : 'missing', ttsForMissing: true }
      : undefined,
    pages,
  };
}

export const FOLK_TALES: Story[] = [
  tamCam,
  banhChungBanhGiay,
  sonTinhThuyTinh,
  thanhGiong,
  maiAnTiem,
  hoGuom,
  cocKienTroi,
  tichChu,
  soDua,
  suTichTrauCau,
  nangTienOc,
  ruaVaTho,
  suTuVaChuot,
  quaVaBinhNuoc,
].map((c) => buildStory(c as StoryContent));

/** Original StoryMoon bedtime stories (Vietnamese-first, English companion text). */
export const ORIGINAL_STORIES: Story[] = [
  domDomSoiDuong,
  mayNhoLamMua,
  thuyenGiayDamSen,
  ngoiSaoBeTi,
].map((c) => buildStory(c as StoryContent));

/** Every story whose text ships inside the app: the premium shelf. */
export const BUNDLED_STORIES: Story[] = [...FOLK_TALES, ...ORIGINAL_STORIES];

/** Illustration lookup by key ('<storyId>/cover' or '<storyId>/page-NN'). */
const IMAGE_BY_KEY: Record<string, ImageSourcePropType> = {};
for (const s of BUNDLED_STORIES) {
  if (s.coverImageSource) IMAGE_BY_KEY[s.coverImage] = s.coverImageSource;
  for (const p of s.pages) {
    if (p.imageSource) IMAGE_BY_KEY[p.image] = p.imageSource;
  }
}

/** A bundled story, or a free story from the Cloudinary catalogue once loaded. */
export function getStoryById(id: string): Story | undefined {
  return BUNDLED_STORIES.find((s) => s.id === id) ?? useFreeStoriesStore.getState().getStory(id);
}

export function getStoryImageSource(key: string): ImageSourcePropType | undefined {
  const bundled = IMAGE_BY_KEY[key];
  if (bundled) return bundled;
  // Free stories: a cover picture streamed from Cloudinary, when the catalogue has one.
  const m = /^([a-z0-9-]+)\/cover$/.exec(key);
  const story = m ? useFreeStoriesStore.getState().getStory(m[1]) : undefined;
  return story?.coverImage === key ? story.coverImageSource : undefined;
}

/** Brand palette used when a story has no art direction of its own. */
export const DEFAULT_STORY_PALETTE: StoryPalette = {
  sky: '#1E2433',
  skyLow: '#3A4A52',
  ground: '#3D4A30',
  groundDeep: '#1E2B1A',
  accent: '#C6A66B',
  glow: '#F3E3B5',
  ink: '#10131C',
  paper: '#F0E9D6',
};

export function getStoryPalette(story?: Story | null): StoryPalette {
  return story?.art?.palette ?? DEFAULT_STORY_PALETTE;
}
