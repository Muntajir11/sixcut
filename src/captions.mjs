// Speech to subtitles with the Whisper filter built into FFmpeg 8+. Runs entirely on this computer.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DATA } from './store.mjs';
import { ffmpeg, hasFilter } from './ffmpeg.mjs';
import { selectExpr } from './render.mjs';

export const MODELS = { tiny: 78, base: 148, small: 488, medium: 1530 }; // name -> size in MB
const MODEL_DIR = path.join(DATA, 'models');

export const modelPath = (name) => path.join(MODEL_DIR, `ggml-${name}.bin`);

let downloading = null;
/** Fetch the speech model once. This is the only download Sixcut ever makes. */
export async function ensureModel(name, onProgress) {
  if (!(name in MODELS)) throw new Error(`Unknown caption model "${name}".`);
  if (!(await hasFilter('whisper'))) {
    throw new Error('Captions need FFmpeg 8 or newer built with Whisper. Update FFmpeg or turn captions off.');
  }
  const file = modelPath(name);
  if (fs.existsSync(file)) return file;
  downloading ??= (async () => {
    fs.mkdirSync(MODEL_DIR, { recursive: true });
    const res = await fetch(`https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-${name}.bin`);
    if (!res.ok) throw new Error(`Could not download the caption model (HTTP ${res.status}).`);
    const total = Number(res.headers.get('content-length')) || MODELS[name] * 1048576;
    let got = 0;
    const counter = async function* (source) {
      for await (const chunk of source) { got += chunk.length; onProgress?.(got / total); yield chunk; }
    };
    await pipeline(Readable.fromWeb(res.body), counter, fs.createWriteStream(file + '.part'));
    fs.renameSync(file + '.part', file);
  })().finally(() => { downloading = null; });
  await downloading;
  return file;
}

/**
 * Write subtitles for the kept parts of `src` to `dir/outName`, timed against the cut result.
 * Returns false when no speech was found.
 */
export async function transcribe({ src, dir, keeps, model, outName }) {
  const base = keeps[0][0];
  const span = keeps.at(-1)[1] - base;
  // Relative path: a drive-letter colon would need escaping inside an ffmpeg filter.
  const rel = path.relative(dir, modelPath(model)).replaceAll('\\', '/');
  const af = [];
  if (keeps.length > 1) af.push(`aselect='${selectExpr(keeps, base)}'`, 'asetpts=N/SR/TB');
  af.push('aresample=16000', 'aformat=sample_fmts=fltp:channel_layouts=mono',
    `whisper=model=${rel}:language=auto:queue=25:max_len=32:destination=${outName}:format=srt`);
  fs.rmSync(path.join(dir, outName), { force: true });
  await ffmpeg(['-ss', String(base), '-t', String(+span.toFixed(3)), '-i', src, '-vn',
    '-af', af.join(','), '-f', 'null', '-'], { cwd: dir });
  const file = path.join(dir, outName);
  return fs.existsSync(file) && /\d --> \d/.test(fs.readFileSync(file, 'utf8'));
}

/** Subtitle file to [{ s, e, t }]: start and end in seconds, and the words said. */
export function parseSrt(srt) {
  const secs = (x) => { const [h, m, rest] = x.split(':'); return h * 3600 + m * 60 + Number(rest.replace(',', '.')); };
  const out = [];
  for (const block of srt.split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lines[i].split('-->').map((x) => secs(x.trim()));
    const t = lines.slice(i + 1).join(' ');
    if (t) out.push({ s: Math.round(a * 100) / 100, e: Math.round(b * 100) / 100, t });
  }
  return out;
}

/** Plain text of a subtitle file, for feeding a transcript to the AI suggestions. */
export const srtToText = (srt) => srt.split(/\r?\n/)
  .filter((l) => l.trim() && !/^\d+$/.test(l.trim()) && !l.includes('-->'))
  .map((l) => l.trim()).join(' ');
