/// <reference types="node" />
// Streamed narration: the URL helpers in src/utils/onlineAudioUrl.ts and the
// narration policy for streamed clips (fail with a reason, never TTS).
// The free-story catalogue itself is covered by freeStories.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOnlineAudioUrl,
  checkOnlineHost,
  exactAudioUrl,
  normaliseRelativeAudioPath,
} from '../src/utils/onlineAudioUrl.ts';
import { narrateItem, type NarrationFailure, type NarrationItem } from '../src/services/narrationSequence.ts';

const PLACEHOLDER = 'https://REPLACE-WITH-YOUR-HOST.example.com/online-stories';

// ─── Host + URL joining ──────────────────────────────────────

test('host: trailing slashes are removed, scheme lower-cased', () => {
  assert.deepEqual(checkOnlineHost('https://cdn.example.org/stories///'), { ok: true, base: 'https://cdn.example.org/stories' });
  assert.deepEqual(checkOnlineHost('  HTTPS://cdn.example.org  '), { ok: true, base: 'https://cdn.example.org' });
  assert.deepEqual(checkOnlineHost('http://192.168.1.20:8080/'), { ok: true, base: 'http://192.168.1.20:8080' });
});

test('host: missing, placeholder and invalid values are rejected', () => {
  assert.deepEqual(checkOnlineHost(''), { ok: false, reason: 'missing' });
  assert.deepEqual(checkOnlineHost(undefined), { ok: false, reason: 'missing' });
  assert.deepEqual(checkOnlineHost(PLACEHOLDER, PLACEHOLDER), { ok: false, reason: 'placeholder' });
  for (const bad of ['cdn.example.org', 'ftp://cdn.example.org', 'https://', 'https://cdn.example.org/a?x=1', 'https://a b.org', 'https://cdn.example.org/#x']) {
    assert.deepEqual(checkOnlineHost(bad), { ok: false, reason: 'invalid' }, bad);
  }
});

test('join: exactly one slash between host and path, whatever the input', () => {
  const host = checkOnlineHost('https://cdn.example.org/online-stories/');
  const want = 'https://cdn.example.org/online-stories/chiec-o-mau-vang/page-01/sentence-01-en.mp3';
  for (const rel of [
    'chiec-o-mau-vang/page-01/sentence-01-en.mp3',
    '/chiec-o-mau-vang/page-01/sentence-01-en.mp3',
    '///chiec-o-mau-vang/page-01/sentence-01-en.mp3',
  ]) {
    assert.equal(buildOnlineAudioUrl(host, rel), want, rel);
  }
});

test('join: unsafe or empty relative paths and an unconfigured host give no URL', () => {
  const host = checkOnlineHost('https://cdn.example.org');
  for (const rel of ['', '  ', '../secret.mp3', 'a/../b.mp3', 'a//b.mp3', 'https://evil.example/x.mp3', '%2e%2e/x.mp3', 'a/%2E%2E/x.mp3', 'a%2F..%2Fb.mp3', null, undefined]) {
    assert.equal(buildOnlineAudioUrl(host, rel), null, String(rel));
  }
  assert.equal(buildOnlineAudioUrl(checkOnlineHost(PLACEHOLDER, PLACEHOLDER), 'a/b.mp3'), null);
});

test('join: a protocol-relative-looking path stays under the host', () => {
  assert.equal(buildOnlineAudioUrl(checkOnlineHost('https://cdn.example.org'), '//evil.example/x.mp3'), 'https://cdn.example.org/evil.example/x.mp3');
});

test('join: segments are URL-encoded once', () => {
  assert.equal(normaliseRelativeAudioPath('my story/page 01.mp3'), 'my%20story/page%2001.mp3');
  assert.equal(normaliseRelativeAudioPath('my%20story/a.mp3'), 'my%20story/a.mp3');
});

// ─── Narration policy for streamed clips ─────────────────────

const item: NarrationItem = { sentenceIndex: 0, text: 'Hello.', phase: 'en', audio: { uri: 'https://cdn.example.org/a.mp3' } };
const where = { storyId: 'online', pageIndex: 0 };

test('remote clip failure: reported as failed with its reason, no text-to-speech', async () => {
  const spoken: string[] = [];
  const failure: NarrationFailure = { reason: '' };
  const result = await narrateItem(
    item,
    1,
    where,
    {
      playClip: async () => ({ result: 'failed', reason: 'did not start', progress: 0 }),
      speak: async (t) => void spoken.push(t),
      isCurrent: () => true,
      report: () => {},
      fallbackToSpeech: false,
    },
    failure
  );
  assert.equal(result, 'failed');
  assert.equal(failure.reason, 'did not start');
  assert.deepEqual(spoken, []);
});

test('remote sentence without a URL (host not configured): failed, no text-to-speech', async () => {
  const spoken: string[] = [];
  const failure: NarrationFailure = { reason: '' };
  const result = await narrateItem(
    { ...item, audio: undefined },
    1,
    where,
    { playClip: async () => ({ result: 'finished' }), speak: async (t) => void spoken.push(t), isCurrent: () => true, report: () => {}, fallbackToSpeech: false },
    failure
  );
  assert.equal(result, 'failed');
  assert.equal(failure.reason, 'no recording');
  assert.deepEqual(spoken, []);
});

test('bundled default is unchanged: a failed clip still falls back to text-to-speech', async () => {
  const spoken: string[] = [];
  const result = await narrateItem({ ...item, audio: 101 }, 1, where, {
    playClip: async () => ({ result: 'failed', reason: 'x', progress: 0 }),
    speak: async (t) => void spoken.push(t),
    isCurrent: () => true,
    report: () => {},
  });
  assert.equal(result, 'tts');
  assert.deepEqual(spoken, ['Hello.']);
});

// ─── Exact host URLs (Cloudinary Secure URLs) ────────────────

test('exact audio URL is returned verbatim; non-https or malformed values are rejected', () => {
  const u = 'https://res.cloudinary.com/demo/video/upload/v1795350382/a/page-01/sentence-01-en_jmyze9.mp3';
  assert.equal(exactAudioUrl(u), u);
  for (const bad of ['', 'http://res.cloudinary.com/x.mp3', 'res.cloudinary.com/x.mp3', 'https://', 'https://a.com/x y.mp3', undefined, null]) {
    assert.equal(exactAudioUrl(bad as string), null, String(bad));
  }
});
