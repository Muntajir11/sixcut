// The posting queue and the library file: the parts where a mistake would post twice, post late, or lose data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sixcut-queue-'));
process.env.SIXCUT_DATA = DATA;
process.env.FFMPEG_PATH = path.join(DATA, 'no-ffmpeg'); // nothing is rendered or uploaded in these tests
process.env.FFPROBE_PATH = path.join(DATA, 'no-ffprobe');
const { db } = await import('../src/store.mjs');
const jobs = await import('../src/pipeline.mjs');
const { postText } = await import('../src/targets.mjs');
const { isOffline } = await import('../src/platforms/net.mjs');

// One connected YouTube channel and one video that is ready, with a single clip.
db.settings.google.tokens = { refresh_token: 'test', access_token: 'test', expires_at: Date.now() + 3600e3 };
db.settings.google.channel = { id: 'channel-A', title: 'Test' };
const video = (name) => {
  const p = {
    id: name, name, source: path.join(DATA, `${name}.mp4`), status: 'ready', autopilot: 'off', createdAt: Date.now(),
    info: { duration: 120, hasAudio: false, width: 1920, height: 1080, fps: 30, bytes: 1 }, silences: [], wave: [],
    clips: [{ id: 'c1', title: '', start: 5, end: 35 }], options: { reframe: 'blur', captions: 'off', normalize: false, trimSilence: false },
    targets: { youtube_video: true, youtube_short: true, facebook_video: true }, meta: { title: name, description: '', tags: [], privacy: 'private', overrides: {} }, outputs: {},
  };
  db.projects.push(p);
  return p;
};
const postsOf = (p) => db.posts.filter((x) => x.projectId === p.id);

test('asking twice never queues a post twice', () => {
  const p = video('twice');
  const first = jobs.createPosts(p, {});
  assert.equal(first.created.length, 2, 'the full video and its one clip, to the one connected platform');
  assert.ok(first.skipped.some((s) => s.target === 'facebook_video' && /not connected/.test(s.reason)));
  const second = jobs.createPosts(p, {});
  assert.equal(second.created.length, 0);
  assert.equal(postsOf(p).length, 2);
});

test('a cancelled post stays cancelled unless it is asked for by name', () => {
  const p = video('cancel');
  jobs.createPosts(p, {});
  const short = postsOf(p).find((x) => x.target === 'youtube_short');
  short.status = 'canceled';
  assert.equal(jobs.createPosts(p, {}).created.length, 0);
  assert.equal(short.status, 'canceled');
  assert.equal(jobs.createPosts(p, { only: ['youtube_short'] }).created[0], short);
  assert.equal(short.status, 'queued');
});

test('a post remembers the account it was queued for and when it was asked for', () => {
  const p = video('stamp');
  const before = Date.now();
  const [post] = jobs.createPosts(p, { only: ['youtube_video'] }).created;
  assert.equal(post.account, 'channel-A');
  assert.ok(post.queuedAt >= before);
  assert.equal(post.tries, 0);
});

test('a staggered schedule gives each post its platform time', () => {
  const p = video('later');
  const at = Date.now() + 86400e3;
  const { created } = jobs.createPosts(p, { scheduledAt: at, stagger: 60 });
  assert.ok(created.every((x) => x.scheduledAt === at), 'YouTube goes first, at the chosen time');
});

test('the same file is the same video; a new export under the old name is a new one', () => {
  const file = path.join(DATA, 'episode.mp4');
  fs.writeFileSync(file, 'first export');
  const a = jobs.createProject(file);
  assert.equal(jobs.createProject(file), a);
  fs.writeFileSync(file, 'second export, a different size');
  const b = jobs.createProject(file);
  assert.notEqual(b.id, a.id);
});

test('text limits are counted the way YouTube counts them', () => {
  const p = { meta: { title: '😀'.repeat(120), description: 'অ'.repeat(3000), tags: [], overrides: {} } };
  const text = postText(p, 'youtube_video');
  assert.equal(Array.from(text.title).length, 100);
  assert.ok(!text.title.includes('\uFFFD') && text.title.endsWith('😀'), 'no emoji cut in half');
  assert.ok(Buffer.byteLength(text.description) <= 5000);
});

test('no internet is told apart from a refusal by the platform', () => {
  assert.ok(isOffline(Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }) })));
  assert.ok(isOffline(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })));
  assert.ok(!isOffline(new Error('The request cannot be completed because you have exceeded your quota.')));
});

test('a library that cannot be read stops the app instead of starting blank', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sixcut-bad-'));
  fs.writeFileSync(path.join(dir, 'db.json'), '{"projects": [');
  fs.writeFileSync(path.join(dir, 'db.json.bak'), 'also not JSON');
  process.env.SIXCUT_DATA = dir;
  const bad = await import('../src/store.mjs?unreadable');
  assert.match(bad.fatal, /could not read its library/);
  bad.saveNow();
  assert.equal(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'), '{"projects": [', 'the damaged file is left as it was');

  // A damaged main file with a good copy from the save before it: the copy is used, the damaged file is kept.
  const half = fs.mkdtempSync(path.join(os.tmpdir(), 'sixcut-half-'));
  fs.writeFileSync(path.join(half, 'db.json'), '{"projects": [');
  fs.writeFileSync(path.join(half, 'db.json.bak'), JSON.stringify({ projects: [{ id: 'kept' }], posts: [], folders: [], settings: {} }));
  process.env.SIXCUT_DATA = half;
  const ok = await import('../src/store.mjs?half');
  assert.equal(ok.fatal, null);
  assert.equal(ok.db.projects[0].id, 'kept');
  assert.ok(fs.readdirSync(half).some((n) => n.startsWith('db.json.damaged-')));
  process.env.SIXCUT_DATA = DATA;
});
