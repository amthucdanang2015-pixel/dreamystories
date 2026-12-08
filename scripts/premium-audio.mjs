#!/usr/bin/env node
// ============================================================
// Premium narration → Cloudinary.
//
// Premium story text and illustrations stay bundled; their narration MP3s
// are hosted on Cloudinary (cloud "dpmczirwo", folder "premium-stories") so
// the app bundle stays small. The app streams them (Premium) or plays the
// copies downloaded for offline listening (src/services/downloads).
//
//   node scripts/premium-audio.mjs stage
//     Copies assets/audio/<id>/page-NN/sentence-NN-<lang>.mp3 into the upload
//     folder ../premium-stories/<id>/page-NN-sentence-NN-<lang>.mp3
//     (one flat folder per story = one Media Library folder per story).
//
//   node scripts/premium-audio.mjs urls --urls ../premium-stories/urls.json [--verify]
//     <urls.json> is an array of the uploaded MP3s' exact Secure URLs
//     (version + Media Library suffix included). Maps every URL back to its
//     story / page / sentence / language, fails on unknown, duplicate or
//     missing uploads, and writes src/data/stories/premiumAudio.generated.ts.
//     --verify also downloads every URL and compares it byte-for-byte with
//     the local MP3 (assets/audio) it was uploaded from.
//
// Upload layout (folder "premium-stories", video/upload):
//   premium-stories/<story-id>/page-NN-sentence-NN-<lang>_<suffix>.mp3
// ============================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, '../premium-stories');
const CONTENT_DIR = path.join(ROOT, 'src/data/stories/content');
const AUDIO = path.join(ROOT, 'assets/audio');
const GENERATED = path.join(ROOT, 'src/data/stories/premiumAudio.generated.ts');
const FOLDER = 'premium-stories';
const LANGS = ['en', 'vi'];
const pad = (n) => String(n).padStart(2, '0');

const URL_RE = new RegExp(
  `^https://res\\.cloudinary\\.com/dpmczirwo/video/upload/v\\d+/${FOLDER}/([a-z0-9-]+)/page-(\\d{2})-sentence-(\\d{2})-(en|vi)_[a-z0-9]{6}\\.mp3$`
);

function readStories() {
  return fs
    .readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, f), 'utf8')))
    .sort((a, b) => a.id.localeCompare(b.id));
}

const localAudio = (id, p, s, lang) => path.join(AUDIO, id, `page-${pad(p)}`, `sentence-${pad(s)}-${lang}.mp3`);

function stage() {
  let n = 0;
  for (const story of readStories()) {
    story.pages.forEach((page, pi) =>
      page.sentences.forEach((_, si) => {
        for (const lang of LANGS) {
          const src = localAudio(story.id, pi + 1, si + 1, lang);
          if (!fs.existsSync(src)) continue;
          const dst = path.join(OUT, story.id, `page-${pad(pi + 1)}-sentence-${pad(si + 1)}-${lang}.mp3`);
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.copyFileSync(src, dst);
          n++;
        }
      })
    );
  }
  console.log(`staged ${n} MP3s → ${OUT}`);
}

const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');

