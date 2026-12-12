// Small HTTP helpers shared by the uploaders. Videos go straight from this computer to the platform.
import fs from 'node:fs';
import https from 'node:https';
import { record } from '../privacy.mjs';

/** Send a file as the raw request body, streaming from disk, and return the parsed response. */
export function sendFile(url, file, { method = 'POST', headers = {}, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const size = fs.statSync(file).size;
    const req = https.request(url, { method, headers: { 'Content-Length': size, ...headers } }, (res) => {
      let body = '';
      res.on('error', reject);
      res.on('data', (d) => { body += d; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(body); } catch { /* not JSON */ }
        if (res.statusCode >= 200 && res.statusCode < 300) { record(url, size); return resolve({ json, body, headers: res.headers }); }
        reject(new Error(json?.error?.message || json?.debug_info?.message || `Upload failed (HTTP ${res.statusCode}): ${body.slice(0, 300)}`));
      });
    });
    req.on('error', reject);
    // A connection that goes silent must fail, or it would block every later upload.
    req.setTimeout(600_000, () => req.destroy(new Error('The upload stalled: nothing from the platform for ten minutes.')));
    let sent = 0;
    fs.createReadStream(file)
      .on('data', (chunk) => { sent += chunk.length; onProgress?.(sent / size); })
      .on('error', (e) => req.destroy(e))
      .pipe(req);
  });
}

/** fetch that returns JSON and turns platform error bodies into readable Error messages. */
export async function api(url, init) {
  record(url, typeof init?.body === 'string' ? Buffer.byteLength(init.body) : 0);
  const res = await fetch(url, init);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (res.ok && !json?.error) return json ?? {};
  const e = json?.error;
  const err = new Error(e?.error_user_msg || e?.message || json?.error_description || (typeof e === 'string' ? e : '') || `HTTP ${res.status}: ${text.slice(0, 300)}`);
  err.code = e?.code;
  throw err;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
