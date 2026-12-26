// What Sixcut keeps on disk, and clearing what is no longer needed.
import fs from 'node:fs';
import path from 'node:path';
import { db, save, DATA } from './store.mjs';
import { outputFile } from './pipeline.mjs';

const HOUR = 3600e3;
const remove = (file) => { try { fs.rmSync(file, { recursive: true, force: true }); return true; } catch { return false; } };
function sizeOf(target) {
  try {
    const st = fs.statSync(target);
    if (!st.isDirectory()) return st.size;
    return fs.readdirSync(target).reduce((n, name) => n + sizeOf(path.join(target, name)), 0);
  } catch { return 0; }
}

/** Rendered files that no waiting post still needs. They can be made again from the original video at any time. */
function spare(project) {
  const needed = new Set(db.posts.filter((p) => p.projectId === project.id && ['queued', 'uploading'].includes(p.status)).map((p) => p.outputKey));
  return Object.values(project.outputs).filter((o) => o.status === 'done' && !needed.has(o.key));
}

export function usage() {
  const sum = (list) => list.reduce((n, o) => n + (o.bytes ?? 0), 0);
  return {
    total: sizeOf(DATA),
    renders: sum(db.projects.flatMap((p) => Object.values(p.outputs).filter((o) => o.status === 'done'))),
    reclaim: sum(db.projects.flatMap(spare)),
    copies: sizeOf(path.join(DATA, 'uploads')),
    models: sizeOf(path.join(DATA, 'models')),
  };
}

/** Remove spare rendered files, all of them or only those made more than `olderThanDays` ago. Returns bytes freed. */
export function clean(olderThanDays = 0) {
  let freed = 0;
  for (const project of db.projects) {
    for (const out of spare(project)) {
      if (olderThanDays && Date.now() - (out.renderedAt ?? 0) < olderThanDays * 24 * HOUR) continue;
      if (!remove(outputFile(project, out.key))) continue; // open in a player right now; next time
      freed += out.bytes ?? 0;
      delete project.outputs[out.key];
    }
  }
  if (freed) save();
  return freed;
}

/** Leftovers from a crash or from a file that was open when its video was removed. Run once at start. */
export function sweep() {
  const old = (file) => { try { return Date.now() - fs.statSync(file).mtimeMs > HOUR; } catch { return false; } };
  const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
  const ids = new Set(db.projects.map((p) => p.id));
  for (const name of list(path.join(DATA, 'projects'))) {
    const dir = path.join(DATA, 'projects', name);
    if (!ids.has(name)) { if (old(dir)) remove(dir); continue; }
    for (const file of list(dir)) if (file === 'cover-source' || file.startsWith('part-')) remove(path.join(dir, file));
  }
  const sources = new Set(db.projects.map((p) => path.resolve(p.source)));
  for (const name of list(path.join(DATA, 'uploads'))) {
    const file = path.join(DATA, 'uploads', name);
    if (!sources.has(path.resolve(file)) && old(file)) remove(file);
  }
  for (const name of list(path.join(DATA, 'models'))) if (name.endsWith('.part') && old(path.join(DATA, 'models', name))) remove(path.join(DATA, 'models', name));
  if (db.settings.keepRenders > 0) clean(db.settings.keepRenders);
}
