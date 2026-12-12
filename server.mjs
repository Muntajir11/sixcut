#!/usr/bin/env node
// Sixcut: the local server. It listens on this computer only and serves the app to your browser.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline as pump } from 'node:stream/promises';
import { db, save, saveNow, ROOT, DATA, getProject, projectDir, newId } from './src/store.mjs';
import * as jobs from './src/pipeline.mjs';
import * as watch from './src/watch.mjs';
import * as youtube from './src/platforms/youtube.mjs';
import * as meta from './src/platforms/meta.mjs';
import { TARGETS, PROFILES, COVERED, postText } from './src/targets.mjs';
import { MODELS, ensureModel, transcribe, srtToText, speechEngine } from './src/captions.mjs';
import { ffmpegVersion } from './src/ffmpeg.mjs';
import { pickNative } from './src/pick.mjs';
import { shipped } from './src/platforms/shipped.mjs';

// Sixcut Pro is optional. The free engine runs the same with the src/premium folder removed.
const premium = await Promise.all([import('./src/premium/license.mjs'), import('./src/premium/suggest.mjs'), import('./src/premium/report.mjs')])
  .then(([license, ai, report]) => ({ checkLicense: license.checkLicense, suggest: ai.suggest, proofReport: report.proofReport }), () => null);
const checkLicense = (key) => premium?.checkLicense(key) ?? { valid: false, reason: 'This build does not include Sixcut Pro.' };
let suggesting = false;

const PACKAGE = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
// The last sign-in problem per platform, so the app can show it while the person is in their browser.
const authError = {};
const connecting = new Set(); // platforms with a sign-in in progress

/** Open a web address in the person's own default browser. */
function openExternal(address) {
  if (process.env.SIXCUT_NO_BROWSER) return Promise.resolve(false); // tests: let the page open it instead
  // No shell is involved, so the "&" characters in a sign-in address are safe.
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', address]]
    : process.platform === 'darwin' ? ['open', [address]] : ['xdg-open', [address]];
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => resolve(false));
    child.on('spawn', () => { child.unref(); resolve(true); });
  });
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** The small page shown in the browser tab once a sign-in has finished. */
function signInPage(res, title, text) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sixcut</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f4f1;color:#111214;font:17px/1.5 "Segoe UI",system-ui,sans-serif}main{max-width:440px;padding:32px;text-align:center}svg{width:56px;height:56px}h1{font-size:28px;line-height:1.2;margin:24px 0 8px}p{color:#4a4d55;margin:0}@media(prefers-color-scheme:dark){body{background:#0c0d0f;color:#f1f1ee}p{color:#a9abb2}}</style></head>
<body><main><svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6.5" fill="#f0a63a"/><path d="M8.2 17.4l7.6-10.8" fill="none" stroke="#111214" stroke-width="2.8" stroke-linecap="round"/></svg>
<h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p></main></body></html>`);
}

const PORT = Number(process.env.PORT) || 4780;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const PUBLIC = path.join(ROOT, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska' };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const need = (value, message = 'Not found') => { if (!value) throw new HttpError(404, message); return value; };

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 1_000_000) throw new HttpError(413, 'Request too large');
  }
  try { return body ? JSON.parse(body) : {}; } catch { throw new HttpError(400, 'Invalid JSON'); }
}

/** Serve a file with Range support so the browser can seek inside large videos. */
function sendFile(req, res, file) {
  if (!fs.existsSync(file)) throw new HttpError(404, 'File not found');
  const size = fs.statSync(file).size;
  const headers = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (!range) {
    res.writeHead(200, { ...headers, 'Content-Length': size });
    return void pump(fs.createReadStream(file), res).catch(() => {});
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
  res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
  // pump closes the file when the browser aborts, which it does on every seek inside a video.
  pump(fs.createReadStream(file, { start, end }), res).catch(() => {});
}

// Secrets never leave the server process; the browser only learns whether each one is set.
function publicSettings() {
  const s = db.settings;
  return {
    google: { clientId: s.google.clientId, hasSecret: Boolean(s.google.clientSecret), connected: youtube.connected(), channel: s.google.channel, oneClick: youtube.oneClick() },
    meta: {
      appId: s.meta.appId, hasSecret: Boolean(s.meta.appSecret), connected: meta.facebookConnected(), expiresAt: s.meta.expiresAt, oneClick: meta.oneClick(),
      pageId: s.meta.pageId, pages: s.meta.pages.map((p) => ({ id: p.id, name: p.name, ig: p.ig })),
    },
    whisperModel: s.whisperModel, defaults: s.defaults,
    authError,
    license: checkLicense(s.licenseKey), hasLicenseKey: Boolean(s.licenseKey), hasAnthropicKey: Boolean(s.anthropicApiKey),
  };
}

const summary = (p) => ({
  id: p.id, name: p.name, title: p.meta.title, status: p.status, error: p.error, createdAt: p.createdAt, autopilot: p.autopilot,
  duration: p.info?.duration ?? 0, clips: p.clips.length,
  outputs: Object.values(p.outputs).map((o) => o.status),
});

const postView = (post) => {
  const project = getProject(post.projectId);
  const clip = project?.clips.find((c) => c.id === post.clipId);
  const text = project ? postText(project, post.target, clip) : {};
  return { ...post, targetName: TARGETS[post.target].name, platform: TARGETS[post.target].platform, title: text.title ?? text.caption?.split('\n')[0] ?? '', projectName: project?.name ?? '(deleted video)' };
};

const origin = (req) => `http://${req.headers.host}`;

