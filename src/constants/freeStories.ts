// ============================================================
// Free stories — Cloudinary catalogue
//
// The free shelf (text, metadata, narration, covers) is served from
// Cloudinary (cloud "dpmczirwo", folder "free-stories"). The app downloads
// this single JSON file, keeps the last good copy on the device for offline
// use, and streams each sentence's MP3 from the exact URL inside it.
//
// The URL has no version segment, so replacing the asset in the Media
// Library (same public ID) updates every installed app without a release.
// Cloudinary serves raw files with a 30-day max-age, so the request adds a
// daily `?v=YYYYMMDD` (freeStoriesStore): a replaced catalogue reaches apps
// within a day. See docs/FREE_STORIES.md.
// ============================================================

export const FREE_STORIES_CATALOG_URL =
  'https://res.cloudinary.com/dpmczirwo/raw/upload/free-stories/catalog_hmx2tm.json';

/** Give up on a slow network after this long (the cached copy stays usable). */
export const FREE_STORIES_FETCH_TIMEOUT_MS = 15_000;

/** AsyncStorage key of the last good catalogue. */
export const FREE_STORIES_CACHE_KEY = '@storymoon_free_stories_catalog_v1';
