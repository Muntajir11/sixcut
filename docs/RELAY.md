# The sign-in relay: one-click Facebook, Instagram and YouTube

This page is for whoever publishes a build of Sixcut. With a relay, creators press **Connect**,
sign in on Google's or Facebook's own page, and are done. They never see a key.

## Why a relay

When someone signs in, the platform sends Sixcut a one-time code. Swapping that code for a token
needs the app's **secret**. A secret cannot be shipped inside a download, because anyone could
read it out and pretend to be your app. Meta always requires it, and so does a Google client of
the "Web application" type.

The relay is a tiny program ([relay/worker.mjs](../relay/worker.mjs), about 60 lines) that holds
the secrets and does only that swap. It never sees a video, stores nothing and logs nothing. The
videos still go straight from the creator's computer to the platform.

**What the relay does see:** the one-time code, and the token the platform gives back, once, in
passing. For Google it also sees the refresh token each time Sixcut renews its hour-long access
(about once an hour while posting). If you want Google to skip the relay entirely, use a
"Desktop app" client instead (see [ONE-CLICK.md](ONE-CLICK.md)); Meta cannot skip it.

Say this plainly in your own privacy policy. Sixcut's own README says nothing leaves the computer
except to the platforms; builds that use a relay add this one exception.

## Set it up (about 15 minutes, free)

You need a free Cloudflare account. Workers' free plan allows 100,000 requests a day.

1. Install the tool and sign in:

   ```
   npm install -g wrangler
   wrangler login
   ```

2. From the Sixcut folder, put the secrets on the relay. Each command asks you to paste the value:

   ```
   cd relay
   wrangler secret put GOOGLE_CLIENT_ID
   wrangler secret put GOOGLE_CLIENT_SECRET
   wrangler secret put META_APP_ID
   wrangler secret put META_APP_SECRET
   ```

   Set only the platforms you want. An unset platform answers "not set up".

3. Publish it:

   ```
   wrangler deploy
   ```

   It prints an address such as `https://sixcut-relay.your-name.workers.dev`.

4. In the Sixcut folder, copy `oauth-client.example.json` to `oauth-client.json` and fill in the
   address and the **public** IDs (never the secrets):

   ```json
   {
     "relay": "https://sixcut-relay.your-name.workers.dev",
     "google": { "clientId": "1234-abc.apps.googleusercontent.com" },
     "meta": { "appId": "1234567890" }
   }
   ```

5. Add the sign-in addresses to your apps:
   - Google (Web application client): `http://localhost:4780/oauth/google/callback`
   - Meta (Facebook Login settings, Valid OAuth Redirect URIs): `http://localhost:4780/oauth/meta/callback`

6. Build the installer (`node build/win.mjs`). `oauth-client.json` is included automatically, and
   the Accounts screen then shows one **Connect** button per platform. The automatic Mac and Linux
   builds on GitHub do not include it, because the file is not in the repository; add it to those
   builds through a repository secret if you want one-click there too.

## What the relay refuses

It only serves Sixcut's own sign-in: the redirect address must be `localhost` or `127.0.0.1` on a
Sixcut callback path, and Google code exchanges must carry a PKCE verifier. Other requests get an
error before anything is sent to Google or Meta. The tests are in `test/relay.test.mjs`.

## What the platforms still require before the public can use it

A relay removes the keys from the creator's side. It does not remove the platforms' own approval:

| Platform | Needed before strangers can connect | Typical wait |
| --- | --- | --- |
| Google | Consent screen published, OAuth verification, YouTube API audit | weeks |
| Meta | App Review for `pages_manage_posts` and `instagram_content_publish`, plus Business Verification | weeks |

Until then the app works for you and for people you add as testers (Google "test users", Meta app
"roles"). Dates and screens change often, so follow each platform's own current instructions.