const routes = {
  'GET /api/state': () => ({
    settings: publicSettings(), connections: jobs.connections(), targets: TARGETS, profiles: PROFILES, covered: COVERED, models: MODELS,
    projects: db.projects.map(summary), posts: db.posts.map(postView), folders: db.folders, dataDir: DATA,
    version: PACKAGE.version, repo: PACKAGE.homepage ?? '', relayHost: shipped.relay ? new URL(shipped.relay).host : '',
  }),

  'GET /api/privacy': () => ({ log: db.network ?? [], dataDir: DATA }),
  // Outside links go to the person's default browser, not to the browser that draws the app window.
  'POST /api/open': async (req) => {
    let address;
    try { address = new URL(String((await readJson(req)).url)); } catch { throw new HttpError(400, 'That is not a web address.'); }
    const own = address.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(address.hostname) && address.port === String(PORT);
    if (address.protocol !== 'https:' && !own) throw new HttpError(400, 'Only web addresses can be opened.');
    return { opened: await openExternal(address.href) };
  },
  'POST /api/reveal-data': () => {
    const cmd = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(cmd, [DATA], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    return {};
  },

  // The system's own file or folder dialog. The browser cannot show one that returns a real path.
  'POST /api/pick': async (req) => pickNative((await readJson(req)).kind === 'folder' ? 'folder' : 'file'),

  'GET /api/fs': (req, url) => watch.browse(url.searchParams.get('dir') || ''),

  'POST /api/projects': async (req) => summary(jobs.createProject((await readJson(req)).path)),

  // Drag-and-drop from the browser: the file is streamed into Sixcut's data folder on this same computer.
  'PUT /api/upload': async (req, url) => {
    const raw = path.basename(url.searchParams.get('name') || 'video.mp4');
    // Letters and digits of any script are kept, so a Bengali or Arabic file name stays readable.
    const name = raw.replace(/[^\p{L}\p{M}\p{N}_ .()-]/gu, '_');
    if (!jobs.VIDEO_EXT.has(path.extname(name).toLowerCase())) throw new HttpError(400, 'That file type is not a supported video.');
    const dir = path.join(DATA, 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${newId()}-${name}`);
    await pump(req, fs.createWriteStream(file));
    const project = jobs.createProject(file, { copied: true });
    project.name = path.basename(raw, path.extname(raw));
    project.meta.title = project.name.replace(/[_-]+/g, ' ').trim();
    save();
    return summary(project);
  },

  'GET /api/projects/:id': (req, url, { id }) => {
    const p = need(getProject(id));
    return { ...p, posts: db.posts.filter((x) => x.projectId === id).map(postView) };
  },

  'PATCH /api/projects/:id': async (req, url, { id }) => {
    const p = need(getProject(id));
    const body = await readJson(req);
    if (body.clips) {
      const max = p.info?.duration ?? 0;
      p.clips = body.clips.map((c) => {
        const start = Math.max(0, Math.min(Number(c.start) || 0, max));
        const end = Math.max(start + 1, Math.min(Number(c.end) || 0, max));
        return { id: p.clips.some((x) => x.id === c.id) ? c.id : newId(), title: String(c.title ?? '').slice(0, 200), start, end };
      }).filter((c) => c.end <= max + 0.01).sort((a, b) => a.start - b.start);
    }
    // The format and platforms chosen last become the defaults for the next video (and for watched
    // folders). Only what was changed in this request, so editing an old video's title changes nothing.
    if (body.options) {
      const o = pick(body.options, ['reframe', 'captions', 'normalize', 'trimSilence']);
      Object.assign(p.options, o);
      Object.assign(db.settings.defaults.options, o);
    }
    if (body.targets) {
      const t = pick(body.targets, Object.keys(TARGETS));
      Object.assign(p.targets, t);
      Object.assign(db.settings.defaults.targets, t);
      for (const post of db.posts) {
        if (post.projectId === id && post.status === 'queued' && p.targets[post.target] === false) post.status = 'canceled';
      }
    }
    if (body.meta) {
      const m = pick(body.meta, ['title', 'description', 'tags', 'privacy', 'overrides']);
      if ('tags' in m && !(Array.isArray(m.tags) && m.tags.every((t) => typeof t === 'string'))) throw new HttpError(400, 'Tags must be a list of words.');
      if ('privacy' in m && !['public', 'unlisted', 'private'].includes(m.privacy)) throw new HttpError(400, 'Unknown visibility.');
      if ('overrides' in m && (typeof m.overrides !== 'object' || !m.overrides)) throw new HttpError(400, 'Invalid overrides.');
      Object.assign(p.meta, m);
    }
    if (['off', 'render', 'publish'].includes(body.autopilot)) {
      p.autopilot = body.autopilot;
      if (body.autopilot === 'off') delete p.schedule; // "Cancel" pressed while the video was still being read
    }
    // A post that is already queued must go out with the edit, not with the file rendered before it.
    if (p.status === 'ready' && db.posts.some((x) => x.projectId === id && x.status === 'queued')) jobs.planOutputs(p);
    save();
    return p;
  },

  'DELETE /api/projects/:id': (req, url, { id }) => {
    const p = need(getProject(id));
    if (db.posts.some((x) => x.projectId === id && x.status === 'uploading')) throw new HttpError(409, 'A post from this video is uploading right now. Remove it when the upload has finished.');
    if (p.status === 'analyzing' || Object.values(p.outputs).some((o) => o.status === 'rendering')) throw new HttpError(409, 'Sixcut is working on this video right now. Remove it when that has finished.');
    jobs.deleteProject(id);
    return {};
  },

  'POST /api/projects/:id/analyze': (req, url, { id }) => {
    const p = need(getProject(id));
    if (p.status !== 'analyzing') { p.status = 'new'; p.error = null; p.clips = []; save(); jobs.kick(); }
    return {};
  },

  'POST /api/projects/:id/render': (req, url, { id }) => {
    const p = ready(id);
    jobs.planOutputs(p);
    return { outputs: p.outputs };
  },

  'POST /api/projects/:id/publish': async (req, url, { id }) => {
    const p = ready(id);
    const body = await readJson(req);
    const { when, stagger } = readSchedule(body);
    return jobs.createPosts(p, { scheduledAt: when, only: body.only ?? null, stagger });
  },

  // One click: post to every enabled platform. If the video is still being read, it goes out as soon as it is ready.
'POST /api/projects/:id/post': async (req, url, { id }) => {
    const p = need(getProject(id));
    if (p.status === 'error') throw new HttpError(409, p.error);
    const { when, stagger } = readSchedule(await readJson(req));
    if (p.status === 'ready') return jobs.createPosts(p, { scheduledAt: when, stagger });
    // Still being read: it goes out as soon as it is ready, at the time that was asked for.
    p.autopilot = 'publish';
    p.schedule = { scheduledAt: when, stagger };
    save();
    return { pending: true };
  },

  // Move a post that has not gone out yet to another time (null means now).
  'POST /api/posts/:id/reschedule': async (req, url, { id }) => {
    const post = need(db.posts.find((x) => x.id === id));
    if (!['queued', 'failed', 'canceled'].includes(post.status)) throw new HttpError(409, 'This post has already gone out or is uploading.');
    const { when } = readSchedule(await readJson(req));
    Object.assign(post, { status: 'queued', scheduledAt: when, error: null, progress: 0 });
    const project = getProject(post.projectId);
    if (project?.status === 'ready') jobs.planOutputs(project);
    save();
    jobs.kick();
    return postView(post);
  },

  'POST /api/projects/:id/suggest': async (req, url, { id }) => {
    const p = ready(id);
    if (!checkLicense(db.settings.licenseKey).valid) throw new HttpError(402, 'Suggestions are part of Sixcut Pro. Add a licence key in Settings.');
    if (!p.info.hasAudio) throw new HttpError(400, 'This video has no audio to write suggestions from.');
    const { notes } = await readJson(req);
    if (suggesting) throw new HttpError(409, 'Suggestions are already being written. Wait for them to finish.');
    suggesting = true;
    try {
    const dir = projectDir(id);
    await ensureModel(db.settings.whisperModel);
    const read = async (name, keeps) => ((await transcribe({ src: p.source, dir, keeps, model: db.settings.whisperModel, outName: name }))
      ? srtToText(fs.readFileSync(path.join(dir, name), 'utf8')) : '');
    const transcript = await read('transcript.srt', [[0, p.info.duration]]);
    if (!transcript) throw new HttpError(400, 'No speech was found in this video.');
    const clipTranscripts = [];
    for (const c of p.clips) clipTranscripts.push(await read('transcript-clip.srt', [[c.start, c.end]]));
    return await premium.suggest({ transcript, clipTranscripts, notes });
    } finally { suggesting = false; }
  },

  'GET /api/projects/:id/transcript': (req, url, { id }) => {
    const file = jobs.transcriptFile(need(getProject(id)));
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  },
  // The title and caption exactly as each platform will receive them, for the in-app preview.
  'GET /api/projects/:id/text': (req, url, { id }) => {
    const p = need(getProject(id));
    const clip = p.clips.find((c) => c.id === url.searchParams.get('clip'));
    return Object.fromEntries(Object.keys(TARGETS).map((t) => [t, postText(p, t, clip)]));
  },
  'GET /api/projects/:id/report': (req, url, { id }, res) => {
    const p = need(getProject(id));
    if (!checkLicense(db.settings.licenseKey).valid) throw new HttpError(402, 'The proof-of-posting report is part of Sixcut Pro. Add a licence key in Settings.');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(premium.proofReport(p, db.posts.filter((x) => x.projectId === id).map(postView)));
  },
  'GET /api/projects/:id/source': (req, url, { id }, res) => sendFile(req, res, need(getProject(id)).source),
  'GET /api/projects/:id/cover': (req, url, { id }, res) => sendFile(req, res, jobs.coverFile(need(getProject(id))) ?? path.join(projectDir(id), 'thumb.jpg')),
  // The thumbnail: a moment in the video ({ at }), or a picture sent as the request body.
  'POST /api/projects/:id/cover': async (req, url, { id }) => jobs.setCover(need(getProject(id)), { at: Number((await readJson(req)).at) }),
  'PUT /api/projects/:id/cover': async (req, url, { id }) => {
    const p = need(getProject(id));
    if (Number(req.headers['content-length']) > 20 * 1048576) throw new HttpError(400, 'That picture is larger than 20 MB.');
    const picture = path.join(projectDir(id), 'cover-source');
    await pump(req, fs.createWriteStream(picture));
    try { return await jobs.setCover(p, { picture }); } catch { throw new HttpError(400, 'That file could not be read as a picture. Use a JPEG or PNG.'); }
  },
  'DELETE /api/projects/:id/cover': (req, url, { id }) => jobs.setCover(need(getProject(id)), {}),
  'GET /api/projects/:id/thumb': (req, url, { id }, res) => sendFile(req, res, path.join(projectDir(need(getProject(id)).id), 'thumb.jpg')),
  'GET /api/projects/:id/output/:key': (req, url, { id, key }, res) => {
    const p = need(getProject(id));
    need(p.outputs[key]);
    return sendFile(req, res, jobs.outputFile(p, key));
  },
  'POST /api/projects/:id/reveal': (req, url, { id }) => {
    // Open the folder holding the rendered files in the system file manager.
    const dir = projectDir(need(getProject(id)).id);
    const cmd = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(cmd, [dir], { detached: true, stdio: 'ignore' }).unref();
    return {};
  },

  'POST /api/folders': async (req) => {
    const { path: dir, autopilot } = await readJson(req);
    if (!['off', 'render', 'publish'].includes(autopilot)) throw new HttpError(400, 'Unknown autopilot mode');
    return watch.addFolder(dir, autopilot);
  },
  'DELETE /api/folders/:id': (req, url, { id }) => { watch.removeFolder(id); return {}; },

  'POST /api/posts/:id/retry': (req, url, { id }) => {
    const post = need(db.posts.find((p) => p.id === id));
    if (post.status === 'failed' || post.status === 'canceled') {
      // A retry means now: a missed schedule time must not fail it again.
      Object.assign(post, { status: 'queued', error: null, progress: 0, scheduledAt: post.scheduledAt > Date.now() ? post.scheduledAt : null });
      const project = getProject(post.projectId);
      if (project?.status === 'ready') jobs.planOutputs(project);
      save();
      jobs.kick();
    }
    return {};
  },
  // After the creator links Instagram to their Page, look again for the account.
  'POST /api/meta/refresh': async () => {
    if (!meta.facebookConnected()) throw new HttpError(409, 'Connect Facebook first.');
    await meta.loadPages();
    return {};
  },
  'POST /api/posts/:id/check': (req, url, { id }) => {
    const post = need(db.posts.find((p) => p.id === id));
    if (post.status !== 'published' || !post.remoteId) throw new HttpError(409, 'Only a published post can be checked.');
    jobs.recheck(post);
    post.check.at = Date.now();
    jobs.kick();
    return {};
  },
  'POST /api/posts/:id/cancel': (req, url, { id }) => {
    const post = need(db.posts.find((p) => p.id === id));
    if (post.status === 'queued') { post.status = 'canceled'; save(); }
    return {};
  },
  'DELETE /api/posts/:id': (req, url, { id }) => {
    db.posts = db.posts.filter((p) => p.id !== id || p.status === 'uploading');
    save();
    return {};
  },

  // The installed app has no window to close, so the page can stop it.
  'POST /api/quit': () => {
    if (db.posts.some((p) => p.status === 'uploading')) throw new HttpError(409, 'A post is uploading right now. Quit when it has finished.');
    setTimeout(() => { saveNow(); process.exit(0); }, 200);
    return {};
  },

  'PATCH /api/settings': async (req) => {
    const body = await readJson(req);
    const s = db.settings;
    if (body.google) {
      const next = pick(body.google, ['clientId', 'clientSecret']);
      // A sign-in belongs to the Google app that issued it, so switching apps ends it.
      if ('clientId' in next && next.clientId !== s.google.clientId) youtube.disconnect();
      Object.assign(s.google, next);
    }
    if (body.meta) Object.assign(s.meta, pick(body.meta, ['appId', 'appSecret', 'pageId']));
    if (body.whisperModel in MODELS) s.whisperModel = body.whisperModel;
    if (body.defaults) Object.assign(s.defaults, pick(body.defaults, ['description', 'tags', 'privacy', 'options', 'targets']));
    if ('licenseKey' in body) s.licenseKey = String(body.licenseKey).trim();
    if ('anthropicApiKey' in body) s.anthropicApiKey = String(body.anthropicApiKey).trim();
    save();
    return publicSettings();
  },

  'POST /api/disconnect/:platform': (req, url, { platform }) => {
    (platform === 'youtube' ? youtube : meta).disconnect();
    return publicSettings();
  },

  // OAuth: the browser goes to Google or Meta and comes back to this computer with a code.
  // Sign-in happens in the person's own browser, where they can see the real address
  // (google.com, facebook.com) and use the password manager they already trust.
  'POST /api/connect/:platform': async (req, url, { platform }) => {
    const service = platform === 'youtube' ? youtube : platform === 'meta' ? meta : null;
    if (!service) throw new HttpError(404, 'Unknown platform');
    delete authError[platform];
    connecting.add(platform);
    const address = service.authUrl(`${origin(req)}/oauth/${platform === 'youtube' ? 'google' : 'meta'}/callback`);
    return { address, opened: await openExternal(address) };
  },
  'GET /oauth/google/callback': (req, url, params, res) => finishOAuth(res, url, 'youtube', 'YouTube', (q) => youtube.finishAuth(q, `${origin(req)}/oauth/google/callback`)),
  'GET /oauth/meta/callback': (req, url, params, res) => finishOAuth(res, url, 'meta', 'Facebook', (q) => meta.finishAuth(q, `${origin(req)}/oauth/meta/callback`)),
};

// { scheduledAt: ISO time or null, stagger: minutes between platforms } from a request body.
function readSchedule(body) {
  const when = body.scheduledAt ? new Date(body.scheduledAt).getTime() : null;
  if (body.scheduledAt && !(when > Date.now() - 60_000)) throw new HttpError(400, 'Pick a time in the future.');
  const stagger = Number(body.stagger ?? 0);
  if (!(stagger >= 0 && stagger <= 1440)) throw new HttpError(400, 'The gap between platforms must be between 0 minutes and a day.');
  return { when: when && when < Date.now() ? Date.now() + 1000 : when, stagger };
}

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
const redirect = (res, to) => { res.writeHead(302, { Location: to }); res.end(); };
function ready(id) {
  const p = need(getProject(id));
  if (p.status !== 'ready') throw new HttpError(409, 'This video is still being analysed.');
  return p;
}
async function finishOAuth(res, url, platform, name, finish) {
  const q = Object.fromEntries(url.searchParams);
  let error = q.error === 'access_denied' ? 'The sign-in was cancelled before it finished.' : (q.error_description || q.error || '');
  if (!error) await finish(q).catch((e) => { error = e.message; });
  if (error) {
    // Shown in the app only if this app started the sign-in; any page can open this address.
    if (connecting.delete(platform)) authError[platform] = error;
    return signInPage(res, `${name} was not connected`, `${error} Close this tab, go back to Sixcut and try again.`);
  }
  connecting.delete(platform);
  delete authError[platform];
  signInPage(res, `${name} is connected`, 'You can close this tab and go back to Sixcut.');
}

const compiled = Object.entries(routes).map(([key, handler]) => {
  const [method, pattern] = key.split(' ');
  const names = [];
  const regex = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, n) => { names.push(n); return '([^/]+)'; }) + '$');
  return { method, regex, names, handler };
});

const server = http.createServer(async (req, res) => {
  try {
    // Only this computer may talk to Sixcut. Checking Host and Origin stops other websites
    // (and DNS-rebinding tricks) from driving the app through the user's browser.
    if (!HOSTS.has(req.headers.host)) throw new HttpError(403, 'Forbidden');
    if (req.method !== 'GET' && req.headers.origin && !HOSTS.has(req.headers.origin.replace(/^https?:\/\//, ''))) throw new HttpError(403, 'Forbidden');

    const url = new URL(req.url, origin(req));
    for (const route of compiled) {
      const match = req.method === route.method && route.regex.exec(url.pathname);
      if (!match) continue;
      const params = Object.fromEntries(route.names.map((n, i) => [n, decodeURIComponent(match[i + 1])]));
      const result = await route.handler(req, url, params, res);
      if (!res.headersSent && !res.writableEnded && result !== undefined && !(result instanceof fs.ReadStream)) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(result));
      }
      return;
    }
    if (req.method !== 'GET') throw new HttpError(404, 'Not found');
    const file = path.join(PUBLIC, path.normalize(url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUBLIC)) throw new HttpError(403, 'Forbidden');
    sendFile(req, res, file);
  } catch (e) {
    if (res.headersSent) return res.end();
    res.writeHead(e.status || 500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: e.message }));
    if (!e.status) console.error(e);
  }
});

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Sixcut may already be running: open http://localhost:${PORT}` : e.message);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', async () => {
  const address = `http://localhost:${PORT}`;
  console.log(`Sixcut is running at ${address}\nData folder: ${DATA}\nPress Ctrl+C to stop.`);
  try {
    console.log(await ffmpegVersion());
    if (!(await speechEngine())) console.log('Note: no Whisper on this computer, so captions and transcripts are unavailable. FFmpeg 8+ full builds include it.');
  } catch (e) { console.error(`\n${e.message}\n`); }
  // A .env file next to the program can carry YouTube credentials from an automation you already run.
  try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env file */ }
  const note = await youtube.useEnv();
  if (note) console.log(note);
  jobs.start();
  watch.start();
  if (!process.env.SIXCUT_NO_OPEN) {
    const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', address]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [address]];
    spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { saveNow(); process.exit(0); });
// A bug in one job must not take the whole app down in the middle of someone's upload.
process.on('uncaughtException', (e) => console.error('Unexpected error:', e));
process.on('unhandledRejection', (e) => console.error('Unexpected error:', e));
