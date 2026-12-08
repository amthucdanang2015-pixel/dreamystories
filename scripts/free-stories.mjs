#!/usr/bin/env node
// ============================================================
// Free stories → Cloudinary.
//
// The free shelf (FREE_STORY_IDS + FREE_ONLINE_STORY_IDS in
// src/constants/entitlements.ts) is no longer bundled. Its text, metadata
// and narration live in Cloudinary (cloud "dpmczirwo") and the app fetches
// one catalogue file at runtime (src/store/freeStoriesStore.ts).
//
//   node scripts/free-stories.mjs stage
//     Copies the narration MP3s of the bundled free stories into the upload
//     folder ../free-stories/<story-id>/page-NN-sentence-NN-<lang>.mp3 and
//     writes ../free-stories/_source.json (text + metadata of every free
//     story, in shelf order). Also copies the online stories' cover PNGs to
//     ../free-stories/covers/<story-id>.png. Content is read from the app's
//     former local files, or from git HEAD once those have been removed.
//
//   node scripts/free-stories.mjs catalog --urls <urls.json>
//     <urls.json> is an array of the uploaded MP3s' exact Secure URLs,
//     as listed by the Media Library (version + random suffix included).
//     Writes ../free-stories/catalog.json (every free story, in shelf order)
//     and fails if any recorded sentence or cover lacks its exact URL.
//
// Upload layout in Cloudinary (folder "free-stories"):
//   free-stories/<story-id>/page-NN-sentence-NN-<lang>_<suffix>.mp3  (video/upload)
//   free-stories/covers/<story-id>_<suffix>.png              (image/upload)
//   free-stories/catalog_hmx2tm.json (raw/upload; replace in place to update)
// Online free stories keep their existing URLs (<story-id>/page-NN/…).
// ============================================================

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, '../free-stories');
const BUNDLED_CONTENT = 'src/data/stories/content';
const AUDIO = path.join(ROOT, 'assets/audio');
const FOLDER = 'free-stories';
const SCHEMA_VERSION = 1;

const pad = (n) => String(n).padStart(2, '0');

/** "<id>/page-01/sentence-01-en.mp3" → "<id>/page-01-sentence-01-en.mp3".
 *  One flat folder per story, so each story uploads in a single batch. */
