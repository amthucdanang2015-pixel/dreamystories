# Online stories → free stories

The separate **Online Stories** shelf no longer exists. Its six stories joined the former bundled
free stories in one **Free Story Collection**, and the whole free shelf is now served from
Cloudinary. See **[FREE_STORIES.md](FREE_STORIES.md)**.

What carried over unchanged:

- The six stories keep their Cloudinary narration at the original public IDs
  (`<story-id>/page-NN/sentence-NN-<en|vi>_<suffix>`); the catalogue lists those exact URLs.
- Streaming behaviour (`story.online`, `playbackController` with `remoteAudio`): longer buffering
  timeouts, a failed clip stops on that sentence with **Try again**, no TTS fallback.
- URL helpers in `src/utils/onlineAudioUrl.ts` (`exactAudioUrl` validates every catalogue URL).

What was removed: `src/data/onlineStories/{index.ts,catalog.generated.ts,content/}`,
`assets/images/online-stories/` (covers now in `free-stories/covers/` on Cloudinary),
`src/constants/onlineStories.ts` (`HOST_ONLINE`) and `scripts/online-stories.mjs`.
`src/data/onlineStories/narration-log.json` stays as the narration provenance record.
