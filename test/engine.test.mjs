import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

// Keep the test run away from the real database.
process.env.SIXCUT_DATA = path.join(os.tmpdir(), `sixcut-test-${process.pid}`);

const { parseLevels, findSilences, pickClips, keepIntervals, snapToSentences } = await import('../src/analyze.mjs');
const { buildRender } = await import('../src/render.mjs');
const { postText, limitProblem, COVERED, COVERED_ALL, staggerTimes } = await import('../src/targets.mjs');
const { checkLicense, signLicense } = await import('../src/premium/license.mjs');
const { srtToText, parseSrt } = await import('../src/captions.mjs');

// 10 samples per second: `loud` seconds of speech, then `quiet` seconds of room noise, repeated.
const talk = (pattern) => pattern.flatMap(([seconds, db]) => Array(Math.round(seconds * 10)).fill(db));

test('parseLevels reads ffmpeg output and survives -inf', () => {
  assert.deepEqual(parseLevels('frame:0 pts:0\nlavfi.astats.Overall.RMS_level=-21.5\nframe:1\nlavfi.astats.Overall.RMS_level=-inf\n'), [-21.5, -90]);
});

test('findSilences finds pauses and ignores short gaps', () => {
  const levels = talk([[5, -20], [2, -70], [5, -20], [0.3, -70], [5, -20]]);
  assert.deepEqual(findSilences(levels), [{ start: 5, end: 7 }]);
});

test('pickClips returns the whole video when it is already short', () => {
  assert.deepEqual(pickClips([], [], 42), [{ start: 0, end: 42 }]);
  assert.deepEqual(pickClips([], [], 2), []);
});

test('pickClips starts on speech, ends on a pause, and never overlaps', () => {
  // 8 blocks of 28 s speech + 2 s pause = 240 s; the 3rd and 6th blocks are loudest.
  const levels = talk([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [[28, i === 2 || i === 5 ? -12 : -25], [2, -70]]));
  const silences = findSilences(levels);
  const clips = pickClips(levels, silences, 240, { count: 2 });
  assert.deepEqual(clips, [{ start: 60, end: 88 }, { start: 150, end: 178 }]);
});

test('keepIntervals cuts silences but leaves padding around speech', () => {
  const keeps = keepIntervals(0, 20, [{ start: 5, end: 7 }, { start: 12, end: 15 }]);
  assert.deepEqual(keeps, [[0, 5.15], [6.85, 12.15], [14.85, 20]]);
  assert.deepEqual(keepIntervals(6, 10, [{ start: 5, end: 7 }]), [[6.85, 10]]);
});

test('buildRender reframes, cuts and caps the bitrate', () => {
  const info = { width: 1920, height: 1080, fps: 29.97, hasAudio: true };
  const { args, duration } = buildRender({
    src: 'in.mp4', info, keeps: [[10, 20], [25, 40]], profile: 'vertical', mode: 'blur',
    normalize: true, srt: 'c.srt', maxBytes: 300 * 1024 * 1024, out: 'o.mp4',
  });
  assert.equal(duration, 25);
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.match(graph, /select='between\(t,0,10\)\+between\(t,15,30\)'/);
  assert.match(graph, /boxblur/);
  assert.match(graph, /subtitles=c\.srt/);
  assert.match(graph, /loudnorm=I=-14/);
  assert.deepEqual(args.slice(0, 6), ['-ss', '10', '-t', '30', '-i', 'in.mp4']);

  const same = buildRender({ src: 'in.mp4', info, keeps: [[0, 900]], profile: 'landscape', mode: 'crop', normalize: false, srt: null, maxBytes: 300 * 1024 * 1024, out: 'o.mp4' });
  const g2 = same.args[same.args.indexOf('-filter_complex') + 1];
  assert.doesNotMatch(g2, /select|crop|loudnorm/);
  // 15 minutes into 300 MB leaves about 2.3 Mbit/s for video.
  assert.ok(Number(same.args[same.args.indexOf('-maxrate') + 1]) < 2_400_000);
});

