/// <reference types="node" />
// Full-catalog check: every sentence of every story with content JSON has its
// recordings on disk (the authoring source), each a real MPEG audio stream,
// and each mapped in premiumAudio.generated.ts to its Cloudinary URL at the
// matching page/sentence/language (no stale, shifted or swapped entries).
// Narration is hosted, never bundled: the image registry requires no MP3. Languages a story was never recorded in are
// listed explicitly below (those sentences use text-to-speech by design).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CONTENT_DIR = path.join(ROOT, 'src/data/stories/content');
const IMAGE_REGISTRY = fs.readFileSync(path.join(ROOT, 'src/data/stories/storyAssets.generated.ts'), 'utf8');
const AUDIO_MAP = fs.readFileSync(path.join(ROOT, 'src/data/stories/premiumAudio.generated.ts'), 'utf8');
/**
 * Recorded gaps, by design (as of the 2026-11-13 VoiceStudio run): the original
 * bedtime stories were recorded in Vietnamese only. Their English lines are
 * read with on-device TTS. Adding the files + regenerating the registry should
 * come with removing the entry here.
 */
const UNRECORDED_LANGUAGES: Record<string, Array<'en' | 'vi'>> = {
  'dom-dom-soi-duong': ['en'],
  'may-nho-lam-mua': ['en'],
  'ngoi-sao-be-ti': ['en'],
  'thuyen-giay-dam-sen': ['en'],
};

const pad = (n: number) => String(n).padStart(2, '0');
const expectedPath = (id: string, p: number, s: number, lang: string) =>
  `assets/audio/${id}/page-${pad(p)}/sentence-${pad(s)}-${lang}.mp3`;
/** Cloudinary Secure URL for a sentence, as uploaded (version + Media Library suffix vary). */
const expectedUrl = (id: string, p: number, s: number, lang: string) =>
  new RegExp(
    `^https://res\\.cloudinary\\.com/dpmczirwo/video/upload/v\\d+/premium-stories/${id}/page-${pad(p)}-sentence-${pad(s)}-${lang}_[a-z0-9]{6}\\.mp3$`
  );

interface Content {
  id: string;
  pages: Array<{ sentences: string[][] }>;
}
const stories: Content[] = fs
  .readdirSync(CONTENT_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, f), 'utf8')));

/** storyId → sentenceId → { en, vi } URLs from premiumAudio.generated.ts. */
function parseAudioMap(): Map<string, Map<string, { en?: string; vi?: string }>> {
  const out = new Map<string, Map<string, { en?: string; vi?: string }>>();
  const blocks = AUDIO_MAP.split(/^  '([a-z0-9-]+)': \{$/m);
  for (let i = 1; i < blocks.length; i += 2) {
    const m = new Map<string, { en?: string; vi?: string }>();
    for (const x of blocks[i + 1].matchAll(/'(p\d\d-s\d\d)': \{([^}]*)\}/g)) {
      const en = /en: '([^']+)'/.exec(x[2])?.[1];
      const vi = /vi: '([^']+)'/.exec(x[2])?.[1];
      m.set(x[1], { ...(en ? { en } : null), ...(vi ? { vi } : null) });
    }
    out.set(blocks[i], m);
  }
  return out;
}
const audioMap = parseAudioMap();

/** True when the file holds MPEG audio frames (after an optional ID3v2 tag). */
function isMpegAudio(file: string): boolean {
  const buf = fs.readFileSync(file);
  let off = 0;
  if (buf.subarray(0, 3).toString('latin1') === 'ID3') {
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    off = 10 + size;
  }
  // Skip padding, then expect an MPEG frame sync (11 set bits).
  while (off < buf.length && buf[off] === 0) off++;
  return off + 1 < buf.length && buf[off] === 0xff && (buf[off + 1] & 0xe0) === 0xe0;
}

test('catalog has stories with narration', () => {
  // Bundled = the premium shelf; the free shelf streams from Cloudinary
  // (docs/FREE_STORIES.md, freeStories.test.ts).
  assert.ok(stories.length >= 18, `found ${stories.length} stories`);
});

test('narration is not bundled: the image registry requires no MP3', () => {
  assert.ok(!/\.mp3/.test(IMAGE_REGISTRY), 'storyAssets.generated.ts must not require narration (run node scripts/story-assets.mjs)');
});

for (const story of stories) {
  const unrecorded = UNRECORDED_LANGUAGES[story.id] ?? [];
  const recorded = (['en', 'vi'] as const).filter((l) => !unrecorded.includes(l));
  test(`${story.id}: every sentence has valid ${recorded.join(' + ').toUpperCase()} recordings mapped to Cloudinary`, () => {
    const map = audioMap.get(story.id);
    assert.ok(map, 'story missing from premiumAudio.generated.ts (run node scripts/premium-audio.mjs urls)');
    story.pages.forEach((page, pi) => {
      page.sentences.forEach((_, si) => {
        const sid = `p${pad(pi + 1)}-s${pad(si + 1)}`;
        const urls = map.get(sid) ?? {};
        for (const lang of unrecorded) {
          const want = expectedPath(story.id, pi + 1, si + 1, lang);
          assert.ok(!fs.existsSync(path.join(ROOT, want)), `${want} exists: remove '${lang}' from UNRECORDED_LANGUAGES and upload it`);
          assert.equal(urls[lang], undefined, `${story.id}/${sid}/${lang} should have no URL`);
        }
        for (const lang of recorded) {
          const want = expectedPath(story.id, pi + 1, si + 1, lang);
          const abs = path.join(ROOT, want);
          assert.ok(fs.existsSync(abs), `missing file ${want}`);
          assert.ok(fs.statSync(abs).size > 1024, `${want} is suspiciously small`);
          assert.ok(isMpegAudio(abs), `${want} is not MPEG audio`);
          assert.match(urls[lang] ?? '', expectedUrl(story.id, pi + 1, si + 1, lang), `URL for ${story.id}/${sid}/${lang} is wrong or missing`);
        }
      });
    });
  });
}

test('every recording on disk is mapped, and nothing else is', () => {
  const mapped = [...audioMap.values()].reduce((n, m) => n + [...m.values()].reduce((k, v) => k + (v.en ? 1 : 0) + (v.vi ? 1 : 0), 0), 0);
  const onDisk: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.mp3')) onDisk.push(path.relative(ROOT, p));
    }
  };
  walk(path.join(ROOT, 'assets/audio'));
  assert.equal(onDisk.length, mapped);
  const urls = new Set([...audioMap.values()].flatMap((m) => [...m.values()].flatMap((v) => [v.en, v.vi]).filter(Boolean)));
  assert.equal(urls.size, mapped, 'two sentences share a URL');
});
