// The job loop. Two workers, one job each at a time: one for the CPU (analyse, render) and one
// for uploads, so a long render never delays a scheduled post. All state is in the database,
// which makes the loop safe to stop and restart at any point.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, save, saveNow, newId, projectDir, getProject } from './store.mjs';
import { ffmpeg, probe } from './ffmpeg.mjs';
import { measureLevels, findSilences, pickClips, snapToSentences, keepIntervals, waveform } from './analyze.mjs';
import { buildRender } from './render.mjs';
import { ensureModel, transcribe, parseSrt, speechEngine } from './captions.mjs';
import { TARGETS, limitProblem, postText, staggerTimes } from './targets.mjs';
import * as youtube from './platforms/youtube.mjs';
import * as meta from './platforms/meta.mjs';
import { isOffline } from './platforms/net.mjs';
import { notify } from './notices.mjs';

const MISSED_AFTER = 6 * 3600 * 1000; // a post this overdue is held for the person instead of sent
const RETRIES = 5;                    // tries for a post that could not reach the platform at all

/** The channel, Page or Instagram account a post to this platform would land on right now. */
const accountOf = (platform) => (platform === 'youtube' ? youtube.accountId() : meta.accountId(platform));
/** Size and date of a file, to tell a new export from the one already in the library. */
export function fileStamp(file) {
  try { const st = fs.statSync(file); return `${st.size}:${Math.round(st.mtimeMs)}`; } catch { return null; }
}
const titleOf = (project) => project?.meta.title || project?.name || 'A video';

export const VIDEO_EXT = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v']);

export const connections = () => ({
  youtube: youtube.connected(), facebook: meta.facebookConnected(), instagram: meta.instagramConnected(),
});

/** Register a video file that already sits on this computer. Nothing is copied. */
export function createProject(source, { autopilot = 'off', copied = false } = {}) {
  source = path.resolve(source);
  if (!VIDEO_EXT.has(path.extname(source).toLowerCase())) throw new Error('That file type is not a supported video.');
  if (!fs.existsSync(source)) throw new Error(`File not found: ${source}`);
  const stamp = fileStamp(source);
  // The same file again is the same video. A new export under an old name is a new one.
  const existing = db.projects.find((p) => p.source === source && (!p.stamp || p.stamp === stamp));
  if (existing) return existing;
  const d = db.settings.defaults;
  const name = path.basename(source, path.extname(source));
  const project = {
    id: newId(), name, source, stamp, copied, autopilot, createdAt: Date.now(),
    status: 'new', error: null, info: null, silences: [], wave: [], clips: [],
    options: { ...d.options }, targets: { ...d.targets },
    meta: { title: name.replace(/[_-]+/g, ' ').trim(), description: d.description, tags: [...d.tags], privacy: d.privacy, overrides: {} },
    outputs: {},
  };
  db.projects.unshift(project);
  save();
  kick();
  return project;
}

export function deleteProject(id) {
  const project = getProject(id);
  if (!project) return;
  for (const [key, run] of running) if (key.startsWith(`${id}:`)) run.abort();
  db.projects = db.projects.filter((p) => p.id !== id);
  // Published posts stay in history, and so does one that is mid-upload, so its result is still recorded.
  // Anything not yet started goes with the project.
  db.posts = db.posts.filter((p) => p.projectId !== id || p.status === 'published' || p.status === 'uploading');
  remove(projectDir(id));
  // Only files Sixcut copied in itself are removed. A video in the user's own folder is never touched.
  if (project.copied) remove(project.source);
  save();
}

