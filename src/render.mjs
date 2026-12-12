// Builds the ffmpeg command that turns one stretch of the source into one platform-ready MP4.
import { PROFILES, COVERED_ALL } from './targets.mjs';

// libass measures subtitles on a 384x288 canvas whatever the video size, so pixel distances on
// the 1080x1920 frame are converted to that canvas.
const sub = (px, of, canvas) => Math.ceil((px / of) * canvas);
const CAPTION_STYLE = {
  // Vertical captions sit just above the area the apps cover at the bottom, and inside the side
  // columns of buttons, so no platform hides them.
  vertical: 'FontName=Arial,FontSize=11,Bold=1,BorderStyle=1,Outline=1.2,Shadow=0,Alignment=2,' +
    `MarginV=${sub(COVERED_ALL.bottom + 24, 1920, 288)},MarginL=${sub(COVERED_ALL.left + 16, 1080, 384)},MarginR=${sub(COVERED_ALL.right + 16, 1080, 384)}`,
  portrait: 'FontName=Arial,FontSize=12,Bold=1,BorderStyle=1,Outline=1.2,Shadow=0,Alignment=2,MarginV=28,MarginL=24,MarginR=24',
  landscape: 'FontName=Arial,FontSize=15,Bold=1,BorderStyle=1,Outline=1.2,Shadow=0,Alignment=2,MarginV=18',
};

export const selectExpr = (keeps, base) =>
  keeps.map(([a, b]) => `between(t,${+(a - base).toFixed(3)},${+(b - base).toFixed(3)})`).join('+');

function reframe(src, { w, h }, mode) {
  const same = Math.abs(src.width / src.height - w / h) < 0.01;
  if (same) return `scale=${w}:${h}`;
  if (mode === 'crop') return `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
  // Fit the whole picture and fill the bars with a blurred copy of itself.
  // The copy is blurred at quarter size, which looks the same and is far faster.
  const [qw, qh] = [w / 4, h / 4].map((n) => Math.round(n / 2) * 2);
  return `split[bgsrc][fgsrc];` +
    `[bgsrc]scale=${qw}:${qh}:force_original_aspect_ratio=increase,crop=${qw}:${qh},boxblur=8:2,scale=${w}:${h}[bg];` +
    `[fgsrc]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];` +
    `[bg][fg]overlay=(W-w)/2:(H-h)/2`;
}

/**
 * @param keeps absolute [from, to] pairs of the source to keep, in order
 * @param srt   subtitle file name relative to the ffmpeg working directory, or null
 * @returns {{args: string[], duration: number}}
 */
export function buildRender({ src, info, keeps, profile, mode, normalize, srt, maxBytes, out }) {
  const p = PROFILES[profile];
  const base = keeps[0][0];
  const span = keeps.at(-1)[1] - base;
  const duration = keeps.reduce((n, [a, b]) => n + b - a, 0);
  const cut = keeps.length > 1;
  const fps = Math.min(60, Math.max(24, Math.round(info.fps || 30)));
  const sel = selectExpr(keeps, base);

  let v = `[0:v]fps=${fps}`;
  // shortcut: cuts land on frame boundaries, so audio and video can drift by up to one frame
  // per cut. Switch to trim+concat per interval if long, heavily cut videos show lip-sync drift.
  if (cut) v += `,select='${sel}',setpts=N/FRAME_RATE/TB`;
  v += `,${reframe(info, p, mode)},setsar=1`;
  if (srt) v += `,subtitles=${srt}:force_style='${CAPTION_STYLE[profile]}'`;
  v += ',format=yuv420p[v]';

  let a = info.hasAudio ? '[0:a]' : '[1:a]';
  const af = [];
  if (info.hasAudio && cut) af.push(`aselect='${sel}'`, 'asetpts=N/SR/TB');
  // -14 LUFS is the loudness YouTube, Facebook and Instagram all normalise to.
  if (info.hasAudio && normalize) af.push('loudnorm=I=-14:TP=-1.5:LRA=11');
  af.push('aresample=48000');
  a += af.join(',') + '[a]';

  // Stay under the platform's file-size cap by capping the bitrate for this duration.
  let maxrate = 12_000_000;
  if (maxBytes) maxrate = Math.min(maxrate, Math.floor((maxBytes * 8 * 0.9) / duration) - 192_000);
  if (maxrate < 300_000) throw new Error('This video is too long to fit the platform size limit.');

  const args = ['-ss', String(base), '-t', String(+span.toFixed(3)), '-i', src];
  if (!info.hasAudio) args.push('-f', 'lavfi', '-t', String(+duration.toFixed(3)), '-i', 'anullsrc=r=48000:cl=stereo');
  args.push(
    '-filter_complex', `${v};${a}`, '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
    '-maxrate', String(maxrate), '-bufsize', String(maxrate * 2),
    '-g', String(fps * 2), '-keyint_min', String(fps * 2), '-sc_threshold', '0',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', '-shortest', out);
  return { args, duration };
}