const uploadName = (rel) => rel.replace(/\/(page-\d+)\//, '/$1-');

/** Media Library uploads append "_xxxxxx" to the file name. */
const stripSuffix = (publicId) => publicId.replace(/_[a-z0-9]{6}$/, '');

/** Free story ids in shelf order, read from entitlements.ts (single source). */
function freeIds() {
  const src = fs.readFileSync(path.join(ROOT, 'src/constants/entitlements.ts'), 'utf8');
  const list = (name) => {
    const m = new RegExp(`${name}[^=]*=\\s*\\[([\\s\\S]*?)\\]`).exec(src);
    if (!m) throw new Error(`${name} not found in entitlements.ts`);
    return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  };
  return { bundled: list('FREE_STORY_IDS'), online: list('FREE_ONLINE_STORY_IDS') };
}

function readBundledContent(id) {
  const rel = `${BUNDLED_CONTENT}/${id}.json`;
  const abs = path.join(ROOT, rel);
  if (fs.existsSync(abs)) return JSON.parse(fs.readFileSync(abs, 'utf8'));
  // After the local copies are deleted, the repo history still has them.
  return JSON.parse(execFileSync('git', ['show', `HEAD:${rel}`], { cwd: ROOT, encoding: 'utf8' }));
}

async function readLittleRabbit() {
  const file = path.join(ROOT, 'src/data/stories/littleRabbit.ts');
  let source;
  if (fs.existsSync(file)) source = fs.readFileSync(file, 'utf8');
  else source = execFileSync('git', ['show', 'HEAD:src/data/stories/littleRabbit.ts'], { cwd: ROOT, encoding: 'utf8' });
  const tmp = path.join(OUT, '.littleRabbit.tmp.ts');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(tmp, source.replace(/^import .*$/m, ''));
  try {
    const mod = await import(pathToFileURL(tmp).href);
    return mod.LITTLE_RABBIT_STORY;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Same keys and ids buildStory() in src/data/stories/index.ts produced. */
function fromBundledContent(c) {
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    theme: c.theme,
    category: c.category,
    ageRange: c.ageRange,
    duration: c.duration,
    artDirection: c.artDirection,
    coverImage: `${c.id}/cover`,
    pages: c.pages.map((page, pi) => ({
      image: `${c.id}/page-${pad(pi + 1)}`,
      sentences: page.sentences.map(([en, vi], si) => ({
        en,
        vi,
        audio: {
          en: `${c.id}/page-${pad(pi + 1)}/sentence-${pad(si + 1)}-en.mp3`,
          vi: `${c.id}/page-${pad(pi + 1)}/sentence-${pad(si + 1)}-vi.mp3`,
        },
      })),
    })),
  };
}

function fromStoryObject(s) {
  return {
    id: s.id,
    title: s.title,
    description: s.description,
    theme: s.theme,
    category: s.category,
    ageRange: s.ageRange,
    duration: s.duration,
    artDirection: s.art,
    coverImage: s.coverImage,
    pages: s.pages.map((p) => ({ image: p.image, sentences: p.sentences.map(({ en, vi }) => ({ en, vi })) })),
  };
}

function fromOnlineContent(c) {
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    theme: c.theme,
    category: c.category,
    ageRange: c.ageRange,
    duration: c.duration,
    estimatedDurationSec: c.estimatedDurationSec ?? null,
    artDirection: c.artDirection,
    coverImage: `${c.id}/cover`,
    pages: c.pages.map((page, pi) => ({
      image: `${c.id}/page-${pad(pi + 1)}`,
      sentences: page.sentences.map((s) => ({ en: s.en, vi: s.vi, audioUrl: s.audioUrl })),
    })),
  };
}

function readOnlineContent(id) {
  const rel = `src/data/onlineStories/content/${id}.json`;
  const abs = path.join(ROOT, rel);
  if (fs.existsSync(abs)) return JSON.parse(fs.readFileSync(abs, 'utf8'));
  return JSON.parse(execFileSync('git', ['show', `HEAD:${rel}`], { cwd: ROOT, encoding: 'utf8' }));
}

/** Online-story cover PNGs, uploaded as free-stories/covers/<id>.png. */
function stageCover(id) {
  const src = path.join(ROOT, `assets/images/online-stories/${id}/cover.png`);
  if (!fs.existsSync(src)) return false;
  const dst = path.join(OUT, 'covers', `${id}.png`);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return true;
}

async function stage() {
  const { bundled, online } = freeIds();
  fs.mkdirSync(OUT, { recursive: true });
  const stories = [];
  let copied = 0;
  let covers = 0;
  for (const id of bundled) {
    if (id === 'little-rabbit-moon') {
      stories.push(fromStoryObject(await readLittleRabbit()));
      continue;
    }
    const story = fromBundledContent(readBundledContent(id));
    for (const page of story.pages) {
      for (const s of page.sentences) {
        for (const lang of ['en', 'vi']) {
          const rel = s.audio[lang];
          const src = path.join(AUDIO, rel);
          if (!fs.existsSync(src)) {
            // Keep the sentence; it just has no recording in this language.
            console.warn(`missing ${rel}`);
            delete s.audio[lang];
            continue;
          }
          const dst = path.join(OUT, uploadName(rel));
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.copyFileSync(src, dst);
          copied++;
        }
      }
    }
    stories.push(story);
  }
  // Former online stories: narration already lives in Cloudinary (audioUrl);
  // only their cover pictures still need uploading.
  for (const id of online) {
    stories.push(fromOnlineContent(readOnlineContent(id)));
    if (stageCover(id)) covers++;
  }
  fs.writeFileSync(path.join(OUT, '_source.json'), JSON.stringify({ stories }, null, 2) + '\n');
  console.log(`staged ${stories.length} stories, ${copied} MP3s, ${covers} covers → ${OUT}`);
}

/** Cover delivery: resized, best format for the device (Cloudinary f_auto/q_auto). */
const COVER_TRANSFORM = 'f_auto,q_auto,w_720';

function catalog(urlsFile) {
  // urls.json: array of exact Secure URLs copied from the Media Library
  // (narration MP3s under video/upload, cover PNGs under image/upload).
  const audio = {};
  const covers = {};
  for (const u of JSON.parse(fs.readFileSync(urlsFile, 'utf8'))) {
    const a = /^https:\/\/res\.cloudinary\.com\/dpmczirwo\/video\/upload\/v\d+\/(.+)\.mp3$/.exec(u);
    const c = /^https:\/\/res\.cloudinary\.com\/dpmczirwo\/image\/upload\/(v\d+\/(.+))\.png$/.exec(u);
    if (a) {
      const key = stripSuffix(a[1]);
      if (audio[key]) throw new Error(`duplicate upload for ${key}: ${audio[key]} and ${u}`);
      audio[key] = u;
    } else if (c) {
      const key = stripSuffix(c[2]);
      if (covers[key]) throw new Error(`duplicate upload for ${key}: ${covers[key]} and ${u}`);
      covers[key] = `https://res.cloudinary.com/dpmczirwo/image/upload/${COVER_TRANSFORM}/${c[1]}.png`;
    } else {
      throw new Error(`not a dpmczirwo Secure URL: ${u}`);
    }
  }
  const { bundled, online } = freeIds();
  const source = JSON.parse(fs.readFileSync(path.join(OUT, '_source.json'), 'utf8')).stories;
  const errors = [];
  const out = [];
  for (const id of [...bundled, ...online]) {
    const s = structuredClone(source.find((x) => x.id === id));
    if (!s) { errors.push(`${id}: not staged`); continue; }
    for (const page of s.pages) {
      for (const sen of page.sentences) {
        if (sen.audio) {
          sen.audioUrl = {};
          for (const lang of ['en', 'vi']) {
            const rel = sen.audio[lang];
            if (!rel) continue;
            const publicId = `${FOLDER}/${uploadName(rel).replace(/\.mp3$/, '')}`;
            if (audio[publicId]) sen.audioUrl[lang] = audio[publicId];
            else errors.push(`${id}: no Cloudinary URL for ${publicId}`);
          }
          delete sen.audio;
        }
        for (const lang of ['en', 'vi']) {
          const u = sen.audioUrl?.[lang];
          if (u !== undefined && !/^https:\/\/res\.cloudinary\.com\/dpmczirwo\/video\/upload\//.test(u)) {
            errors.push(`${id}: unexpected audio URL ${u}`);
          }
        }
      }
    }
    if (online.includes(id)) {
      const cover = covers[`${FOLDER}/covers/${id}`];
      if (cover) s.coverUrl = cover;
      else errors.push(`${id}: no Cloudinary URL for ${FOLDER}/covers/${id}`);
    }
    out.push(s);
  }
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  const catalogJson = { schemaVersion: SCHEMA_VERSION, updatedAt: new Date().toISOString(), stories: out };
  fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(catalogJson) + '\n');
  const sentences = out.reduce((n, s) => n + s.pages.reduce((m, p) => m + p.sentences.length, 0), 0);
  console.log(`catalog.json: ${out.length} stories, ${sentences} sentences (${bundled.length} former bundled + ${online.length} online)`);
}