async function analyze(project) {
  project.status = 'analyzing';
  const dir = projectDir(project.id);
  project.info = await probe(project.source);
  const { duration, hasAudio } = project.info;
  await ffmpeg(['-ss', String(Math.min(duration * 0.1, 10)), '-i', project.source,
    '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', 'thumb.jpg'], { cwd: dir }).catch(() => {});
  const levels = hasAudio ? await measureLevels(project.source, dir) : [];
  project.silences = findSilences(levels);
  project.wave = waveform(levels);
  const words = hasAudio ? await listen(project, dir) : [];
  // Re-analysing keeps clips the user has already edited.
  if (!project.clips.length) {
    project.clips = snapToSentences(pickClips(levels, project.silences, duration), words)
      .map((c) => ({ id: newId(), title: '', ...c }));
  }
  project.status = 'ready';
  if (project.autopilot !== 'off') {
    const publish = project.autopilot === 'publish';
    // Autopilot acts once, when the video first arrives. Analysing it again later never publishes by itself.
    project.autopilot = 'off';
    planOutputs(project);
    // "Post when it is ready" is only good for a few hours. If Sixcut was closed in between, posting
    // now would be at a moment nobody chose, so the video waits for the person instead.
    const asked = project.schedule?.askedAt ?? project.createdAt;
    if (publish && Date.now() - asked > MISSED_AFTER) {
      project.missed = 'Sixcut was closed before this video was ready, so nothing was posted. Press Post when you want it to go out.';
      notify('A video was not posted', `${titleOf(project)}: Sixcut was closed before it was ready.`);
    } else if (publish) createPosts(project, project.schedule ?? {});
    delete project.schedule;
  }
}

export const transcriptFile = (project) => path.join(projectDir(project.id), 'transcript.json');

/** Write down what is said, with timings, so clips can be cut by reading instead of scrubbing. */
async function listen(project, dir) {
  try {
    if (!(await speechEngine())) return [];
    const model = db.settings.whisperModel;
    await ensureModel(model);
    if (!(await transcribe({ src: project.source, dir, keeps: [[0, project.info.duration]], model, outName: 'full.srt' }))) return [];
    const words = parseSrt(fs.readFileSync(path.join(dir, 'full.srt'), 'utf8'));
    fs.writeFileSync(transcriptFile(project), JSON.stringify(words));
    return words;
  } catch (e) {
    // A video is still usable without its transcript.
    console.error(`Could not transcribe ${project.name}: ${e.message}`);
    return [];
  }
}

const segmentOf = (project, clipId) => (clipId === 'full'
  ? { id: 'full', start: 0, end: project.info.duration }
  : project.clips.find((c) => c.id === clipId));

// Without a way to hear speech on this computer, videos still render, just uncaptioned.
let whisper = true;
speechEngine().then((engine) => { whisper = Boolean(engine); });
const wantsCaptions = (project, clipId) =>
  whisper && project.info.hasAudio && (project.options.captions === 'all' || (project.options.captions === 'clips' && clipId !== 'full'));

const keepsOf = (project, seg) => (project.options.trimSilence
  ? keepIntervals(seg.start, seg.end, project.silences) : [[seg.start, seg.end]]);

/** Why this stretch cannot go to this target (too long or too short for the platform), or null. */
function fitProblem(project, targetId, seg) {
  const duration = keepsOf(project, seg).reduce((n, [a, b]) => n + b - a, 0);
  return limitProblem(targetId, { duration, bytes: 0 });
}

/** Work out which files the enabled targets need and queue the ones that are missing or stale. */
export function planOutputs(project) {
  const wanted = new Set();
  for (const [targetId, on] of Object.entries(project.targets)) {
    const t = TARGETS[targetId];
    if (!on || !t) continue;
    for (const seg of t.kind === 'full' ? [segmentOf(project, 'full')] : project.clips) {
      // Do not spend an hour encoding a file the platform would reject for its length.
      if (fitProblem(project, targetId, seg)) continue;
      const key = `${t.profile}-${seg.id}`;
      wanted.add(key);
      const o = project.options;
      const captions = wantsCaptions(project, seg.id);
      const sig = crypto.createHash('sha1').update(JSON.stringify([
        seg.start, seg.end, o.reframe, o.normalize, o.trimSilence, captions, captions && db.settings.whisperModel,
        'captions-clear-of-buttons', // bump when rendering changes, so older files are made again
      ])).digest('hex').slice(0, 12);
      const old = project.outputs[key];
      if (!old || old.sig !== sig || old.status === 'error') {
        running.get(`${project.id}:${key}`)?.abort(); // the file being made is already out of date
        project.outputs[key] = { key, profile: t.profile, clipId: seg.id, sig, status: 'pending', progress: 0, stage: '', file: old?.file };
      }
    }
  }
  // Drop files for clips that no longer exist.
  for (const key of Object.keys(project.outputs)) {
    if (!wanted.has(key) && !segmentOf(project, project.outputs[key].clipId)) {
      remove(outputFile(project, key));
      delete project.outputs[key];
    }
  }
  save();
  kick();
}

