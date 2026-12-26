// Small HTTP helpers shared by the uploaders. Videos go straight from this computer to the platform.
import fs from 'node:fs';
import https from 'node:https';
import { record } from '../privacy.mjs';

/** True when the request never reached the platform: no internet, a sleeping network card, DNS not up yet. */
export function isOffline(e) {
  for (let err = e; err; err = err.cause) {
    if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENETUNREACH', 'ENETDOWN', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET'].includes(err.code)) return true;
    if (err.message === 'fetch failed') return true;
  }
  return false;
}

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
    // What was sent before a failure still left this computer, so it is still written in the privacy log.
    req.on('error', (e) => { if (sent) record(url, sent); stream.destroy(); reject(e); });
    // A connection that goes silent must fail, or it would block every later upload.
    req.setTimeout(600_000, () => req.destroy(new Error('The upload stalled: nothing from the platform for ten minutes.')));
    let sent = 0;
    const stream = fs.createReadStream(file);
    stream
      .on('data', (chunk) => { sent += chunk.length; onProgress?.(sent / size); })
      .on('error', (e) => req.destroy(e))
      .pipe(req);
  });
}

/** fetch that returns JSON and turns platform error bodies into readable Error messages. */
export async function api(url, init) {
  record(url, typeof init?.body === 'string' ? Buffer.byteLength(init.body) : 0);
  const res = await fetch(url, init);
  // A redirect to another host is a connection too, and belongs in the privacy log.
  if (res.redirected && new URL(res.url).host !== new URL(url).host) record(res.url, 0);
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
