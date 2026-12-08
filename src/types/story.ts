// ============================================================
// Story Data Types
// ============================================================

import type { ImageSourcePropType } from 'react-native';
import type { AudioSource } from 'expo-audio';
import type { UILanguagePreference } from '../i18n';
import type { AppAppearance, ReadingAppearance } from '../constants/theme';
import { DEFAULT_ENGLISH_VOICE, type EnglishVoice } from '../services/englishVoice.ts';

export type Language = 'en' | 'vi';

/** A bundled audio asset from a static require('...mp3') (module id on native). */
export type AudioAssetSource = NonNullable<AudioSource>;

export interface SentenceAudio {
  en?: AudioAssetSource;
  vi?: AudioAssetSource;
  /**
   * Set only at playback time: a downloaded original-voice English clip of the
   * same sentence, played if the selected (Kokoro) clip can't be (e.g. offline).
   */
  enFallback?: AudioAssetSource;
}

export type ReadingMode =
  | 'bilingual_parallel'   // EN then VI sentence by sentence
  | 'vi_first_en_second'   // Full VI story then full EN story
  | 'single_en'            // English only
  | 'single_vi';           // Vietnamese only

export type ReaderLayout = 'horizontal' | 'vertical';

export interface BilingualText {
  en: string;
  vi: string;
}

export interface Sentence {
  id: string;
  en: string;
  vi: string;
  /** Pre-recorded narration per language. Missing entries fall back to TTS. */
  audio?: SentenceAudio;
}

export interface StoryPage {
  id: string;
  image: string; // illustration key (SVG registry key or '<storyId>/page-NN')
  /** Bundled PNG illustration, when one exists. */
  imageSource?: ImageSourcePropType;
  sentences: Sentence[];
}

/** Shape of the generated asset registry (src/data/stories/storyAssets.generated.ts). */
export interface StoryAssetEntry {
  cover?: ImageSourcePropType;
  pages: Array<{
    image?: ImageSourcePropType;
  }>;
}

/** Named colour roles of a story's illustration palette. */
export interface StoryPalette {
  /** Upper sky / dominant backdrop */
  sky: string;
  /** Horizon / lower sky */
  skyLow: string;
  ground: string;
  groundDeep: string;
  /** The story's signature colour (used sparingly in the UI too). */
  accent: string;
  /** Light source: moon, lamp, sun, magic */
  glow: string;
  /** Darkest line / silhouette colour */
  ink: string;
  /** Pale tint of the palette, for card backgrounds */
  paper: string;
}

/** Visual identity of one story (source: content JSON `artDirection`). */
export interface StoryArtDirection {
  mood: string;
  setting: string;
  light: string;
  motifs: string[];
  avoid: string[];
  palette: StoryPalette;
}

export interface Story {
  id: string;
  title: BilingualText;
  description: BilingualText;
  coverImage: string; // illustration key (SVG registry key or '<storyId>/cover')
  /** Bundled PNG cover, when one exists. */
  coverImageSource?: ImageSourcePropType;
  /** Short positive theme of the tale. */
  theme?: BilingualText;
  duration: string;   // e.g. "5 min"
  ageRange: string;   // e.g. "3–8 years"
  category: string;
  languages: Language[];
  pages: StoryPage[];
  /** Story-specific art direction; drives the vector illustrations and UI accents. */
  art?: StoryArtDirection;
  /**
   * Narration is hosted online (Cloudinary): free stories from the free-story
   * catalogue, premium stories from premiumAudio.generated.ts. Clips are
   * streamed, or played from the device once downloaded for offline
   * listening (src/services/downloads). Absent for stories with no
   * recordings at all (read with on-device voices).
   */
  online?: OnlineStoryInfo;
}

/** Why online narration cannot be played. */
export type OnlineHostProblem = 'missing' | 'placeholder' | 'invalid';

export interface OnlineStoryInfo {
  requiresInternet: true;
  /** True when every sentence has a remote URL in both languages
   *  (an exact `audioUrl` from the catalogue). */
  audioReady: boolean;
  /** Set when audioReady is false: why URLs are missing. */
  hostProblem?: OnlineHostProblem;
  /** Total narration length (both languages), from the generated MP3s. */
  estimatedDurationSec?: number | null;
  /**
   * Sentences without a recording are read with on-device voices (premium
   * stories whose English narration isn't recorded yet). Without it, a
   * missing recording stops narration like a failed clip.
   */
  ttsForMissing?: boolean;
}

// ============================================================
// Playback State Types
// ============================================================

export interface PlaybackState {
  isPlaying: boolean;
  currentPageIndex: number;
  currentSentenceIndex: number;
  language: Language;
  readingMode: ReadingMode;
  speed: number;
  layout: ReaderLayout;
  readingAppearance: ReadingAppearance;
  isLearningMode: boolean;
  autoTurnPage: boolean;
  pageSoundEnabled: boolean;
  storyId: string | null;
}

// ============================================================
// User Preferences
// ============================================================

export interface UserPreferences {
  /** Language of the app's menus and buttons ('system' follows the device).
   *  Independent of defaultLanguage, which is the *story reading* language. */
  uiLanguage: UILanguagePreference;
  defaultLanguage: Language;
  defaultReadingMode: ReadingMode;
  defaultLayout: ReaderLayout;
  narrationSpeed: number;
  /** Whole-app chrome: Follow System / Light / Dark. */
  appAppearance: AppAppearance;
  /** Reading canvas only: Paper / Moonlight. Independent of appAppearance. */
  readingAppearance: ReadingAppearance;
  learningMode: boolean;
  autoTurnPage: boolean;
  pageSoundEnabled: boolean;
  sleepTimerMinutes: number; // 0 = off
  /** English narration voice: Kokoro AI (default) or the original recordings. Vietnamese is unaffected. */
  englishVoice: EnglishVoice;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  uiLanguage: 'system',
  defaultLanguage: 'en',
  defaultReadingMode: 'bilingual_parallel',
  defaultLayout: 'horizontal',
  narrationSpeed: 0.9,
  appAppearance: 'system',
  readingAppearance: 'paper',
  learningMode: false,
  autoTurnPage: true,
  pageSoundEnabled: true,
  sleepTimerMinutes: 0,
  englishVoice: DEFAULT_ENGLISH_VOICE,
};

