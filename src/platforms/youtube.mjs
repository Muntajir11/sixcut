// YouTube Data API v3: sign in with Google, then resumable upload.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { db, save } from '../store.mjs';
import { shipped as ship } from './shipped.mjs';
import { record } from '../privacy.mjs';
import { api, sendFile, isOffline } from './net.mjs';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly';

const g = () => db.settings.google;
export const connected = () => Boolean(g().tokens?.refresh_token);
/** The channel a post would go to now, so a post queued for another channel is not sent to this one. */
export const accountId = () => g().channel?.id ?? null;

// One-click sign-in: a build of Sixcut can ship its publisher's Google sign-in (oauth-client.json).
// Either a Desktop-app client whose secret Google does not treat as confidential, or just the public
// client ID plus a relay that holds the secret. A creator's own keys, when entered, win.
const shipped = ship.google;
export const oneClick = () => Boolean(shipped.clientId);
const viaRelay = () => Boolean(ship.relay && !g().clientId && !shipped.clientSecret);
const client = () => (g().clientId
  ? { client_id: g().clientId, ...(g().clientSecret && { client_secret: g().clientSecret }) }
  : { client_id: shipped.clientId, ...(shipped.clientSecret && { client_secret: shipped.clientSecret }) });

/** Ask Google's token endpoint, directly or through the relay that holds the secret. */
async function tokenCall(params) {
  if (viaRelay()) {
    return api(`${ship.relay}/google/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) });
  }
  return api(TOKEN, { method: 'POST', body: new URLSearchParams({ ...client(), ...params }) });
}

const pending = new Map(); // state -> PKCE verifier, for sign-ins in flight

export function authUrl(redirectUri) {
  if (!client().client_id) throw new Error('Enter your Google OAuth client ID first.');
  const state = crypto.randomBytes(16).toString('hex');
  const verifier = crypto.randomBytes(48).toString('base64url');
  pending.set(state, verifier);
  return AUTH + '?' + new URLSearchParams({
    client_id: client().client_id, redirect_uri: redirectUri, response_type: 'code', scope: SCOPE,
    state, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent',
  });
}

export async function finishAuth({ code, state }, redirectUri) {
  const verifier = pending.get(state);
  if (!verifier) throw new Error('This sign-in link has expired. Start again from Accounts.');
  pending.delete(state);
  const tokens = await tokenCall({ code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirectUri });
  // Google lets people untick permissions on its screen. Without the upload one, nothing could be posted.
  if (tokens.scope && !tokens.scope.includes('youtube.upload')) throw new Error('The permission to upload videos was not ticked on Google\'s screen. Sign in again and leave it ticked.');
  if (!tokens.refresh_token) throw new Error('Google did not return a lasting sign-in. Start again from Accounts.');
  g().tokens = { ...tokens, expires_at: Date.now() + tokens.expires_in * 1000 };
  save();
  // The channel name is for display; the sign-in stands without it.
  const me = await api('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', await auth()).catch(() => ({}));
  g().channel = me.items?.[0] ? { id: me.items[0].id, title: me.items[0].snippet.title } : null;
  save();
}

async function accessToken() {
  const t = g().tokens;
  if (!t?.refresh_token) throw new Error('YouTube is not connected. Connect it under Accounts.');
  if (t.expires_at - Date.now() > 60_000) return t.access_token;
  let fresh;
  try {
    fresh = await tokenCall({ grant_type: 'refresh_token', refresh_token: t.refresh_token });
  } catch (e) {
    // No internet is not an expired sign-in: say so, and let the queue try again.
    if (isOffline(e)) throw e;
    throw new Error(`YouTube no longer accepts this sign-in (${e.message}). Reconnect YouTube under Accounts.`);
  }
  g().tokens = { ...t, ...fresh, expires_at: Date.now() + fresh.expires_in * 1000 };
  save();
  return g().tokens.access_token;
}

const auth = async () => ({ headers: { Authorization: `Bearer ${await accessToken()}` } });

/** Upload one file. A vertical video of three minutes or less becomes a Short on YouTube's side. */
/** Put a custom thumbnail on a video. YouTube allows this only for channels that verified a phone number. */
export async function setThumbnail(videoId, picture) {
  const token = await accessToken();
  const address = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`;
  const body = fs.readFileSync(picture);
  record(address, body.length);
  const res = await fetch(address, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body });
  if (res.ok) return null;
  // YouTube writes its reasons with HTML tags in them.
  const reason = ((await res.json().catch(() => ({}))).error?.message ?? `HTTP ${res.status}`).replace(/<[^>]+>/g, '');
  return res.status === 403
    ? 'Posted, but YouTube did not take the thumbnail. Custom thumbnails need a channel with a verified phone number: youtube.com/verify'
    : `Posted, but YouTube did not take the thumbnail: ${reason}`;
}

export async function upload({ file, text, privacy, isShort, cover, onProgress }) {
  const token = await accessToken();
  const size = fs.statSync(file).size;
  record('https://www.googleapis.com/upload/youtube/v3/videos', 0);
  const start = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify({
      snippet: { title: text.title || 'Untitled', description: text.description, tags: text.tags, categoryId: '22' },
      status: { privacyStatus: privacy || 'public', selfDeclaredMadeForKids: false },
    }),
  });
  const session = start.headers.get('location');
  if (!start.ok || !session) {
    if (start.status === 401) throw new Error('YouTube no longer accepts this sign-in. Reconnect YouTube under Accounts.');
    const body = await start.json().catch(() => ({}));
    throw new Error(body.error?.message || `YouTube refused the upload (HTTP ${start.status}).`);
  }
  // shortcut: one PUT for the whole file, so a dropped connection restarts from zero on retry.
  // Use the session's Content-Range resume protocol if large uploads on poor links become common.
  const { json } = await sendFile(session, file, {
    method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'video/mp4' }, onProgress,
  });
  // The bytes are on YouTube at this point, so an odd reply must not look like a failure.
  if (!json?.id) return { remoteId: null, url: 'https://studio.youtube.com', note: 'Uploaded, but YouTube did not send back a link. Find it in YouTube Studio.' };
  // The video is up by now, so a refused thumbnail is a note on the post, never a failed post.
  const note = cover && !isShort ? await setThumbnail(json.id, cover).catch((e) => `Posted, but the thumbnail could not be sent: ${e.message}`) : null;
  return { remoteId: json.id, url: isShort ? `https://www.youtube.com/shorts/${json.id}` : `https://youtu.be/${json.id}`, ...(note ? { note } : {}) };
}