/** The thumbnail file of a video, or null when the platforms are left to pick a frame. */
export const coverFile = (project) => (project.meta.cover ? path.join(projectDir(project.id), 'cover.jpg') : null);

/** Set the thumbnail from a moment in the video ({ at }) or a picture file ({ picture }); neither removes it. */
export async function setCover(project, { at, picture }) {
  const dir = projectDir(project.id);
  // 1280 wide at most, which is what YouTube asks for, and small enough to stay under its 2 MB limit.
  const shape = ['-frames:v', '1', '-vf', "scale='min(1280,iw)':-2", '-q:v', '3', 'cover.jpg'];
  if (picture) {
    await ffmpeg(['-i', picture, ...shape], { cwd: dir });
    project.meta.cover = { picture: true, v: Date.now() };
  } else if (Number.isFinite(at)) {
    const t = Math.min(Math.max(at, 0), Math.max((project.info?.duration ?? 0) - 0.1, 0));
    await ffmpeg(['-ss', String(t), '-i', project.source, ...shape], { cwd: dir });
    project.meta.cover = { at: t, v: Date.now() };
  } else {
    project.meta.cover = null;
  }
  save();
  return { cover: project.meta.cover };
}

const running = new Map(); // "project:output" -> the render in progress, so it can be stopped

export const outputFile = (project, key) => path.join(projectDir(project.id), project.outputs[key]?.file ?? `${key}.mp4`);

// Windows refuses to delete or replace a file that is open, for example one playing in the browser
// preview. So renders always get a new file name, and old files are removed when they can be.
const remove = (file) => { try { fs.rmSync(file, { recursive: true, force: true }); } catch { /* still open; swept later */ } };
function sweep(project) {
  const dir = projectDir(project.id);
  const live = new Set(Object.values(project.outputs).map((o) => o.file ?? `${o.key}.mp4`));
  for (const name of fs.readdirSync(dir)) {
    // Leftovers from a render that was cut short, and old files that were open when replaced.
    if ((name.endsWith('.mp4') && !live.has(name)) || name.startsWith('graph-')) remove(path.join(dir, name));
  }
}

async function render(project, out) {
  out.status = 'rendering';
  out.error = null;
  const dir = projectDir(project.id);
  sweep(project);
  const file = `${out.key}-${Date.now().toString(36)}.mp4`;
  const seg = segmentOf(project, out.clipId);
  if (!seg) throw new Error('This clip was deleted.');
  const keeps = keepsOf(project, seg);
  if (!keeps.length) throw new Error('This stretch is silent from start to end, so trimming silence leaves nothing.');

  const run = new AbortController();
  running.set(`${project.id}:${out.key}`, run);
  try {
    await encode(project, out, { dir, file, keeps, signal: run.signal });
  } finally {
    if (running.get(`${project.id}:${out.key}`) === run) running.delete(`${project.id}:${out.key}`);
  }
}

async function encode(project, out, { dir, file, keeps, signal }) {
  let srt = null;
  out.note = null;
  if (wantsCaptions(project, out.clipId)) {
    try {
      out.stage = 'Getting the caption model';
      await ensureModel(db.settings.whisperModel, (f) => { out.progress = f; });
      out.stage = 'Writing captions';
      out.progress = 0;
      const name = `${out.key}.srt`;
      if (await transcribe({ src: project.source, dir, keeps, model: db.settings.whisperModel, outName: name })) srt = name;
    } catch (e) {
      // A video without captions is still worth posting; a failed render would hold back every post that needs it.
      out.note = `Made without captions: ${isOffline(e) ? 'the caption model could not be downloaded (no internet)' : e.message}`;
      console.error(`Captions for ${project.name}: ${e.message}`);
    }
  }

  const maxBytes = Math.min(...Object.values(TARGETS)
    .filter((t) => t.profile === out.profile && t.maxBytes).map((t) => t.maxBytes), Infinity);
  const { args, duration } = buildRender({
    src: project.source, info: project.info, keeps, profile: out.profile, mode: project.options.reframe,
    normalize: project.options.normalize, srt, maxBytes: Number.isFinite(maxBytes) ? maxBytes : 0,
    out: `part-${file}`,
  });
  out.stage = 'Encoding';
  await ffmpeg(args, { cwd: dir, signal, onProgress: (t) => { out.progress = Math.min(1, t / duration); } });
  fs.renameSync(path.join(dir, `part-${file}`), path.join(dir, file));
  const old = out.file;
  out.file = file;
  if (old) remove(path.join(dir, old));
  const info = await probe(path.join(dir, file));
  Object.assign(out, { status: 'done', progress: 1, stage: '', captions: Boolean(srt), duration: info.duration, bytes: info.bytes, renderedAt: Date.now() });
}

