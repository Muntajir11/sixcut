// Audio analysis: where the silences are and which stretches are worth cutting into clips.
// The functions below `measureLevels` are pure, so they are tested without ffmpeg.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg } from './ffmpeg.mjs';

export const STEP = 0.1; // seconds per loudness sample

/** Loudness of the file in dB, one value per STEP seconds. */
export async function measureLevels(file, dir) {
  await ffmpeg(['-i', file, '-vn', '-af',
    'aresample=8000,asetnsamples=n=800:p=0,astats=metadata=1:reset=1,' +
    'ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=levels.txt',
    '-f', 'null', '-'], { cwd: dir });
  const file2 = path.join(dir, 'levels.txt');
  const levels = parseLevels(fs.readFileSync(file2, 'utf8'));
  fs.rmSync(file2);
  return levels;
}

export function parseLevels(text) {
  const out = [];
  for (const m of text.matchAll(/RMS_level=(\S+)/g)) {
    const v = Number(m[1]);
    out.push(Number.isFinite(v) ? Math.max(v, -90) : -90);
  }
  return out;
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

/** Anything quieter than this counts as silence: 30 dB under the loud parts of this recording. */
export function silenceThreshold(levels) {
  return levels.length ? percentile(levels, 0.9) - 30 : -60;
}

/** Runs of quiet at least `minDur` seconds long, as [{start, end}] in seconds. */
export function findSilences(levels, { minDur = 0.6 } = {}) {
  const thresh = silenceThreshold(levels);
  const out = [];
  let from = -1;
  for (let i = 0; i <= levels.length; i++) {
    const quiet = i < levels.length && levels[i] < thresh;
    if (quiet && from < 0) from = i;
    if (!quiet && from >= 0) {
      if ((i - from) * STEP >= minDur) out.push({ start: round(from * STEP), end: round(i * STEP) });
      from = -1;
    }
  }
  return out;
}

/**
 * Propose short clips. Each clip starts where someone starts talking and ends at a pause,
 * and the stretches with the most sound in them win.
 */
export function pickClips(levels, silences, duration, { count, min = 15, target = 30, max = 60 } = {}) {
  if (duration < 3) return [];
  if (duration <= max) return [{ start: 0, end: round(duration) }];
  count ??= Math.min(5, Math.max(1, Math.floor(duration / 40)));

  const thresh = silenceThreshold(levels);
  // Prefix sums of "how far above silence", so any window's score is one subtraction.
  const sum = new Float64Array(levels.length + 1);
  levels.forEach((v, i) => { sum[i + 1] = sum[i] + Math.max(0, v - thresh); });
  const score = (a, b) => {
    const i = Math.min(levels.length, Math.round(a / STEP));
    const j = Math.min(levels.length, Math.round(b / STEP));
    return j > i ? (sum[j] - sum[i]) / (j - i) : 0;
  };

  const starts = [0, ...silences.map((s) => s.end)].filter((s) => s + min <= duration);
  const pauses = silences.map((s) => s.start);
  const candidates = starts.map((start) => {
    const ends = pauses.filter((e) => e >= start + min && e <= start + max);
    const end = ends.length
      ? ends.reduce((best, e) => (Math.abs(e - start - target) < Math.abs(best - start - target) ? e : best))
      : Math.min(start + target, duration);
    return { start: round(start), end: round(end), score: score(start, end) };
  }).sort((a, b) => b.score - a.score);

  const picked = [];
  for (const c of candidates) {
    if (picked.length >= count) break;
    if (picked.every((p) => c.end <= p.start || c.start >= p.end)) picked.push(c);
  }
  return picked.sort((a, b) => a.start - b.start).map(({ start, end }) => ({ start, end }));
}

const endsSentence = (text) => /[.!?\u2026]["')\]]?$/.test(text);

/**
 * Move each clip's start to where a sentence begins and its end to where one finishes, when a
 * sentence boundary is within `reach` seconds. Clips that cut someone off mid-sentence are the
 * most common complaint about automatic clipping.
 * @param segs transcript pieces [{ s, e, t }] in order
 */
export function snapToSentences(clips, segs, { reach = 4 } = {}) {
  if (!segs.length) return clips;
  const starts = segs.filter((seg, i) => i === 0 || endsSentence(segs[i - 1].t)).map((seg) => seg.s);
  const ends = segs.filter((seg) => endsSentence(seg.t)).map((seg) => seg.e);
  const near = (list, t) => {
    const best = list.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), Infinity);
    return Math.abs(best - t) <= reach ? best : t;
  };
  return clips.map((c) => {
    const start = near(starts, c.start);
    const end = near(ends, c.end);
    return end - start >= 3 ? { ...c, start, end } : c;
  });
}

/**
 * The parts of [start, end] to keep once long silences are cut out, as [[from, to], ...].
 * `pad` seconds of each silence are kept on both sides so words are not clipped.
 */
export function keepIntervals(start, end, silences, { pad = 0.15 } = {}) {
  const keep = [];
  let cursor = start;
  for (const s of silences) {
    const a = s.start + pad;
    const b = s.end - pad;
    if (b <= a || b <= start || a >= end) continue;
    if (a > cursor) keep.push([round(cursor), round(Math.min(a, end))]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < end) keep.push([round(cursor), round(end)]);
  return keep.filter(([a, b]) => b - a >= 0.05);
}

/** A few hundred peaks for drawing the waveform in the browser. */
export function waveform(levels, points = 600) {
  if (!levels.length) return [];
  const size = Math.max(1, Math.ceil(levels.length / points));
  const out = [];
  for (let i = 0; i < levels.length; i += size) {
    out.push(Math.round(Math.max(...levels.slice(i, i + size))));
  }
  return out;
}

const round = (n) => Math.round(n * 100) / 100;
