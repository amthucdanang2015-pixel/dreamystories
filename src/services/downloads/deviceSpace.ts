// ============================================================
// Free space and clip sizes on the device side of the storage preflight.
//
// iOS caveat: expo-file-system's new `Paths.availableDiskSpace` reports
// NSFileSystemFreeSize, which leaves out *purgeable* space (caches iOS clears
// on demand) and can be far below the "Available" figure in iPhone Storage,
// so it would block downloads that would actually succeed. The legacy
// getFreeDiskStorageAsync() reads volumeAvailableCapacityForImportantUsage,
// which Apple recommends for user-initiated downloads. No permission needed
// on iOS or Android.
// ============================================================

import { Platform } from 'react-native';
import { Paths } from 'expo-file-system';
import { getFreeDiskStorageAsync } from 'expo-file-system/legacy';
import { PREMIUM_AUDIO_BYTES } from '../../data/stories/premiumAudio.generated';
import { FREE_AUDIO_BYTES } from '../../data/freeStories/audioSizes.generated';
import { KOKORO_EN_AUDIO_BYTES } from '../../data/kokoroAudio.generated';

/** Bytes the user can use for a download now, or null when unknown (web, error). */
export async function getFreeSpace(): Promise<number | null> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    const n = await getFreeDiskStorageAsync();
    if (typeof n === 'number' && n > 0) return n;
  } catch {
    // fall through
  }
  try {
    const n = Paths.availableDiskSpace;
    return typeof n === 'number' && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Known size of a narration URL (generated tables), else undefined → estimated. */
export function audioSizeOf(url: string): number | undefined {
  return PREMIUM_AUDIO_BYTES[url] ?? FREE_AUDIO_BYTES[url] ?? KOKORO_EN_AUDIO_BYTES[url];
}