test('postText shapes text for each platform', () => {
  const project = { meta: { title: 'My <b>video</b>', description: 'About it', tags: ['content plan', '#weekly'], overrides: { facebook_video: { title: 'FB title' } } } };
  assert.deepEqual(postText(project, 'youtube_video'), { title: 'My bvideo/b', description: 'About it', tags: ['content plan', 'weekly'] });
  assert.equal(postText(project, 'youtube_short', { title: 'Clip one' }).title, 'Clip one');
  assert.equal(postText(project, 'youtube_short', { title: '' }).title, 'My bvideo/b');
  assert.deepEqual(postText(project, 'facebook_video'), { title: 'FB title', description: 'About it\n\n#contentplan #weekly' });
  assert.equal(postText(project, 'instagram_reel', { title: 'Clip one' }).caption, 'Clip one\n\nAbout it\n\n#contentplan #weekly');
  // Hashtags keep letters and vowel signs of any script.
  const bn = { meta: { title: 'ভিডিও', description: '', tags: ['কন্টেন্ট প্ল্যান'], overrides: { facebook_video: { description: '' } } } };
  assert.equal(postText(bn, 'facebook_video').description, '#কন্টেন্টপ্ল্যান');
  const long = { meta: { title: 't', description: 'x'.repeat(3000), tags: ['a1'], overrides: {} } };
  const caption = postText(long, 'instagram_video').caption;
  assert.ok(caption.length <= 2200 && caption.endsWith('#a1'));
});

test('limitProblem enforces platform limits', () => {
  assert.equal(limitProblem('facebook_reel', { duration: 60, bytes: 1e6 }), null);
  assert.match(limitProblem('facebook_reel', { duration: 120, bytes: 1e6 }), /at most 90 s/);
  assert.match(limitProblem('youtube_short', { duration: 200, bytes: 1e6 }), /at most 3 min/);
  assert.match(limitProblem('instagram_reel', { duration: 60, bytes: 400 * 1024 * 1024 }), /300 MB/);
});

test('licence keys verify offline and reject tampering', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const key = signLicense({ id: 'c1', plan: 'pro' }, privateKey);
  assert.deepEqual(checkLicense(key, publicKey), { valid: true, plan: 'pro', id: 'c1', expires: undefined });
  assert.equal(checkLicense(key).valid, false, 'a key signed by someone else must not pass the real public key');
  assert.equal(checkLicense(key.replace(/\.(.)/, (m, c) => '.' + (c === 'A' ? 'B' : 'A')), publicKey).valid, false, 'a changed signature must fail');
  assert.equal(checkLicense(signLicense({ id: 'c1', plan: 'pro', expires: '2020-01-01' }, privateKey), publicKey).valid, false);
  assert.equal(checkLicense('').valid, false);
});

test('srtToText keeps only the words', () => {
  assert.equal(srtToText('1\n00:00:00,000 --> 00:00:02,000\nHello there\n\n2\n00:00:02,000 --> 00:00:04,000\nfriend\n'), 'Hello there friend');
});

test('vertical captions are placed clear of every platform\'s buttons', () => {
  assert.deepEqual(COVERED_ALL, { top: 288, bottom: 672, left: 65, right: 192 });
  const { args } = buildRender({ src: 'in.mp4', info: { width: 1080, height: 1920, fps: 30, hasAudio: true }, keeps: [[0, 20]], profile: 'vertical', mode: 'blur', normalize: false, srt: 'c.srt', maxBytes: 0, out: 'o.mp4' });
  const style = args[args.indexOf('-filter_complex') + 1];
  const px = (name, of, canvas) => (Number(new RegExp(name + '=(\\d+)').exec(style)[1]) / canvas) * of;
  // The bottom of the caption block must sit above the tallest bottom cover on any platform.
  for (const c of Object.values(COVERED)) {
    assert.ok(px('MarginV', 1920, 288) >= c.bottom);
    assert.ok(px('MarginL', 1080, 384) >= c.left);
    assert.ok(px('MarginR', 1080, 384) >= c.right);
  }
});