/** What a post gets each time it is put (back) in the queue: when, for which account, and a clean slate of tries. */
export const requeued = (platform) => ({ queuedAt: Date.now(), account: accountOf(platform), tries: 0, retryAt: 0 });

/**
 * Queue one post per enabled target (and per clip for the short formats).
 * Asking twice never posts twice: a post that is queued, uploading or published is left alone.
 */
export function createPosts(project, { scheduledAt = null, only = null, stagger = 0 }) {
  planOutputs(project);
  const live = connections();
  const created = [];
  const skipped = [];
  const going = Object.entries(project.targets).filter(([id, on]) => on && TARGETS[id] && live[TARGETS[id].platform] && (!only || only.includes(id)));
  const times = staggerTimes(going.map(([id]) => TARGETS[id].platform), scheduledAt, stagger);
  for (const [targetId, on] of Object.entries(project.targets)) {
    const t = TARGETS[targetId];
    if (!on || !t || (only && !only.includes(targetId))) continue;
    if (!live[t.platform]) { skipped.push({ target: targetId, reason: `${t.name}: not connected` }); continue; }
    for (const seg of t.kind === 'full' ? [segmentOf(project, 'full')] : project.clips) {
      const problem = fitProblem(project, targetId, seg);
      if (problem) { skipped.push({ target: targetId, reason: problem }); continue; }
      const dup = db.posts.find((p) => p.projectId === project.id && p.target === targetId && p.clipId === seg.id
        && ['queued', 'uploading', 'published'].includes(p.status));
      if (dup) { skipped.push({ target: targetId, reason: `${t.name}: already ${dup.status}` }); continue; }
      // An earlier attempt that failed or was cancelled is reused rather than doubled, and only when
      // this request names its target. "Post everything" must not revive a post the person cancelled,
      // or resend one that failed after its file had already gone.
      const again = db.posts.find((p) => p.projectId === project.id && p.target === targetId && p.clipId === seg.id);
      if (again && !only) { skipped.push({ target: targetId, reason: `${t.name}: ${again.status} earlier. Use Retry to send it.` }); continue; }
      if (again) {
        Object.assign(again, { status: 'queued', scheduledAt: times[t.platform] ?? null, error: null, note: null, progress: 0, ...requeued(t.platform) });
        created.push(again);
        continue;
      }
      const post = {
        id: newId(), projectId: project.id, target: targetId, clipId: seg.id, outputKey: `${t.profile}-${seg.id}`,
        status: 'queued', scheduledAt: times[t.platform] ?? null, createdAt: Date.now(), progress: 0, url: null, error: null, note: null,
        ...requeued(t.platform),
      };
      db.posts.unshift(post);
      created.push(post);
    }
  }
  // Kept on the video so the home screen can say why a platform was left out.
  project.skipped = skipped.filter((s) => !/: already |earlier\. Use Retry/.test(s.reason));
  save();
  kick();
  return { created, skipped };
}

