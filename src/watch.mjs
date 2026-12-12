// Watched folders: point Sixcut at a folder and every video in it is picked up where it lies.
import fs from 'node:fs';
import path from 'node:path';
import { db, save, newId, DATA } from './store.mjs';
import { createProject, VIDEO_EXT } from './pipeline.mjs';

const sizes = new Map(); // path -> size at the previous scan, to tell when a file has finished copying

export function addFolder(dir, autopilot = 'render') {
  dir = path.resolve(dir);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`Folder not found: ${dir}`);
  if (dir.startsWith(DATA)) throw new Error('Pick a folder outside Sixcut\'s own data folder.');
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

export function scan() {
  for (const folder of db.folders) {
    let entries;
    try { entries = fs.readdirSync(folder.path, { withFileTypes: true }); } catch { folder.missing = true; continue; }
    folder.missing = false;
    folder.seen ??= [];
    folder.initial ??= [];
    // shortcut: top level of the folder only. Walk subfolders here if creators keep one folder per shoot.
    for (const entry of entries) {
      // Each file is picked up once. A video the user removed from Sixcut stays removed.
      if (!entry.isFile() || !isVideo(entry.name) || folder.seen.includes(entry.name)) continue;
      const file = path.join(folder.path, entry.name);
      let stat;
      try { stat = fs.statSync(file); } catch { continue; } // moved or deleted since the listing
      // A file still being copied or recorded keeps growing; wait until two scans agree on its size.
      const settled = sizes.get(file) === stat.size && Date.now() - stat.mtimeMs > 5000;
      sizes.set(file, stat.size);
      if (!settled) continue;
      sizes.delete(file);
      const old = folder.initial.includes(entry.name);
      folder.seen.push(entry.name);
      save();
      try {
        // Videos that were here before the folder was added only join the library. Rendering a whole
        // archive unasked would fill the disk; the creator opens the ones they want.
        createProject(file, { autopilot: old ? 'off' : folder.autopilot });
      } catch (e) { console.error(`Could not add ${file}: ${e.message}`); }
    }
  }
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
