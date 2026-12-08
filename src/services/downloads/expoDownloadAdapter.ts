// ============================================================
// Device side of the download manager: expo-file-system (new File /
// Directory API, already part of Expo SDK 57) and AsyncStorage.
//
// Files live in <documents>/narration/ — not the cache directory, which the
// OS may empty when space runs low, silently taking "Available offline"
// stories offline again. The manifest is reconciled with this folder at
// every launch, so a file removed by any means is simply re-downloadable.
// ============================================================

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import type { DownloadFs, DownloadStorage, PersistedDownloads } from './downloadManager';

const STORAGE_KEY = '@storymoon_audio_downloads_v1';
const DIR_NAME = 'narration';

/** Offline downloads need a real filesystem (iOS / Android). */
export const DOWNLOADS_SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

let dir: Directory | null = null;
function downloadsDir(): Directory {
  if (!dir) {
    dir = new Directory(Paths.document, DIR_NAME);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

const fileIn = (name: string) => new File(downloadsDir(), name);

/** file:// URI of a downloaded clip, for the audio player. */
export function localClipUri(name: string): string {
  return fileIn(name).uri;
}

export const expoDownloadFs: DownloadFs = {
  async download(url, name, { signal, onProgress }) {
    const target = fileIn(name);
    const file = await File.downloadFileAsync(url, target, {
      idempotent: true,
      signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        if (totalBytes > 0) onProgress(bytesWritten / totalBytes);
      },
    });
    return file.size;
  },
  async move(from, to) {
    await fileIn(from).move(fileIn(to), { overwrite: true });
  },
  async exists(name) {
    return fileIn(name).exists;
  },
  async remove(name) {
    const f = fileIn(name);
    if (f.exists) f.delete();
  },
  async list() {
    return downloadsDir()
      .list()
      .filter((x): x is File => x instanceof File)
      .map((f) => f.name);
  },
};

export const asyncStorageDownloads: DownloadStorage = {
  async load() {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PersistedDownloads) : null;
  },
  async save(state) {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  },
};