/**
 * Byte size of every narration URL in ../free-stories/catalog.json (HTTP HEAD),
 * written to src/data/freeStories/audioSizes.generated.ts so the app can check
 * free space before a download. Keyed by URL: a story added to the catalogue
 * later simply falls back to an estimate in the app.
 */
async function sizes() {
  const cat = JSON.parse(fs.readFileSync(path.join(OUT, 'catalog.json'), 'utf8'));
  const urls = [...new Set(cat.stories.flatMap((s) => s.pages.flatMap((p) => p.sentences.flatMap((x) => Object.values(x.audioUrl ?? {})))))];
  const out = {};
  const errors = [];
  const queue = [...urls];
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      while (queue.length) {
        const u = queue.pop();
        try {
          const res = await fetch(u, { method: 'HEAD' });
          const n = Number(res.headers.get('content-length'));
          if (!res.ok || !(n > 0)) throw new Error(`HTTP ${res.status}, length ${n}`);
          out[u] = n;
        } catch (e) {
          errors.push(`${u}: ${e.message}`);
        }
      }
    })
  );
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  let ts = `// AUTO-GENERATED by scripts/free-stories.mjs sizes — do not edit by hand.\n`;
  ts += `// Byte size of each free-story narration URL (HTTP HEAD on the catalogue), used\n`;
  ts += `// to check free space before a download. Unknown URLs are estimated in the app.\n\n`;
  ts += `export const FREE_AUDIO_BYTES: Record<string, number> = {\n`;
  for (const u of Object.keys(out).sort()) ts += `  '${u}': ${out[u]},\n`;
  ts += `};\n`;
  fs.writeFileSync(path.join(ROOT, 'src/data/freeStories/audioSizes.generated.ts'), ts);
  console.log(`audioSizes.generated.ts: ${urls.length} URLs, ${Object.values(out).reduce((a, b) => a + b, 0)} bytes`);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'stage') await stage();
else if (cmd === 'catalog') catalog(rest[rest.indexOf('--urls') + 1]);
else if (cmd === 'sizes') await sizes();
else {
  console.error('usage: node scripts/free-stories.mjs stage | catalog --urls <urls.json> | sizes');
  process.exit(1);
}
