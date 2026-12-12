import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../relay/worker.mjs';

const env = { GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret', META_APP_ID: 'm-id', META_APP_SECRET: 'm-secret' };
const post = (path, body) => new Request(`https://relay.test${path}`, { method: 'POST', body: JSON.stringify(body) });
const REDIRECT = 'http://localhost:4780/oauth/google/callback';

/** A stand-in for Google and Meta that records what the relay sent and answers from a script. */
function upstream(answers) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url: String(url), body: init?.body ? Object.fromEntries(init.body) : null });
    const [status, data] = answers.shift();
    return new Response(JSON.stringify(data), { status });
  };
  return { calls, fetchFn };
}

test('the relay adds the Google secret to a sign-in code exchange', async () => {
  const up = upstream([[200, { access_token: 'a', refresh_token: 'r', expires_in: 3600 }]]);
  const res = await handle(post('/google/token', { grant_type: 'authorization_code', code: 'c', code_verifier: 'v', redirect_uri: REDIRECT }), env, up.fetchFn);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).refresh_token, 'r');
  assert.equal(up.calls[0].url, 'https://oauth2.googleapis.com/token');
  assert.deepEqual(up.calls[0].body, { client_id: 'g-id', client_secret: 'g-secret', grant_type: 'authorization_code', code: 'c', code_verifier: 'v', redirect_uri: REDIRECT });
});

test('the relay refreshes a Google token without needing a redirect', async () => {
  const up = upstream([[200, { access_token: 'new', expires_in: 3600 }]]);
  const res = await handle(post('/google/token', { grant_type: 'refresh_token', refresh_token: 'r' }), env, up.fetchFn);
  assert.equal((await res.json()).access_token, 'new');
  assert.equal(up.calls[0].body.client_secret, 'g-secret');
});

test('the relay refuses anything that is not a Sixcut sign-in', async () => {
  const up = upstream([]);
  const bad = [
    ['/google/token', { grant_type: 'authorization_code', code: 'c', code_verifier: 'v', redirect_uri: 'https://evil.example/oauth/google/callback' }],
    ['/google/token', { grant_type: 'authorization_code', code: 'c', redirect_uri: REDIRECT }], // no PKCE verifier
    ['/google/token', { grant_type: 'client_credentials' }],
    ['/meta/token', { code: 'c', redirect_uri: 'http://localhost:4780/anything' }],
  ];
  for (const [path, body] of bad) assert.equal((await handle(post(path, body), env, up.fetchFn)).status, 400, JSON.stringify(body));
  assert.equal(up.calls.length, 0, 'nothing was sent upstream');
  assert.equal((await handle(new Request('https://relay.test/google/token'), env, up.fetchFn)).status, 405);
  assert.equal((await handle(post('/nope', {}), env, up.fetchFn)).status, 404);
});

test('the relay trades a Meta code for the sixty-day token in two steps', async () => {
  const up = upstream([[200, { access_token: 'short' }], [200, { access_token: 'long', expires_in: 5183944 }]]);
  const res = await handle(post('/meta/token', { code: 'c', redirect_uri: 'http://localhost:4780/oauth/meta/callback' }), env, up.fetchFn);
  assert.deepEqual(await res.json(), { access_token: 'long', expires_in: 5183944 });
  assert.match(up.calls[0].url, /oauth\/access_token\?.*client_secret=m-secret.*code=c/);
  assert.match(up.calls[1].url, /grant_type=fb_exchange_token&fb_exchange_token=short|fb_exchange_token=short.*grant_type=fb_exchange_token/);
});

test('the relay passes platform errors through and says when it is not set up', async () => {
  const up = upstream([[400, { error: { message: 'This authorization code has been used.' } }]]);
  const res = await handle(post('/meta/token', { code: 'c', redirect_uri: 'http://localhost:4780/oauth/meta/callback' }), env, up.fetchFn);
  assert.equal(res.status, 400);
  assert.match((await res.json()).error.message, /already|used/);
  assert.equal(up.calls.length, 1, 'stops after the first failure');
  assert.equal((await handle(post('/meta/token', { code: 'c', redirect_uri: 'http://localhost:4780/oauth/meta/callback' }), {}, up.fetchFn)).status, 501);
});
