// Watched folders: point Sixcut at a folder and every video in it is picked up where it lies.
import fs from 'node:fs';
import path from 'node:path';
import { db, save, newId, DATA } from './store.mjs';
import { createProject, VIDEO_EXT } from './pipeline.mjs';

const sizes = new Map(); // path -> size at the previous scan, to tell when a file has finished copying

export function addFolder(dir, autopilot = 'render') {
  dir = path.resolve(dir);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`Folder not found: ${dir}`);
  const inside = (a, b) => { const rel = path.relative(b, a); return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
  if (inside(dir, DATA)) throw new Error('Pick a folder outside Sixcut\'s own data folder.');
  let folder = db.folders.find((f) => f.path === dir);
  if (folder) { folder.autopilot = autopilot; save(); return folder; }
  // Remember what is already here, so pointing Sixcut at an archive cannot render or post it all by surprise.
  const initial = fs.readdirSync(dir).filter(isVideo);
  folder = { id: newId(), path: dir, autopilot, addedAt: Date.now(), initial, seen: [] };
  db.folders.push(folder);
  save();
  scan();
  return folder;
}

const isVideo = (name) => VIDEO_EXT.has(path.extname(name).toLowerCase());

export function removeFolder(id) {
  db.folders = db.folders.filter((f) => f.id !== id);
  save();
}

/** True when another program still has the file open for writing (a copy or an export in progress). Windows only. */
async function stillBeingWritten(file) {
  if (process.platform !== 'win32') return false;
  try { await (await fs.promises.open(file, 'r+')).close(); return false; } catch (e) { return e.code === 'EBUSY' || e.code === 'EPERM'; }
}

let scanning = false;
export async function scan() {
  // One scan at a time. A folder on a network drive that has gone away can take a long while to answer.
  if (scanning) return;
  scanning = true;
  try {
    for (const folder of [...db.folders]) {
      let entries;
      try { entries = await fs.promises.readdir(folder.path, { withFileTypes: true }); } catch { folder.missing = true; continue; }
      folder.missing = false;
      folder.seen ??= [];
      folder.initial ??= [];
      // shortcut: top level of the folder only. Walk subfolders here if creators keep one folder per shoot.
      for (const entry of entries) {
        if (!entry.isFile() || !isVideo(entry.name)) continue;
        const file = path.join(folder.path, entry.name);
        let stat;
        try { stat = await fs.promises.stat(file); } catch { continue; } // moved or deleted since the listing
        // Each file is picked up once, and a video the user removed from Sixcut stays removed. A new
        // export saved under the same name has a new size or date, so it counts as a new video.
        const key = `${entry.name}\t${stat.size}\t${Math.round(stat.mtimeMs)}`;
        const legacy = folder.seen.indexOf(entry.name); // written by versions that remembered the name only
        if (legacy >= 0) { folder.seen[legacy] = key; save(); continue; }
        if (folder.seen.includes(key)) continue;
        // A file still being copied or recorded keeps growing; wait until two scans agree on its size.
        const settled = sizes.get(file) === stat.size && Date.now() - stat.mtimeMs > 5000;
        sizes.set(file, stat.size);
        if (!settled || await stillBeingWritten(file)) continue;
        sizes.delete(file);
        const old = folder.initial.includes(entry.name) && stat.mtimeMs < folder.addedAt;
        folder.seen.push(key);
        save();
        try {
          // Videos that were here before the folder was added only join the library. Rendering a whole
          // archive unasked would fill the disk; the creator opens the ones they want.
          createProject(file, { autopilot: old ? 'off' : folder.autopilot });
        } catch (e) { console.error(`Could not add ${file}: ${e.message}`); }
      }
    }
  } finally { scanning = false; }
}

export function start() {
  scan();
  setInterval(scan, 5000).unref();
}

/** Directory listing for the folder picker in the browser, which cannot see real paths itself. */
export function browse(dir) {
  if (!dir) {
    const roots = process.platform === 'win32'
      ? 'CDEFGHIJKLMNOPQRSTUVWXYZAB'.split('').map((l) => `${l}:\\`).filter((r) => fs.existsSync(r))
      : ['/'];
    return { dir: '', parent: null, dirs: [process.env.USERPROFILE || process.env.HOME, ...roots].filter(Boolean).map((p) => ({ name: p, path: p })), files: [] };
  }
  dir = path.resolve(dir);
  const entries = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.') && !e.name.startsWith('$'));
  const parent = path.dirname(dir);
  return {
    dir,
    parent: parent === dir ? '' : parent,
    dirs: entries.filter((e) => e.isDirectory()).map((e) => ({ name: e.name, path: path.join(dir, e.name) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    files: entries.filter((e) => e.isFile() && VIDEO_EXT.has(path.extname(e.name).toLowerCase()))
      .map((e) => ({ name: e.name, path: path.join(dir, e.name) })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