async function publish(post) {
  const project = getProject(post.projectId);
  const out = project.outputs[post.outputKey];
  const file = outputFile(project, post.outputKey);
  // Checked against the clip as it is now and against the file as rendered.
  const problem = fitProblem(project, post.target, segmentOf(project, post.clipId)) || limitProblem(post.target, out);
  if (problem) throw new Error(problem);
  const t = TARGETS[post.target];
  // Reconnecting as another channel or Page must not send what was queued for the first one to the second.
  const account = accountOf(t.platform);
  if (post.account && account && post.account !== account) {
    throw new Error(`This was queued for a different ${t.platform === 'youtube' ? 'channel' : 'account'} than the one connected now. Retry to send it to the current one, or clear it.`);
  }
  post.status = 'uploading';
  post.progress = 0;
  try { saveNow(); } catch { save(); } // a busy file must not fail the post; it is saved a moment later
  const job = {
    file, text: postText(project, post.target, project.clips.find((c) => c.id === post.clipId)),
    onProgress: (f) => { post.progress = f; },
    // Only the full-length video carries the thumbnail; the platforms pick the frame for short clips themselves.
    cover: t.kind === 'full' && coverFile(project) && fs.existsSync(coverFile(project)) ? coverFile(project) : null,
  };
  const result = post.target === 'facebook_video' ? await meta.uploadFacebookVideo(job)
    : post.target === 'facebook_reel' ? await meta.uploadFacebookReel(job)
      : t.platform === 'instagram' ? await meta.uploadInstagram(job)
        : await youtube.upload({ ...job, privacy: project.meta.privacy, isShort: post.target === 'youtube_short' });
  Object.assign(post, { status: 'published', progress: 1, publishedAt: Date.now(), privacy: project.meta.privacy, note: null, ...result });
  // An accepted upload is not proof of a live post, so the platform is asked afterwards.
  if (post.remoteId) recheck(post);
}

// --- reading posts back from the platform ---

export function recheck(post) {
  post.check = { done: false, at: Date.now() + 10_000, tries: 0, state: 'processing', text: 'Uploaded. Checking it is live' };
  save();
}

async function confirm(post) {
  const c = post.check;
  c.tries++;
  let result;
  try {
    result = await (TARGETS[post.target].platform === 'youtube' ? youtube : meta).confirm(post);
  } catch (e) {
    // Not being able to ask is not the same as the post being gone, so the post stays published.
    result = { state: 'processing', text: 'Uploaded. Sixcut could not confirm it yet', unknown: `Sixcut could not confirm this post (${e.message}). Open the link to check` };
  }
  if (result.state === 'problem') {
    Object.assign(post, { status: 'failed', error: result.text, check: { ...c, done: true, state: 'problem', text: result.text } });
    notify(`${TARGETS[post.target].name} has a problem`, result.text);
  } else if (result.state === 'live') {
    post.check = { ...c, done: true, state: 'live', text: result.text, confirmedAt: Date.now() };
    notify(`Live on ${TARGETS[post.target].name.replace(/ (video|Short|Reel)$/, (x) => x.toLowerCase() === ' video' ? '' : x + 's')}`, titleOf(getProject(post.projectId)));
  } else if (c.tries >= 20) {
    post.check = { ...c, done: true, state: 'unknown', text: result.unknown ?? 'Still processing after ten minutes. Open the link to check' };
  } else {
    post.check = { ...c, at: Date.now() + 30_000, text: result.text };
  }
}

function nextCheck() {
  const now = Date.now();
  const post = db.posts.find((p) => p.status === 'published' && p.check && !p.check.done && p.check.at <= now);
  return post ? () => confirm(post) : null;
}

// --- the workers ---

function nextCpuJob() {
  const renderJob = (project, out) => () => render(project, out).catch((e) => {
    if (project.outputs[out.key] !== out) return; // replaced by an edit while it was being made
    out.status = 'error';
    out.error = e.name === 'AbortError' ? 'Stopped' : e.message;
  });
  // A post that is waiting comes first, soonest first. Reading a whole folder of old videos must not hold it up.
  const waiting = db.posts.filter((p) => p.status === 'queued').sort((a, b) => (a.scheduledAt ?? 0) - (b.scheduledAt ?? 0));
  for (const post of waiting) {
    const project = getProject(post.projectId);
    const out = project?.status === 'ready' && project.outputs[post.outputKey];
    if (out && out.status === 'pending') return renderJob(project, out);
  }
  const fresh = db.projects.find((p) => p.status === 'new');
  if (fresh) {
    return () => analyze(fresh).catch((e) => { fresh.status = 'error'; fresh.error = e.message; });
  }
  for (const project of db.projects) {
    if (project.status !== 'ready') continue;
    const out = Object.values(project.outputs).find((o) => o.status === 'pending');
    if (out) return renderJob(project, out);
  }
  return null;
}

