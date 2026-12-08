// ============================================================
// Free stories store: fetches the Cloudinary catalogue
// (FREE_STORIES_CATALOG_URL), keeps the last good copy in AsyncStorage so
// the shelf opens instantly and works offline, and refreshes it in the
// background. Screens read `stories` + `status`; nothing is bundled.
// ============================================================

import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Story } from '../types/story';
import {
  FREE_STORIES_CACHE_KEY,
  FREE_STORIES_CATALOG_URL,
  FREE_STORIES_FETCH_TIMEOUT_MS,
} from '../constants/freeStories';
import { FREE_ONLINE_STORY_IDS, FREE_STORY_IDS } from '../constants/entitlements';
import { parseFreeCatalog, storiesFromCatalog, type FreeCatalog } from '../data/freeStories/catalog';

/**
 * idle     → nothing requested yet
 * loading  → first fetch, no cached copy to show
 * ready    → stories available (fresh, or cached while a refresh runs/failed)
 * error    → no cached copy and the fetch failed
 */
export type FreeStoriesStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Shelf order: the bundled-era free stories, then the former online ones. */
const SHELF_ORDER = [...FREE_STORY_IDS, ...FREE_ONLINE_STORY_IDS];

interface FreeStoriesStore {
  status: FreeStoriesStatus;
  stories: Story[];
  /** A background refresh is running (stories may already be shown). */
  refreshing: boolean;
  /** Showing the device copy because the last refresh failed. */
  stale: boolean;
  /** Last failure reason (for logs; the UI shows a friendly message). */
  error: string | null;
  /** Read the cached copy (if any), then fetch a fresh one. Safe to call repeatedly. */
  load: (opts?: { force?: boolean }) => Promise<void>;
  getStory: (id: string) => Story | undefined;
}

let inflight: Promise<void> | null = null;

async function fetchCatalog(): Promise<{ catalog: FreeCatalog; raw: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FREE_STORIES_FETCH_TIMEOUT_MS);
  try {
    // Daily cache key: Cloudinary's 30-day max-age would otherwise pin an old
    // copy in the device and CDN caches; one key per day keeps the CDN useful.
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const res = await fetch(`${FREE_STORIES_CATALOG_URL}?v=${day}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.text();
    return { catalog: parseFreeCatalog(JSON.parse(raw)), raw };
  } finally {
    clearTimeout(timer);
  }
}

export const useFreeStoriesStore = create<FreeStoriesStore>((set, get) => ({
  status: 'idle',
  stories: [],
  refreshing: false,
  stale: false,
  error: null,

  load: async ({ force = false } = {}) => {
    if (inflight) return inflight;
    // Already fresh this session: nothing to do unless the user asked.
    if (!force && get().status === 'ready' && !get().stale) return;

    inflight = (async () => {
      // 1. Device copy first, so the shelf (and offline reading) is instant.
      if (get().stories.length === 0) {
        try {
          const cached = await AsyncStorage.getItem(FREE_STORIES_CACHE_KEY);
          if (cached) {
            const stories = storiesFromCatalog(parseFreeCatalog(JSON.parse(cached)), SHELF_ORDER);
            if (stories.length) set({ stories, status: 'ready', stale: true });
          }
        } catch {
          // Unreadable cache: ignore it, the network copy replaces it.
        }
      }
      if (get().stories.length === 0) set({ status: 'loading', error: null });
      set({ refreshing: true });

      // 2. Fresh copy from Cloudinary.
      try {
        const { catalog, raw } = await fetchCatalog();
        const stories = storiesFromCatalog(catalog, SHELF_ORDER);
        set({ stories, status: 'ready', stale: false, error: null });
        AsyncStorage.setItem(FREE_STORIES_CACHE_KEY, raw).catch(() => {});
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        console.warn(`[free-stories] catalogue fetch failed: ${reason}`);
        set((s) => ({ status: s.stories.length ? 'ready' : 'error', stale: s.stories.length > 0, error: reason }));
      } finally {
        set({ refreshing: false });
      }
    })().finally(() => {
      inflight = null;
    });
    return inflight;
  },

  getStory: (id) => get().stories.find((s) => s.id === id),
}));
