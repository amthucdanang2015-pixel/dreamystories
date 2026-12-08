import { useEffect, useMemo } from 'react';
import { BUNDLED_STORIES } from '../data/stories';
import { useFreeStoriesStore } from '../store/freeStoriesStore';
import type { Story } from '../types/story';
import { FREE_ONLINE_STORY_IDS, FREE_STORY_IDS } from '../constants/entitlements';

/** Number of free stories the shelf offers (known before the catalogue loads). */
export const FREE_SHELF_SIZE = FREE_STORY_IDS.length + FREE_ONLINE_STORY_IDS.length;

/**
 * The free shelf from Cloudinary, plus its loading state. Starts a fetch
 * if none has run yet (the root layout already does on launch).
 */
export function useFreeStories() {
  const stories = useFreeStoriesStore((s) => s.stories);
  const status = useFreeStoriesStore((s) => s.status);
  const refreshing = useFreeStoriesStore((s) => s.refreshing);
  const stale = useFreeStoriesStore((s) => s.stale);
  const load = useFreeStoriesStore((s) => s.load);
  useEffect(() => {
    if (status === 'idle') load();
  }, [status, load]);
  return { stories, status, refreshing, stale, retry: () => load({ force: true }) };
}

/** Every story the app can show: free (online) first, then the bundled premium shelf. */
export function useAllStories(): Story[] {
  const { stories } = useFreeStories();
  return useMemo(() => [...stories, ...BUNDLED_STORIES], [stories]);
}

/** A story by id that updates when the free catalogue arrives. */
export function useStoryById(id: string | undefined) {
  const { stories, status, retry } = useFreeStories();
  const story = useMemo(
    () => (id ? BUNDLED_STORIES.find((s) => s.id === id) ?? stories.find((s) => s.id === id) : undefined),
    [id, stories]
  );
  // Still resolving: a free story whose catalogue hasn't arrived yet.
  const pending = !story && !!id && (status === 'idle' || status === 'loading');
  return { story, pending, failed: !story && status === 'error', retry };
}
