# Free stories (served from Cloudinary)

The Library's **Free Story Collection** is not bundled with the app. Every free story (the 10 in
`FREE_STORY_IDS` and the 6 in `FREE_ONLINE_STORY_IDS`, `src/constants/entitlements.ts`) is served
from Cloudinary, cloud **`dpmczirwo`**, folder **`free-stories`**. Premium stories stay bundled.

## How the app loads them

1. On launch, `app/_layout.tsx` calls `useFreeStoriesStore.getState().load()`.
2. The store (`src/store/freeStoriesStore.ts`) shows the **last good copy** from AsyncStorage at
   once, then downloads `FREE_STORIES_CATALOG_URL` (`src/constants/freeStories.ts`, 15 s timeout).
3. `src/data/freeStories/catalog.ts` validates the JSON and builds `Story` objects. Ids, page ids,
   sentence ids and illustration keys are the ones the bundled build used, so saved reading progress
   still matches.
4. Narration streams from each sentence's exact `audioUrl` through the existing online-narration
   path (`story.online`: longer buffering timeouts, a failed clip shows **Try again**, no TTS
   fallback). Little Rabbit has no recordings, so it uses on-device TTS as before. Covers of the
   former online stories load from Cloudinary (`f_auto,q_auto,w_720`); the other covers are the
   app's vector scenes.
5. If the network fails and there is a cached copy, the shelf stays usable and says it's showing the
   saved copy (tap to refresh). With no cached copy, the shelf shows an error with **Try again**.
   Coming back to the foreground retries automatically.

UI: `src/components/story/FreeStoryShelf.tsx` (title, intro, loading skeletons, error, empty and
stale states). Screens get stories from `src/hooks/useFreeStories.ts` (`useFreeStories`,
`useAllStories`, `useStoryById`); Story Detail and the reader show a loading or retry state for a
free story opened before the catalogue arrives (for example from a shared link).

## What is in Cloudinary

| Asset | Public ID | Type |
| --- | --- | --- |
| Catalogue | `free-stories/catalog_hmx2tm.json` | raw |
| Narration (former bundled free stories) | `free-stories/<story-id>/page-NN-sentence-NN-<en\|vi>_<suffix>` | video (MP3) |
| Covers (former online stories) | `free-stories/covers/<story-id>_<suffix>` | image (PNG) |
| Narration (former online stories) | `<story-id>/page-NN/sentence-NN-<en\|vi>_<suffix>` (unchanged) | video (MP3) |

The `_<suffix>` is added by the Media Library on upload. The catalogue stores each file's exact
Secure URL, so the app never builds or guesses URLs.

`catalog.json` shape (schema version 1):

```json
{ "schemaVersion": 1, "updatedAt": "…", "stories": [
  { "id": "chu-cuoi", "title": {"en": "…", "vi": "…"}, "description": {…}, "theme": {…},
    "category": "Legend", "ageRange": "…", "duration": "…", "artDirection": {…},
    "coverImage": "chu-cuoi/cover", "coverUrl": "https://… (optional)",
    "pages": [ { "image": "chu-cuoi/page-01",
                 "sentences": [ { "en": "…", "vi": "…", "audioUrl": { "en": "https://…", "vi": "https://…" } } ] } ] } ] }
```

## Updating the free shelf

The upload folder lives next to the repo: `/Users/Work/Manh/StoryMoon/free-stories/`
(`_source.json` = text and metadata of every free story, plus the MP3s and covers to upload).

1. Edit or add content in `../free-stories/_source.json` (a new story also needs its id in
   `entitlements.ts`). New MP3s go in `../free-stories/<story-id>/page-NN-sentence-NN-<lang>.mp3`.
2. Upload new files in the Cloudinary Media Library into `free-stories/<story-id>/` (or
   `free-stories/covers/`).
3. Put the exact Secure URLs of **all** uploaded free-story MP3s and covers in a JSON array (for
   example `../free-stories/urls.json`) and run:
   ```bash
   node scripts/free-stories.mjs catalog --urls ../free-stories/urls.json
   ```
   It fails if any recorded sentence or cover has no URL.
4. In the Media Library, open `free-stories/catalog_hmx2tm.json` and **Replace** it with the new
   `../free-stories/catalog.json` (keep the same public ID). Installed apps pick it up on their next
   launch the next day (the app adds a daily `?v=YYYYMMDD` to beat the 30-day max-age); no app release is needed.

`node scripts/free-stories.mjs stage` rebuilds the upload folder from the app's former local files
(or from git history once they are gone).

## Limitations

- The **first** launch needs internet to show the free shelf; afterwards the cached catalogue works
  offline. Narration streams, or can be downloaded for offline listening (docs/OFFLINE_AUDIO.md).
- A replaced catalogue reaches apps within about a day (daily cache key; Cloudinary itself sends a
  30-day `max-age` for raw files).
- `scripts/voicestudio/generate-narration.mjs --online` still reads the old
  `src/data/onlineStories/content` folder; generate new narration into `../free-stories` by hand or
  update that script before using it.