async function urls(file, verify) {
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  const stories = readStories();
  const byId = new Map(stories.map((s) => [s.id, s]));
  const errors = [];
  /** storyId → sentenceId → { en, vi } */
  const map = {};
  const seen = new Map();

  for (const u of list) {
    const m = URL_RE.exec(u);
    if (!m) { errors.push(`not a premium-stories Secure URL: ${u}`); continue; }
    const [, id, p, s, lang] = m;
    const story = byId.get(id);
    const page = story?.pages[Number(p) - 1];
    if (!story) { errors.push(`unknown story ${id}: ${u}`); continue; }
    if (!page || !page.sentences[Number(s) - 1]) { errors.push(`no sentence page-${p}/sentence-${s} in ${id}: ${u}`); continue; }
    const key = `${id}/p${p}-s${s}/${lang}`;
    if (seen.has(key)) { errors.push(`duplicate upload for ${key}: ${seen.get(key)} and ${u}`); continue; }
    seen.set(key, u);
    ((map[id] ??= {})[`p${p}-s${s}`] ??= {})[lang] = u;
  }

  // Every recording that exists locally must have been uploaded.
  let recorded = 0;
  let missingRecordings = 0;
  for (const story of stories) {
    story.pages.forEach((page, pi) =>
      page.sentences.forEach((_, si) => {
        for (const lang of LANGS) {
          const key = `${story.id}/p${pad(pi + 1)}-s${pad(si + 1)}/${lang}`;
          if (fs.existsSync(localAudio(story.id, pi + 1, si + 1, lang))) {
            recorded++;
            if (!seen.has(key)) errors.push(`recorded but not uploaded: ${key}`);
          } else {
            missingRecordings++;
          }
        }
      })
    );
  }

  if (verify && errors.length === 0) {
    let ok = 0;
    const entries = [...seen.entries()];
    const worker = async () => {
      while (entries.length) {
        const [key, u] = entries.pop();
        const [id, ps, lang] = key.split('/');
        const [, p, s] = /^p(\d+)-s(\d+)$/.exec(ps);
        try {
          const res = await fetch(u);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const remote = Buffer.from(await res.arrayBuffer());
          const local = fs.readFileSync(localAudio(id, Number(p), Number(s), lang));
          if (md5(remote) !== md5(local)) throw new Error('content differs from the local MP3');
          ok++;
        } catch (e) {
          errors.push(`${key}: ${e.message} (${u})`);
        }
      }
    };
    await Promise.all(Array.from({ length: 12 }, worker));
    console.log(`verified ${ok}/${seen.size} URLs (HTTP 200, byte-identical to assets/audio)`);
  }

  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }

  let ts = `// AUTO-GENERATED by scripts/premium-audio.mjs — do not edit by hand.\n`;
  ts += `// Exact Cloudinary Secure URLs of the premium narration, keyed by stable\n`;
  ts += `// story id → sentence id ("pNN-sNN") → language. Sentences without a\n`;
  ts += `// recording are absent (read with on-device voices). See docs/OFFLINE_AUDIO.md.\n\n`;
  ts += `export const PREMIUM_AUDIO_URLS: Record<string, Record<string, { en?: string; vi?: string }>> = {\n`;
  for (const id of Object.keys(map).sort()) {
    ts += `  '${id}': {\n`;
    for (const sid of Object.keys(map[id]).sort()) {
      const v = map[id][sid];
      ts += `    '${sid}': { ${LANGS.filter((l) => v[l]).map((l) => `${l}: '${v[l]}'`).join(', ')} },\n`;
    }
    ts += `  },\n`;
  }
  ts += `};\n\n`;
  // Exact sizes (the uploads are byte-identical to assets/audio, checked by --verify),
  // used to check free space before a download.
  ts += `/** Bytes of each premium narration URL. */\n`;
  ts += `export const PREMIUM_AUDIO_BYTES: Record<string, number> = {\n`;
  for (const [key, u] of [...seen.entries()].sort()) {
    const [id, ps, lang] = key.split('/');
    const [, p, s] = /^p(\d+)-s(\d+)$/.exec(ps);
    ts += `  '${u}': ${fs.statSync(localAudio(id, Number(p), Number(s), lang)).size},\n`;
  }
  ts += `};\n`;
  fs.writeFileSync(GENERATED, ts);
  console.log(
    `premiumAudio.generated.ts: ${seen.size} URLs for ${Object.keys(map).length} stories ` +
      `(${recorded} recordings, ${missingRecordings} sentence/language slots without a recording)`
  );
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'stage') stage();
else if (cmd === 'urls') await urls(rest[rest.indexOf('--urls') + 1], rest.includes('--verify'));
else {
  console.error('usage: node scripts/premium-audio.mjs stage | urls --urls <urls.json> [--verify]');
  process.exit(1);
}
