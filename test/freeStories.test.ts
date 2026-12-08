/// <reference types="node" />
// Free stories are served from Cloudinary: catalogue parsing, the Story
// objects built from it (ids and keys unchanged from the bundled build, so
// saved progress still matches), and a guard that none of them is bundled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FREE_CATALOG_SCHEMA_VERSION,
  parseFreeCatalog,
  storiesFromCatalog,
  toStory,
  type FreeCatalogStory,
} from '../src/data/freeStories/catalog.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const CDN = 'https://res.cloudinary.com/dpmczirwo/video/upload/v1/free-stories/demo';

const story = (id: string, extra: Partial<FreeCatalogStory> = {}): FreeCatalogStory => ({
  id,
  title: { en: 'Title', vi: 'Tựa' },
  description: { en: 'About', vi: 'Giới thiệu' },
  category: 'Bedtime',
  ageRange: '3–7 years',
  duration: '4 min',
  coverImage: `${id}/cover`,
  pages: [
    {
      image: `${id}/page-01`,
      sentences: [
        { en: 'One.', vi: 'Một.', audioUrl: { en: `${CDN}/page-01-sentence-01-en_abc123.mp3`, vi: `${CDN}/page-01-sentence-01-vi_def456.mp3` } },
        { en: 'Two.', vi: 'Hai.', audioUrl: { en: `${CDN}/page-01-sentence-02-en_ghi789.mp3`, vi: `${CDN}/page-01-sentence-02-vi_jkl012.mp3` } },
      ],
    },
  ],
  ...extra,
});

const catalog = (stories: unknown[]) => ({ schemaVersion: FREE_CATALOG_SCHEMA_VERSION, stories });

// ─── Parsing ─────────────────────────────────────────────────

test('parse: rejects payloads that are not a catalogue of this schema', () => {
  assert.throws(() => parseFreeCatalog(null));
  assert.throws(() => parseFreeCatalog('nope'));
  assert.throws(() => parseFreeCatalog({ schemaVersion: 99, stories: [] }), /schemaVersion/);
  assert.throws(() => parseFreeCatalog({ schemaVersion: FREE_CATALOG_SCHEMA_VERSION }), /stories/);
});

test('parse: a broken or duplicate entry is skipped, the rest of the shelf survives', () => {
  const parsed = parseFreeCatalog(
    catalog([
      story('good-one'),
      { ...story('no-text'), title: { en: 'Only English' } },
      { ...story('Bad Id') },
      { ...story('empty-pages'), pages: [] },
      story('good-one'),
      story('good-two'),
    ])
  );
  assert.deepEqual(parsed.stories.map((s) => s.id), ['good-one', 'good-two']);
});

// ─── Story objects ───────────────────────────────────────────

test('story: page/sentence ids and illustration keys match the bundled build', () => {
  const s = toStory(story('chu-cuoi'));
  assert.equal(s.coverImage, 'chu-cuoi/cover');
  assert.equal(s.pages[0].id, 'page-01');
  assert.equal(s.pages[0].image, 'chu-cuoi/page-01');
  assert.deepEqual(s.pages[0].sentences.map((x) => x.id), ['p01-s01', 'p01-s02']);
  assert.deepEqual(s.languages, ['en', 'vi']);
});

test('story: exact narration URLs are streamed verbatim and mark the story online', () => {
  const s = toStory(story('chu-cuoi'));
  assert.deepEqual(s.pages[0].sentences[0].audio, {
    en: { uri: `${CDN}/page-01-sentence-01-en_abc123.mp3` },
    vi: { uri: `${CDN}/page-01-sentence-01-vi_def456.mp3` },
  });
  assert.equal(s.online?.audioReady, true);
  assert.equal(s.online?.requiresInternet, true);
});

test('story: a missing clip makes narration unavailable rather than half-streamed', () => {
  const src = story('gap');
  delete src.pages[0].sentences[1].audioUrl!.vi;
  const s = toStory(src);
  assert.equal(s.online?.audioReady, false);
  assert.equal(s.online?.hostProblem, 'missing');
});

test('story: no recordings at all → on-device TTS, not an online story', () => {
  const src = story('little-rabbit-moon', { coverImage: 'rabbit_cover' });
  src.pages = [{ image: 'rabbit_page1', sentences: [{ en: 'Hi.', vi: 'Chào.' }] }];
  const s = toStory(src);
  assert.equal(s.online, undefined);
  assert.equal(s.pages[0].sentences[0].audio, undefined);
  assert.equal(s.coverImage, 'rabbit_cover');
});

test('story: non-https audio or cover URLs are ignored', () => {
  const src = story('unsafe', { coverUrl: 'http://example.org/cover.png' });
  src.pages[0].sentences[0].audioUrl = { en: 'javascript:alert(1)', vi: 'http://example.org/a.mp3' };
  const s = toStory(src);
  assert.equal(s.coverImageSource, undefined);
  assert.equal(s.pages[0].sentences[0].audio, undefined);
});

test('story: cover pictures come from their Cloudinary URL', () => {
  const url = 'https://res.cloudinary.com/dpmczirwo/image/upload/f_auto,q_auto,w_720/v1/free-stories/covers/x_abc123.png';
  assert.deepEqual(toStory(story('x', { coverUrl: url })).coverImageSource, { uri: url });
});

test('order: shelf order follows the given ids, unknown ids last', () => {
  const parsed = parseFreeCatalog(catalog([story('c'), story('a'), story('zzz'), story('b')]));
  assert.deepEqual(storiesFromCatalog(parsed, ['a', 'b', 'c']).map((s) => s.id), ['a', 'b', 'c', 'zzz']);
});

// ─── Never bundled ───────────────────────────────────────────

const entitlements = fs.readFileSync(path.join(ROOT, 'src/constants/entitlements.ts'), 'utf8');
const idList = (name: string) =>
  [...(new RegExp(`${name}[^=]*=\\s*\\[([\\s\\S]*?)\\]`).exec(entitlements)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
const FREE_IDS = [...idList('FREE_STORY_IDS'), ...idList('FREE_ONLINE_STORY_IDS')];

test('free stories are not bundled: no local text, audio, covers or registry entries', () => {
  assert.equal(FREE_IDS.length, 16);
  const registry = fs.readFileSync(path.join(ROOT, 'src/data/stories/storyAssets.generated.ts'), 'utf8');
  const catalogue = fs.readFileSync(path.join(ROOT, 'src/data/stories/index.ts'), 'utf8');
  for (const id of FREE_IDS) {
    assert.ok(!fs.existsSync(path.join(ROOT, 'src/data/stories/content', `${id}.json`)), `${id} content JSON`);
    assert.ok(!fs.existsSync(path.join(ROOT, 'assets/audio', id)), `${id} audio folder`);
    assert.ok(!fs.existsSync(path.join(ROOT, 'assets/images/online-stories', id)), `${id} cover folder`);
    assert.ok(!registry.includes(`'${id}'`), `${id} in storyAssets.generated.ts`);
    assert.ok(!catalogue.includes(`/content/${id}.json`), `${id} imported by src/data/stories`);
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/data/stories/littleRabbit.ts')), 'littleRabbit.ts');
});

test('the catalogue URL is a Cloudinary https URL, declared in one file', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/constants/freeStories.ts'), 'utf8');
  const m = /FREE_STORIES_CATALOG_URL\s*=\s*'([^']+)'/.exec(src);
  assert.ok(m, 'FREE_STORIES_CATALOG_URL declaration');
  assert.match(m[1], /^https:\/\/res\.cloudinary\.com\/dpmczirwo\/raw\/upload\/.+\.json$/);
});
