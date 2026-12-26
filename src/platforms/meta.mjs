// Facebook Pages and Instagram professional accounts through Meta's Graph API,
// signed in with your own Meta app. Flows follow the v27.0 publishing guides.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, save } from '../store.mjs';
import { api, sendFile, sleep } from './net.mjs';
import { shipped } from './shipped.mjs';

const V = 'v27.0';
const G = `https://graph.facebook.com/${V}`;
const SCOPE = 'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish';

const m = () => db.settings.meta;
const page = () => m().pages.find((p) => p.id === m().pageId) ?? m().pages[0];
// Facebook sign-ins end after about 60 days. Past that date nothing can be posted, so it does not count as connected.
const signedIn = () => Boolean(m().userToken) && (!m().expiresAt || m().expiresAt > Date.now());
export const facebookConnected = () => Boolean(signedIn() && page());
export const instagramConnected = () => Boolean(signedIn() && page()?.ig);
/** The Page or Instagram account a post would go to now. */
export const accountId = (platform) => (platform === 'instagram' ? page()?.ig?.id : page()?.id) ?? null;
/** Days until the Facebook sign-in ends, or null when not signed in. */
export const daysLeft = () => (m().userToken && m().expiresAt ? Math.floor((m().expiresAt - Date.now()) / 86400e3) : null);

// A creator's own Meta app wins; otherwise the publisher's app, signed in through the relay.
export const oneClick = () => Boolean(shipped.meta.appId && shipped.relay);
const appId = () => m().appId || shipped.meta.appId || '';
const viaRelay = () => !m().appId && oneClick();

const pending = new Set();

export function authUrl(redirectUri) {
  if (!appId()) throw new Error('Enter your Meta app ID first.');
  const state = crypto.randomBytes(16).toString('hex');
  pending.add(state);
  return `https://www.facebook.com/${V}/dialog/oauth?` + new URLSearchParams({
    client_id: appId(), redirect_uri: redirectUri, state, scope: SCOPE,
  });
}

