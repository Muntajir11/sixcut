// Build check: transcribe a spoken audio file with the bundled speech engine and print the words.
//   WHISPER_CLI=... FFMPEG_PATH=... node build/caption-check.mjs speech.wav
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SIXCUT_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sixcut-check-'));
const { ensureModel, transcribe, srtToText, speechEngine } = await import('../src/captions.mjs');
const { probe } = await import('../src/ffmpeg.mjs');

const src = path.resolve(process.argv[2]);
const dir = process.env.SIXCUT_DATA;
console.log('Speech engine:', await speechEngine());
await ensureModel('tiny');
const { duration } = await probe(src).catch(() => ({ duration: 30 }));
const ok = await transcribe({ src, dir, keeps: [[0, duration || 30]], model: 'tiny', outName: 'check.srt' });
const text = ok ? srtToText(fs.readFileSync(path.join(dir, 'check.srt'), 'utf8')) : '';
console.log('Heard:', text);
if (!/content|video|week/i.test(text)) { console.error('Transcription check failed.'); process.exit(1); }
