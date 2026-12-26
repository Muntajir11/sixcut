import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';

// Every FFmpeg that is running, so none is left behind encoding after Sixcut has quit.
const children = new Set();
export function killAll() { for (const child of children) child.kill(); }

export function exec(bin, args, { cwd, onLine, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, windowsHide: true, signal });
    children.add(child);
    child.on('close', () => children.delete(child));
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => {
      const s = d.toString();
      if (onLine) s.split('\n').forEach(onLine);
      else out += s;
    });
    child.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
    child.on('error', (e) => reject(e.name === 'AbortError' ? e : new Error(
      e.code === 'ENOENT' ? `${bin} was not found. Install FFmpeg and make sure it is on your PATH.` : e.message)));
    child.on('close', (code) => (code === 0 ? resolve(out)
      : reject(new Error(`${bin} failed: ${err.trim().split('\n').slice(-3).join(' | ')}`))));
  });
}

/** Run ffmpeg. `onProgress` gets seconds of output written so far. */
export async function ffmpeg(args, { cwd, onProgress, signal } = {}) {
  const full = ['-hide_banner', '-loglevel', 'error', '-y'];
  // A video with hundreds of cuts makes a filter graph longer than Windows allows on a command
  // line (32,767 characters), so graphs are always handed over in a file ("-/option file").
  const graphs = [];
  for (let i = 0; i < args.length; i++) {
    if (cwd && (args[i] === '-filter_complex' || args[i] === '-af')) {
      const name = `graph-${process.hrtime.bigint()}.txt`;
      fs.writeFileSync(path.join(cwd, name), args[i + 1]);
      graphs.push(path.join(cwd, name));
      full.push(`-/${args[i].slice(1)}`, name);
      i++;
    } else full.push(args[i]);
  }
  try {
    if (!onProgress) return await exec(FFMPEG, full, { cwd, signal });
    return await exec(FFMPEG, [...full.slice(0, -1), '-progress', 'pipe:1', '-nostats', full.at(-1)], {
      cwd,
      signal,
      onLine: (line) => {
        const m = /^out_time_us=(\d+)/.exec(line);
        if (m) onProgress(Number(m[1]) / 1e6);
      },
    });
  } finally {
    for (const file of graphs) fs.rmSync(file, { force: true });
  }
}

export async function ffmpegVersion() {
  return (await exec(FFMPEG, ['-version'])).split('\n')[0];
}

export async function hasFilter(name) {
  return new RegExp(`\\s${name}\\s`).test(await exec(FFMPEG, ['-hide_banner', '-filters']));
}

/** Facts about a video file, with width/height as they are displayed (rotation applied). */
export async function probe(file) {
  const info = JSON.parse(await exec(FFPROBE, [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]));
  const v = info.streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  if (!v) throw new Error('This file has no video track.');
  const rotation = Math.abs(Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0));
  const turned = rotation === 90 || rotation === 270;
  const [n, d] = (v.avg_frame_rate && v.avg_frame_rate !== '0/0' ? v.avg_frame_rate : v.r_frame_rate || '30/1')
    .split('/').map(Number);
  return {
    duration: Number(info.format.duration) || Number(v.duration) || 0,
    width: turned ? v.height : v.width,
    height: turned ? v.width : v.height,
    fps: d ? n / d : 30,
    hasAudio: info.streams.some((s) => s.codec_type === 'audio'),
    bytes: Number(info.format.size) || 0,
  };
}
