// Everything Sixcut knows lives in one JSON file on this computer. Nothing is sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = path.dirname(import.meta.dirname);
export const DATA = path.resolve(process.env.SIXCUT_DATA || path.join(ROOT, 'data'));
const FILE = path.join(DATA, 'db.json');
const BACKUPS = path.join(DATA, 'backups');

export const DEFAULT_OPTIONS = { reframe: 'blur', captions: 'clips', normalize: true, trimSilence: false };
export const DEFAULT_TARGETS = {
  youtube_video: true, youtube_short: true, facebook_video: true,
  facebook_reel: true, instagram_video: true, instagram_reel: true,
};

const blank = () => ({
  settings: {
    google: { clientId: '', clientSecret: '', tokens: null, channel: null },
    meta: { appId: '', appSecret: '', userToken: '', expiresAt: 0, pages: [], pageId: '' },
    whisperModel: 'base',
    licenseKey: '',
    anthropicApiKey: '',
    keepRenders: 0, // days to keep rendered files after every post of a video is live; 0 keeps them
    defaults: {
      description: '', tags: [], privacy: 'public',
      options: { ...DEFAULT_OPTIONS }, targets: { ...DEFAULT_TARGETS },
    },
  },
  projects: [],
  posts: [],
  folders: [],
  network: [],
});

fs.mkdirSync(DATA, { recursive: true });

/**
 * The saved database, or null when there has never been one.
 * A file that exists but cannot be read is never treated as "no database": starting blank would
 * forget what was already posted, and the next save would overwrite the only evidence.
 */
function read() {
  const problems = [];
  for (const file of [FILE, FILE + '.bak']) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') continue;
      problems.push(`${path.basename(file)}: ${e.message}`);
      continue;
    }
    try {
      const saved = JSON.parse(text);
      // The main file was damaged and the copy from the save before it is used: keep the damaged one to look at.
      if (problems.length) try { fs.copyFileSync(FILE, `${FILE}.damaged-${Date.now()}`); } catch { /* best effort */ }
      return saved;
    } catch (e) { problems.push(`${path.basename(file)}: ${e.message}`); }
  }
  if (!problems.length) return null;
  const error = new Error(`Sixcut could not read its library in ${DATA} (${problems.join('; ')}). Nothing was changed. `
    + `Close other programs that may be using the folder and start Sixcut again, or put back a copy from the "backups" folder there by naming it db.json.`);
  error.fatal = true;
  throw error;
}

function load() {
  const base = blank();
  const saved = read();
  if (!saved) return base;
  // Shallow-merge settings so a db written by an older version still gets new keys.
  return {
    ...base, ...saved,
    settings: {
      ...base.settings, ...saved.settings,
      google: { ...base.settings.google, ...saved.settings?.google },
      meta: { ...base.settings.meta, ...saved.settings?.meta },
      defaults: { ...base.settings.defaults, ...saved.settings?.defaults },
    },
  };
}

// A library that cannot be read is reported and never replaced: the app refuses to start, and nothing is saved.
let loaded;
let problem = null;
try { loaded = load(); } catch (e) { if (!e.fatal) throw e; problem = e.message; loaded = blank(); }
export const fatal = problem;
export const db = loaded;

/** One copy of the library per day, the last seven kept, so a bad day can be undone by hand. */
function snapshot() {
  try {
    if (!fs.existsSync(FILE)) return;
    fs.mkdirSync(BACKUPS, { recursive: true });
    const today = path.join(BACKUPS, `db-${new Date().toISOString().slice(0, 10)}.json`);
    if (!fs.existsSync(today)) fs.copyFileSync(FILE, today);
    for (const old of fs.readdirSync(BACKUPS).filter((n) => /^db-\d{4}-\d\d-\d\d\.json$/.test(n)).sort().slice(0, -7)) fs.rmSync(path.join(BACKUPS, old), { force: true });
  } catch (e) { console.error(`Could not make today's backup: ${e.message}`); }
}
if (!fatal) snapshot();
setInterval(snapshot, 6 * 3600 * 1000).unref();

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Antivirus and backup tools on Windows hold a file open for a moment; a short wait gets past them.
function patient(action) {
  for (let i = 0; ; i++) {
    try { return action(); } catch (e) {
      if (i >= 3 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      pause(60);
    }
  }
}

let timer = null;
export function saveNow() {
  if (fatal) return;
  clearTimeout(timer);
  timer = null;
  // Write to a temp file and rename, so a crash mid-write cannot corrupt the database.
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db), { flush: true });
  try { patient(() => fs.renameSync(FILE, FILE + '.bak')); } catch { /* first save, or the old file is busy */ }
  patient(() => fs.renameSync(tmp, FILE));
}
export function save() {
  timer ??= setTimeout(() => {
    try { saveNow(); } catch (e) { console.error(`Could not save the database: ${e.message}`); save(); }
  }, 250);
}

export const newId = () => crypto.randomBytes(6).toString('hex');
export const projectDir = (id) => {
  const dir = path.join(DATA, 'projects', id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
export const getProject = (id) => db.projects.find((p) => p.id === id);