/**
 * What YouTube itself says about an uploaded video, as { state: 'live' | 'processing' | 'problem', text }.
 * `video` is one item of videos.list?part=status, or undefined when YouTube returned none.
 */
export function verdict(video, wanted) {
  if (!video) return { state: 'processing', text: 'Uploaded. YouTube has not listed it yet' };
  const s = video.status;
  if (s.uploadStatus === 'rejected') return { state: 'problem', text: `YouTube rejected this video (${s.rejectionReason ?? 'no reason given'}).` };
  if (s.uploadStatus === 'failed') return { state: 'problem', text: `YouTube could not process this video (${s.failureReason ?? 'no reason given'}).` };
  if (s.uploadStatus === 'deleted') return { state: 'problem', text: 'This video has been deleted on YouTube.' };
  if (s.uploadStatus !== 'processed') return { state: 'processing', text: 'Uploaded. YouTube is processing it' };
  // YouTube can hold uploads from an unaudited API project as private whatever was asked for.
  if (wanted && s.privacyStatus !== wanted) return { state: 'live', text: `On YouTube, but it is ${s.privacyStatus}, not ${wanted} as you asked. Change it in YouTube Studio` };
  return { state: 'live', text: `Confirmed live on YouTube (${s.privacyStatus})` };
}

export async function confirm(post) {
  const res = await api(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(post.remoteId)}`, await auth());
  return verdict(res.items?.[0], post.privacy);
}

/**
 * Take credentials from an existing YouTube automation instead of signing in through the browser.
 * The refresh token only works with the client ID and secret that created it, so all three travel together.
 */
export async function useEnv(env = process.env) {
  // GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are the names most existing upload scripts use.
  const found = {
    YOUTUBE_CLIENT_ID: env.YOUTUBE_CLIENT_ID || env.GOOGLE_CLIENT_ID,
    YOUTUBE_CLIENT_SECRET: env.YOUTUBE_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET,
    YOUTUBE_REFRESH_TOKEN: env.YOUTUBE_REFRESH_TOKEN,
  };
  const { YOUTUBE_CLIENT_ID: id, YOUTUBE_CLIENT_SECRET: secret, YOUTUBE_REFRESH_TOKEN: token } = found;
  const missing = Object.keys(found).filter((n) => !found[n]);
  if (missing.length === 3) return null;
  if (missing.length) return `YouTube: .env is missing ${missing.join(', ')}.`;
  if (g().clientId !== id || g().clientSecret !== secret || g().tokens?.refresh_token !== token) {
    Object.assign(g(), { clientId: id, clientSecret: secret, tokens: { refresh_token: token, access_token: '', expires_at: 0 }, channel: null });
    save();
  }
  // Prove the credentials work now, not at the first upload.
  try { await accessToken(); } catch (e) { return `YouTube: the credentials in .env were rejected. ${e.message}`; }
  // The channel name needs read access, which an upload-only token does not have. It is only a label.
  const me = await api('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', await auth()).catch(() => null);
  g().channel = me?.items?.[0] ? { id: me.items[0].id, title: me.items[0].snippet.title } : null;
  save();
  return `YouTube: connected with the credentials from .env${g().channel ? ` (${g().channel.title})` : ''}.`;
}

export function disconnect() {
  g().tokens = null;
  g().channel = null;
  save();
}
