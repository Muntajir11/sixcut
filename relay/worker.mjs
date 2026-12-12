// Sixcut sign-in relay. A publisher of Sixcut runs this once so creators can connect YouTube,
// Facebook and Instagram with one click.
//
// Why it exists: Meta (and a Web-type Google client) will only swap a sign-in code for a token
// when the request carries the app secret, and a secret cannot be shipped inside a download.
// This holds the secrets and does only that swap. It never sees a video, stores nothing, and
// logs nothing. It runs unchanged on Cloudflare Workers; see docs/RELAY.md.
const REDIRECT = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}\/oauth\/(google|meta)\/callback$/;
const GRAPH = 'https://graph.facebook.com/v27.0';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function handle(request, env, fetchFn = fetch) {
  const { pathname } = new URL(request.url);
  if (pathname === '/') return json(200, { name: 'sixcut-relay', ok: true });
  if (request.method !== 'POST') return json(405, { error: 'Use POST.' });
  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'Send JSON.' }); }

  if (pathname === '/google/token') {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return json(501, { error: 'Google is not set up on this relay.' });
    const params = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, grant_type: String(body.grant_type) });
    if (body.grant_type === 'authorization_code') {
      // Only the sign-in flow Sixcut runs on the user's own computer is served.
      if (!REDIRECT.test(body.redirect_uri ?? '') || !body.code || !body.code_verifier) return json(400, { error: 'Not a Sixcut sign-in.' });
      for (const k of ['code', 'code_verifier', 'redirect_uri']) params.set(k, body[k]);
    } else if (body.grant_type === 'refresh_token' && body.refresh_token) {
      params.set('refresh_token', body.refresh_token);
    } else return json(400, { error: 'Unsupported request.' });
    const res = await fetchFn('https://oauth2.googleapis.com/token', { method: 'POST', body: params });
    return json(res.status, await res.json().catch(() => ({ error: 'Google sent an unreadable answer.' })));
  }

  if (pathname === '/meta/token') {
    if (!env.META_APP_ID || !env.META_APP_SECRET) return json(501, { error: 'Meta is not set up on this relay.' });
    if (!REDIRECT.test(body.redirect_uri ?? '') || !body.code) return json(400, { error: 'Not a Sixcut sign-in.' });
    const app = { client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET };
    const ask = async (extra) => {
      const res = await fetchFn(`${GRAPH}/oauth/access_token?${new URLSearchParams({ ...app, ...extra })}`);
      return { res, data: await res.json().catch(() => ({})) };
    };
    const short = await ask({ redirect_uri: body.redirect_uri, code: body.code });
    if (!short.res.ok) return json(short.res.status, short.data);
    // Trade the one-hour token for the sixty-day one, so the creator signs in about every two months.
    const long = await ask({ grant_type: 'fb_exchange_token', fb_exchange_token: short.data.access_token });
    return json(long.res.status, long.data);
  }
  return json(404, { error: 'Not found.' });
}

export default { fetch: (request, env) => handle(request, env) };