function nextUpload() {
  const now = Date.now();
  // Oldest first, so posts go out in the order they were queued.
  for (const post of [...db.posts].reverse()) {
    if (post.status !== 'queued' || (post.scheduledAt && post.scheduledAt > now) || post.retryAt > now) continue;
    const project = getProject(post.projectId);
    const out = project?.outputs[post.outputKey];
    const fail = (msg) => () => { post.status = 'failed'; post.error = msg; notify(`${TARGETS[post.target].name} did not go out`, msg); };
    // "Post now" that could not happen for hours (the computer slept, the render took all night) is
    // held, the same as a scheduled post that missed its time.
    if (!post.scheduledAt && now - (post.queuedAt ?? post.createdAt) > MISSED_AFTER) {
      return fail('This was asked for hours ago and could not go out then. Retry to post it now.');
    }
    if (!out || !segmentOf(project, post.clipId)) return fail('The video or clip for this post was deleted.');
    if (out.status === 'error') return fail(`Rendering failed: ${out.error}`);
    if (out.status !== 'done') continue;
    // A post that is hours overdue means Sixcut was closed or the computer was asleep at the time.
    // Ask instead of publishing at a moment the creator did not choose.
    if (post.scheduledAt && now - post.scheduledAt > MISSED_AFTER) {
      return fail('Sixcut was not running at the scheduled time, so this was not published. Retry to publish it now.');
    }
    return () => publish(post).catch((e) => {
      const offline = isOffline(e);
      // Nothing was sent and the platform was never reached: wait and try again, a few times, before giving up.
      if (offline && post.progress === 0 && (post.tries = (post.tries ?? 0) + 1) <= RETRIES) {
        Object.assign(post, { status: 'queued', retryAt: Date.now() + Math.min(60_000 * 2 ** (post.tries - 1), 15 * 60_000), note: 'No internet connection. Sixcut will try again shortly.' });
        return;
      }
      post.status = 'failed';
      // Once the whole file has been sent the platform may have it, so a blind retry could post twice.
      post.error = (offline ? 'Sixcut could not reach the platform. Check the internet connection, then retry.' : e.message)
        + (post.progress >= 1 ? ' The file had already been sent, so check the platform before you retry.' : '');
      notify(`${TARGETS[post.target].name} did not go out`, post.error);
    });
  }
  return null;
}

const busy = { cpu: false, upload: false, check: false };
async function work(lane, next) {
  if (busy[lane]) return;
  const job = next();
  if (!job) return;
  busy[lane] = true;
  try { await job(); } finally {
    busy[lane] = false;
    try { saveNow(); } catch (e) { console.error(`Could not save the database: ${e.message}`); save(); }
    setImmediate(kick);
  }
}

/** True while this video is being read or one of its files is being made. */
export const working = (id) => [...running.keys()].some((key) => key.startsWith(`${id}:`)) || getProject(id)?.status === 'analyzing';

export function kick() {
  work('cpu', nextCpuJob);
  work('upload', nextUpload);
  work('check', nextCheck);
}

export function start() {
  // Recover from a previous run that was closed mid-job.
  for (const p of db.projects) {
    if (p.status === 'analyzing') p.status = 'new';
    for (const o of Object.values(p.outputs)) if (o.status === 'rendering') o.status = 'pending';
  }
  for (const post of db.posts) {
    if (post.status === 'uploading') {
      // Not retried automatically: the platform may have received it, and a blind retry could post twice.
      post.status = 'failed';
      post.error = 'Sixcut was closed during this upload. Check the platform, then retry if it is not there.';
    } else if (post.status === 'queued' && !post.scheduledAt && Date.now() - (post.queuedAt ?? post.createdAt) > MISSED_AFTER) {
      // Asked for "now" long ago and never sent: hold it rather than post at a moment nobody chose.
      post.status = 'failed';
      post.error = 'Sixcut was closed before this went out. Retry to post it now.';
    }
  }
  save();
  kick();
  setInterval(kick, 5000).unref();
}