test('YouTube verdict only says live when YouTube has processed the video', async () => {
  const { verdict } = await import('../src/platforms/youtube.mjs');
  const v = (status) => ({ status });
  assert.equal(verdict(undefined, 'public').state, 'processing');
  assert.equal(verdict(v({ uploadStatus: 'uploaded', privacyStatus: 'public' }), 'public').state, 'processing');
  assert.deepEqual(verdict(v({ uploadStatus: 'processed', privacyStatus: 'private' }), 'private'), { state: 'live', text: 'Confirmed live on YouTube (private)' });
  assert.match(verdict(v({ uploadStatus: 'processed', privacyStatus: 'private' }), 'public').text, /it is private, not public/);
  assert.match(verdict(v({ uploadStatus: 'rejected', rejectionReason: 'duplicate' }), 'public').text, /rejected this video \(duplicate\)/);
  assert.equal(verdict(v({ uploadStatus: 'failed', failureReason: 'codec' }), 'public').state, 'problem');
});

test('parseSrt reads timings and words', () => {
  assert.deepEqual(parseSrt('0\n00:00:01,500 --> 00:00:03,250\nHello there.\n\n1\n00:01:02,000 --> 00:01:04,000\nSecond\nline\n'),
    [{ s: 1.5, e: 3.25, t: 'Hello there.' }, { s: 62, e: 64, t: 'Second line' }]);
});

test('snapToSentences never leaves a clip cutting someone off mid-sentence', () => {
  const segs = [
    { s: 0, e: 2, t: 'Welcome back.' }, { s: 2.5, e: 5, t: 'Today I want to show' }, { s: 5, e: 8, t: 'you a trick.' },
    { s: 9, e: 12, t: 'It is simple' }, { s: 12, e: 15, t: 'and it works!' }, { s: 16, e: 30, t: 'Far away sentence.' },
  ];
  // Starts mid-sentence at 4 s and ends mid-sentence at 13 s: both move to the nearest boundary.
  assert.deepEqual(snapToSentences([{ start: 4, end: 13 }], segs), [{ start: 2.5, end: 15 }]);
  // No boundary within reach: left alone. No transcript: left alone.
  assert.deepEqual(snapToSentences([{ start: 22, end: 24.5 }], segs, { reach: 1 }), [{ start: 22, end: 24.5 }]);
  assert.deepEqual(snapToSentences([{ start: 4, end: 13 }], []), [{ start: 4, end: 13 }]);
});

test('proof report lists only posted items and escapes text', async () => {
  const { proofReport } = await import('../src/premium/report.mjs');
  const html = proofReport({ meta: { title: 'A <b>title</b>' } }, [
    { status: 'published', targetName: 'YouTube video', title: 'T', url: 'https://youtu.be/x', publishedAt: 1, check: { state: 'live', confirmedAt: 2 } },
    { status: 'failed', targetName: 'Facebook Reel', title: 'hidden', url: null },
  ]);
  assert.match(html, /A &lt;b&gt;title&lt;\/b&gt;/);
  assert.match(html, /Confirmed by the platform/);
  assert.match(html, /1 post /);
  assert.doesNotMatch(html, /hidden/);
});

test('staggered scheduling spreads platforms in a fixed order', () => {
  const hour = 3600_000;
  const base = Date.UTC(2027, 0, 5, 9, 0);
  // Instagram connected first in the list, but YouTube always goes out first.
  assert.deepEqual(staggerTimes(['instagram', 'youtube', 'facebook'], base, 60), { youtube: base, facebook: base + hour, instagram: base + 2 * hour });
  assert.deepEqual(staggerTimes(['facebook', 'instagram'], base, 30), { facebook: base, instagram: base + 1800_000 });
  // No gap: all at the same time. No time and no gap: all now.
  assert.deepEqual(staggerTimes(['youtube', 'instagram'], base, 0), { youtube: base, instagram: base });
  assert.deepEqual(staggerTimes(['youtube', 'instagram'], null, 0), { youtube: null, instagram: null });
  // A gap with no start time means: the first now, the rest later.
  assert.deepEqual(staggerTimes(['youtube', 'facebook'], null, 15, 1000), { youtube: null, facebook: 1000 + 15 * 60_000 });
});
