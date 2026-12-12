// Everything Sixcut knows lives in one JSON file on this computer. Nothing is sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = path.dirname(import.meta.dirname);
export const DATA = path.resolve(process.env.SIXCUT_DATA || path.join(ROOT, 'data'));
const FILE = path.join(DATA, 'db.json');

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

function read() {
  // If the last save was cut short (power loss), fall back to the copy from the save before it.
  for (const file of [FILE, FILE + '.bak']) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* try the next one */ }
  }
  return null;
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

export const db = load();

let timer = null;
export function saveNow() {
  clearTimeout(timer);
  timer = null;
  // Write to a temp file and rename, so a crash mid-write cannot corrupt the database.
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1), { flush: true });
  try { fs.renameSync(FILE, FILE + '.bak'); } catch { /* first save, or the old file is busy */ }
  fs.renameSync(tmp, FILE);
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
