# Offline audio (narration downloads)

Story **text and illustrations** work offline: premium stories are bundled, and the free shelf is
cached from its catalogue after the first launch. **Narration** is hosted on Cloudinary for every
story and can be downloaded per story or per shelf to listen without internet.

## Where narration lives

| Shelf | Text | Narration URLs |
| --- | --- | --- |
| Free | `free-stories/catalog_hmx2tm.json` (cached on device) | `audioUrl` in the catalogue |
| Premium | `src/data/stories/content/*.json` (bundled) | `src/data/stories/premiumAudio.generated.ts` |

Premium narration was moved out of the app bundle (≈36 MB of MP3s). `assets/audio/` stays in the
repo as the **authoring source** (VoiceStudio output, checked by `test/storyAudioCatalog.test.ts`),
but nothing `require`s it any more, so Metro no longer ships it.

### Cloudinary layout (cloud `dpmczirwo`)

```
premium-stories/<story-id>/page-NN-sentence-NN-<en|vi>_<suffix>.mp3   (video/upload)
```

The `_<suffix>` is added by the Media Library. The app never builds URLs: it uses the exact Secure
URLs in the generated file.

### Updating premium narration

1. Record into `assets/audio/<id>/page-NN/sentence-NN-<lang>.mp3` as before.
2. `node scripts/premium-audio.mjs stage` → copies them flat into `../premium-stories/<id>/`.
3. Upload each `../premium-stories/<id>/` folder into `premium-stories/<id>/` in the Media Library.
4. Put the exact Secure URLs of **all** premium MP3s in `../premium-stories/urls.json` and run
   ```bash
   node scripts/premium-audio.mjs urls --urls ../premium-stories/urls.json --verify
   ```
   It maps each URL back to story / page / sentence / language, fails on unknown, duplicate or
   missing uploads, and with `--verify` downloads every URL and checks it is byte-identical to the
   local MP3. Then it writes `premiumAudio.generated.ts`.
5. `node scripts/story-assets.mjs` (image registry; never requires MP3s).

## How downloads work

- **Identity.** A clip is `"<storyId>/<sentenceId>/<lang>"` (e.g. `tam-cam/p01-s02/vi`). Sentence
  ids come from page/sentence positions and never change, so a re-uploaded file or a refreshed
  catalogue with new URLs still matches what is on the device. Queued downloads follow the newest
  URLs (`refreshDownloadPlans` on every catalogue refresh).
- **Complete only when complete.** A story is "Available offline" only when every sentence has a
  recording in every story language and every one of those files is on the device. Stories with no
  recordings (Little Rabbit: on-device voices) or missing ones (the four original stories have
  Vietnamese narration only) are shown as *no downloadable narration*: never queued, never counted
  as failures, never part of the progress percentage.
- **Durability** (`src/services/downloads/downloadManager.ts`): files are written as `<file>.part`
  and renamed when complete; the manifest and queue are saved (debounced, and on backgrounding) in
  AsyncStorage; at launch the manifest is reconciled with `<documents>/narration/` (vanished files
  are forgotten, stray partial files deleted) and unfinished work comes back **paused** with Resume.
  A story is queued once and a clip is never requested twice. Each clip gets one automatic retry;
  a story with failed clips keeps its finished clips and **Retry** fetches only what is missing. A
  full device pauses the queue with a "device is full" message.
- **Entitlement** (`src/constants/entitlements.ts`): free stories always; premium stories need an
  active Premium plan to **stream or start a download**. Downloaded premium narration is never
  locked or deleted when Premium ends: `canAccessStory(id, isPremium, availableOffline)` keeps a
  fully downloaded premium story openable, and playback uses the local files. If Premium ends
  mid-batch, premium stories not yet started are skipped ("needs Premium"), not failed.
- **Playback** (`src/services/downloads/playback.ts`): per clip, the downloaded file wins; else the
  hosted URL when streaming is allowed. Premium sentences with no recording are read with
  on-device voices (`ttsForMissing`), as when the audio was bundled.

