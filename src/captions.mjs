// Speech to subtitles with the Whisper filter built into FFmpeg 8+. Runs entirely on this computer.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DATA } from './store.mjs';
import { record } from './privacy.mjs';
import { ffmpeg, hasFilter, exec } from './ffmpeg.mjs';
import { selectExpr } from './render.mjs';

export const MODELS = { tiny: 78, base: 148, small: 488, medium: 1530 }; // name -> size in MB
const MODEL_DIR = path.join(DATA, 'models');

export const modelPath = (name) => path.join(MODEL_DIR, `ggml-${name}.bin`);

// Two ways to hear speech: the Whisper filter inside FFmpeg (the Windows full build has it), or
// the whisper.cpp program shipped next to Sixcut where FFmpeg was built without it (macOS, Linux).
const CLI = process.env.WHISPER_CLI;
let how;
/** 'filter', 'cli', or null when this computer cannot transcribe. */
export function speechEngine() {
  how ??= hasFilter('whisper').then((yes) => (yes ? 'filter' : CLI && fs.existsSync(CLI) ? 'cli' : null), () => null);
  return how;
}

const downloading = {}; // model name -> download in progress
/** Fetch the speech model once. This is the only download Sixcut ever makes. */
export async function ensureModel(name, onProgress) {
  if (!(name in MODELS)) throw new Error(`Unknown caption model "${name}".`);
  if (!(await speechEngine())) {
    throw new Error('Captions need FFmpeg 8 or newer built with Whisper. Update FFmpeg or turn captions off.');
  }
  const file = modelPath(name);
  if (fs.existsSync(file)) return file;
  downloading[name] ??= (async () => {
    fs.mkdirSync(MODEL_DIR, { recursive: true });
    const modelUrl = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-${name}.bin`;
    record(modelUrl, 0);
    const res = await fetch(modelUrl);
    if (!res.ok) throw new Error(`Could not download the caption model (HTTP ${res.status}).`);
    const total = Number(res.headers.get('content-length')) || MODELS[name] * 1048576;
    let got = 0;
    const counter = async function* (source) {
      for await (const chunk of source) { got += chunk.length; onProgress?.(got / total); yield chunk; }
    };
    await pipeline(Readable.fromWeb(res.body), counter, fs.createWriteStream(file + '.part'));
    fs.renameSync(file + '.part', file);
  })().finally(() => { delete downloading[name]; });
  await downloading[name];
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
  fs.rmSync(path.join(dir, outName), { force: true });
  if ((await speechEngine()) === 'cli') {
    // Hand whisper.cpp the same cut audio as a 16 kHz mono WAV, and let it write the subtitle file.
    const wav = `${outName}.wav`;
    await ffmpeg(['-ss', String(base), '-t', String(+span.toFixed(3)), '-i', src, '-vn',
      '-af', [...af, 'aresample=16000'].join(','), '-ac', '1', '-c:a', 'pcm_s16le', wav], { cwd: dir });
    try {
      await exec(CLI, ['-m', modelPath(model), '-f', wav, '-l', 'auto', '-ml', '32', '-osrt', '-of', outName.replace(/\.srt$/, ''), '-np'], { cwd: dir });
    } finally { fs.rmSync(path.join(dir, wav), { force: true }); }
    const made = path.join(dir, outName);
    return fs.existsSync(made) && /\d --> \d/.test(fs.readFileSync(made, 'utf8'));
  }
  af.push('aresample=16000', 'aformat=sample_fmts=fltp:channel_layouts=mono',
    `whisper=model=${rel}:language=auto:queue=25:max_len=32:destination=${outName}:format=srt`);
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
