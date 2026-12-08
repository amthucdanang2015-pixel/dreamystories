// ============================================================
// Which file the reader plays for each sentence: the downloaded copy when
// it is on the device, else the hosted URL when the user may stream it.
// English uses the voice chosen in Settings (src/services/englishVoice.ts).
// ============================================================

import type { Sentence, Story } from '../../types/story';
import { canStreamOrDownload } from '../../constants/entitlements';
import { useDownloadsStore } from '../../store/downloadsStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { sentenceForVoice } from '../englishVoice';
import { localClipFile, playbackSource } from './audioPlan';
import { localClipUri } from './expoDownloadAdapter';

export function playableSentences(story: Story, sentences: Sentence[], isPremiumUser: boolean): Sentence[] {
  const { manifest } = useDownloadsStore.getState();
  const voice = usePreferencesStore.getState().prefs.englishVoice;
  const allowStream = canStreamOrDownload(story.id, isPremiumUser);
  return sentences.map((original) => {
    const s = sentenceForVoice(story.id, original, voice);
    let en = playbackSource(story.id, s.id, 'en', s.audio?.en, manifest, allowStream, localClipUri);
    const vi = playbackSource(story.id, s.id, 'vi', s.audio?.vi, manifest, allowStream, localClipUri);
    // Kokoro selected but its clip isn't on the device: a downloaded original-voice copy of the
    // same sentence plays when Kokoro can't be streamed (no Premium) or fails (offline).
    let enFallback: { uri: string } | undefined;
    if (voice === 'kokoro' && s.audio?.en !== original.audio?.en && !(en && !/^https:/.test(en.uri))) {
      const file = localClipFile(manifest, story.id, s.id, 'en');
      if (file) {
        if (en) enFallback = { uri: localClipUri(file) };
        else en = { uri: localClipUri(file) };
      }
    }
    return {
      ...s,
      audio:
        en || vi ? { ...(en ? { en } : null), ...(vi ? { vi } : null), ...(enFallback ? { enFallback } : null) } : undefined,
    };
  });
}