export async function finishAuth({ code, state }, redirectUri) {
  if (!pending.delete(state)) throw new Error('This sign-in link has expired. Start again from Accounts.');
  let long;
  if (viaRelay()) {
    long = await api(`${shipped.relay}/meta/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, redirect_uri: redirectUri }) });
  } else {
    const app = { client_id: m().appId, client_secret: m().appSecret };
    const short = await api(`${G}/oauth/access_token?` + new URLSearchParams({ ...app, redirect_uri: redirectUri, code }));
    long = await api(`${G}/oauth/access_token?` + new URLSearchParams({
      ...app, grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token }));
  }
  m().userToken = long.access_token;
  m().expiresAt = Date.now() + (long.expires_in || 60 * 86400) * 1000;
  await loadPages();
}

export async function loadPages() {
  const res = await api(`${G}/me/accounts?` + new URLSearchParams({
    fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100', access_token: m().userToken }));
  m().pages = (res.data ?? []).map((p) => ({
    id: p.id, name: p.name, token: p.access_token,
    ig: p.instagram_business_account ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username } : null,
  }));
  if (!m().pages.some((p) => p.id === m().pageId)) m().pageId = m().pages[0]?.id ?? '';
  save();
}

function requirePage() {
  const p = page();
  if (!m().userToken || !p) throw new Error('Facebook is not connected. Connect it under Accounts.');
  return p;
}

const friendly = (e) => (e.code === 190
  ? new Error('Your Facebook sign-in has expired. Reconnect Facebook under Accounts.') : e);

const form = (fields) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== '') body.append(k, String(v));
  return { method: 'POST', body };
};

/** A regular Page video: upload session -> file handle -> publish on graph-video. */
export async function uploadFacebookVideo({ file, text, cover, onProgress }) {
  const p = requirePage();
  try {
    const size = fs.statSync(file).size;
    const session = await api(`${G}/${appId()}/uploads?` + new URLSearchParams({
      file_name: path.basename(file), file_length: String(size), file_type: 'video/mp4', access_token: m().userToken }),
    { method: 'POST' });
    const { json } = await sendFile(`${G}/${session.id}`, file, {
      headers: { Authorization: `OAuth ${m().userToken}`, file_offset: '0' }, onProgress });
    const publish = form({ access_token: p.token, title: text.title, description: text.description, fbuploader_video_file_chunk: json.h });
    if (cover) publish.body.append('thumb', new Blob([fs.readFileSync(cover)], { type: 'image/jpeg' }), 'thumbnail.jpg');
    const video = await api(`https://graph-video.facebook.com/${V}/${p.id}/videos`, publish);
    return { remoteId: video.id, url: `https://www.facebook.com/${p.id}/videos/${video.id}` };
  } catch (e) { throw friendly(e); }
}

/** A Page Reel: start -> rupload -> finish as PUBLISHED -> wait for processing. */
export async function uploadFacebookReel({ file, text, onProgress }) {
  const p = requirePage();
  try {
    const start = await api(`${G}/${p.id}/video_reels`, form({ upload_phase: 'start', access_token: p.token }));
    await sendFile(`https://rupload.facebook.com/video-upload/${V}/${start.video_id}`, file, {
      headers: { Authorization: `OAuth ${p.token}`, offset: '0', file_size: String(fs.statSync(file).size), 'Content-Type': 'application/octet-stream' },
      onProgress });
    await api(`${G}/${p.id}/video_reels`, form({
      access_token: p.token, video_id: start.video_id, upload_phase: 'finish', video_state: 'PUBLISHED',
      title: text.title, description: text.description }));
    const url = `https://www.facebook.com/reel/${start.video_id}`;
    const processing = { remoteId: start.video_id, url, note: 'Uploaded. Facebook is still processing it.' };
    for (let i = 0; i < 60; i++) {
      await sleep(5000);
      // The Reel is already published at this point, so a failed status check must not fail the post.
      const { status } = await api(`${G}/${start.video_id}?fields=status&access_token=${encodeURIComponent(p.token)}`).catch(() => ({}));
      if (!status) return processing;
      if (status?.video_status === 'error' || status?.processing_phase?.status === 'error') {
        throw new Error(`Facebook could not process this Reel: ${status.processing_phase?.error?.message ?? 'unknown error'}`);
      }
      if (status?.publishing_phase?.publish_status === 'published' || status?.video_status === 'ready') return { remoteId: start.video_id, url };
    }
    return processing;
  } catch (e) { throw friendly(e); }
}

/** An Instagram Reel (also shown in the feed): container -> rupload -> wait -> publish. */
export async function uploadInstagram({ file, text, onProgress }) {
  const p = requirePage();
  if (!p.ig) throw new Error(`The Facebook Page "${p.name}" has no Instagram professional account linked to it.`);
  const token = m().userToken;
  try {
    const box = await api(`${G}/${p.ig.id}/media`, form({
      media_type: 'REELS', upload_type: 'resumable', caption: text.caption, share_to_feed: 'true', access_token: token }));
    await sendFile(box.uri ?? `https://rupload.facebook.com/ig-api-upload/${V}/${box.id}`, file, {
      headers: { Authorization: `OAuth ${token}`, offset: '0', file_size: String(fs.statSync(file).size) }, onProgress });
    for (let i = 0; ; i++) {
      const s = await api(`${G}/${box.id}?fields=status_code,status&access_token=${encodeURIComponent(token)}`);
      if (s.status_code === 'FINISHED') break;
      if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram could not process this video: ${s.status ?? s.status_code}`);
      if (i >= 60) throw new Error('Instagram is taking too long to process this video. Retry in a few minutes.');
      await sleep(10_000);
    }
    const media = await api(`${G}/${p.ig.id}/media_publish`, form({ creation_id: box.id, access_token: token }));
    const link = await api(`${G}/${media.id}?fields=permalink&access_token=${encodeURIComponent(token)}`).catch(() => ({}));
    return { remoteId: media.id, url: link.permalink ?? `https://www.instagram.com/${p.ig.username}/` };
  } catch (e) { throw friendly(e); }
}

/** What Meta itself says about a post, as { state: 'live' | 'processing' | 'problem', text }. */
export async function confirm(post) {
  const p = requirePage();
  if (post.target.startsWith('instagram')) {
    // A published Instagram post can be read back by its ID; a failed one cannot.
    await api(`${G}/${post.remoteId}?fields=id,permalink&access_token=${encodeURIComponent(m().userToken)}`);
    return { state: 'live', text: 'Confirmed live on Instagram' };
  }
  const { status } = await api(`${G}/${post.remoteId}?fields=status&access_token=${encodeURIComponent(p.token)}`);
  const state = status?.video_status;
  if (state === 'ready') return { state: 'live', text: 'Confirmed live on Facebook' };
  if (state === 'error' || state === 'upload_failed' || state === 'expired') {
    return { state: 'problem', text: `Facebook could not publish this video (${status.processing_phase?.error?.message ?? state}).` };
  }
  return { state: 'processing', text: 'Uploaded. Facebook is processing it' };
}

export function disconnect() {
  Object.assign(m(), { userToken: '', expiresAt: 0, pages: [], pageId: '' });
  save();
}