## Storage check before every download

Every download (single story, Download all, Resume, Retry) goes through
`requestDownload()` (`src/store/storagePreflightStore.ts`); the decision logic is pure and tested
(`src/services/downloads/storagePreflight.ts`, `test/storagePreflight.test.ts`).

1. **Size**: only clips not already on the device, only stories that would actually download
   (complete narration, not offline). Exact bytes come from generated tables: premium sizes in
   `premiumAudio.generated.ts` (`PREMIUM_AUDIO_BYTES`, from the byte-identical local files) and free
   sizes in `src/data/freeStories/audioSizes.generated.ts` (`node scripts/free-stories.mjs sizes`,
   HTTP HEAD on the catalogue). A clip whose URL isn't in either table (a story added to the
   catalogue later) is estimated at 90 KB (≈ 90th percentile of real clips) and the modal says
   "about …". Rerun `sizes` after updating the free catalogue.
2. **Buffer**: `max(10 %, 25 MB)`. Clips are written as `.part` and renamed, so peak use equals the
   final size; the buffer covers the manifest, temporary files and the headroom iOS needs.
3. **Free space**: `getFreeDiskStorageAsync()` (legacy expo-file-system API, no permission). On iOS
   it reads `volumeAvailableCapacityForImportantUsage`, which includes purgeable space and matches
   iPhone Storage. The new `Paths.availableDiskSpace` (`NSFileSystemFreeSize`) excludes purgeable
   space and would block downloads that would succeed, so it is only a fallback. Read at the moment
   of the check, because free space changes while the app is open.
4. **Verdict**
   - `free < size + buffer` → **Not enough space** modal; nothing is downloaded. Shows the
     download size, free space and how much more is needed, how to free space (Settings › General ›
     iPhone Storage; there is no public deep link to it), **Manage downloads**, and for Download all
     **Download N stories that fit** (first-fit in shelf order).
   - fits, but less than **1 GB** would remain → **Space is running low** modal with size, free now
     and free after: **Download** / **Not now**. Shown once per app session; later downloads in the
     session start without it (no modal fatigue).
   - otherwise (or free space unknown, e.g. web) → starts immediately, no modal.
5. **Space changing mid-download**: if a write still fails for lack of space, the manager deletes
   the partial file, pauses the queue and shows "device is full"; finished clips are kept. Resume
   runs the same check again.

## UI

- Story cards: a compact control (Download · % · Paused · Retry · Offline · No download).
- Story Detail: "Listen offline" card explaining every state, with Download / Pause / Resume /
  Cancel / Try again / Remove download / See Premium.
- Library: "Download all" per shelf with "x of n stories available offline", live
  "Downloading 3 of 8 stories · 42%", and the count of stories with no downloadable narration.
- Bottom surface (`DownloadDock`): above the tab bar, on Story Detail and on Downloads; pause /
  resume / stop, expandable per-story list, outcome summary (including what was skipped and why).
- Downloads screen (`/downloads`, from Library's ↓ button and Settings → Offline listening):
  storage used, free space, per-story size and Remove, Remove all.
- Screen readers: start and finish are announced; progress text uses polite live regions.

## Limitations

- **Web** has no offline storage: download controls are hidden and narration streams.
- Files are in the Documents directory (not the purgeable cache) so iOS doesn't silently evict
  them; `expo-file-system` can't set "exclude from iCloud backup", so they count toward the user's
  backup. Downloads are small (≈33 MB free shelf, ≈36 MB premium).
- No background `URLSession` transfers: downloads run while the app is open and resume (paused)
  next launch. Clips are tiny, so pausing loses at most a few in-flight clips, never finished ones.
- Premium MP3 URLs are public-but-unlisted Cloudinary URLs (no backend to sign them); entitlement
  is enforced in the app, like the rest of the Premium gate.
