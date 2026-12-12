# Shipping one-click YouTube sign-in

There are two ways to do this. This page covers the simpler one for YouTube alone: a Google
"Desktop app" client. To cover Facebook and Instagram too, or to use a "Web application" Google
client, set up a relay instead: [RELAY.md](RELAY.md).

This page is for whoever publishes a build of Sixcut. Creators who download it then press
**Connect YouTube**, pick their channel on Google's sign-in page, and are done. They never see a
client ID, a secret or a token.

## How it works

Sixcut signs in with Google's flow for installed apps: it opens Google's sign-in page in the
browser, Google sends the browser back to Sixcut on the creator's own computer, and Sixcut
swaps the code for a token. The token is stored only in that creator's `data/` folder. Nothing
passes through a server of yours, so you still run no servers and see no one's videos or tokens.

The Google OAuth client that makes this possible is yours. You ship it in a file next to the
program.

## What you do

1. In Google Cloud Console, in the project you want Sixcut to use, enable **YouTube Data API v3**.
2. Create an OAuth client of type **Desktop app**. Do not reuse a "Web application" client: it
   only accepts the redirect addresses you list, and its secret must stay private.
3. Copy `oauth-client.example.json` to `oauth-client.json` and paste in the client ID and secret:

   ```json
   { "google": { "clientId": "1234-abc.apps.googleusercontent.com", "clientSecret": "GOCSPX-..." } }
   ```

4. Start Sixcut. Under Settings, YouTube now shows a single **Connect YouTube** button.
5. Include `oauth-client.json` in what you publish.

### Is it safe to publish the client secret?

For a **Desktop app** client, yes. Google's documentation for installed apps says the secret is
embedded in the application and is not treated as a secret. What protects the sign-in is PKCE and
the redirect to the creator's own computer, both of which Sixcut uses. This is how open-source
desktop tools that talk to Google generally work. GitHub may still warn you when you push the
file; that warning is about web clients.

What the client ID does expose is your **quota and your name**: every user of your build signs in
through your Google project. Read the next section before you publish.

## What Google requires before strangers can use it

Until you do these, one-click works for you and your test users only.

| Step | Why it matters | Without it |
| --- | --- | --- |
| Publish the consent screen (set it to **In production**) | Lets anyone sign in | Only test users you list can connect, and they are signed out every 7 days |
| Pass **OAuth verification** for the `youtube.upload` scope | Removes Google's warning screen | Creators see "Google hasn't verified this app" and must click through it, and Google caps the app at 100 users |
| Pass the **YouTube API Services audit** and request more quota | Raises the upload limit | All users of your build share your project's default limit, about 100 uploads a day in total, and Google may hold their uploads as private |

For verification Google asks for a home page, a privacy policy on a domain you own, and a short
video showing the sign-in and what the app does with the access. Plan for it to take weeks, not
days. Start here:

- OAuth verification: in Google Cloud Console, open **Google Auth Platform**, then **Verification Center**.
- YouTube API audit and quota form: <https://support.google.com/youtube/contact/yt_api_form>

Your privacy policy can be short and true: Sixcut runs on the user's computer, stores their
sign-in there, sends their videos only to YouTube, and sends nothing to you.

## What to tell creators

The Settings card already says it, and it is worth repeating wherever you describe the app:

- They sign in on Google's page. Sixcut never sees their password.
- Sixcut can upload videos and read the channel's name. It cannot read Gmail, Drive or anything else.
- The sign-in stays on their computer. They can remove it in Sixcut, or in their Google Account
  under **Third-party apps and services**.

## Facebook and Instagram

Meta has no desktop-client option: exchanging the sign-in code always needs the app secret, which
must not be shipped. One-click for Meta therefore uses a small relay that holds the secret. It is
built and documented in [RELAY.md](RELAY.md), which also covers how to use the same relay for
Google if you would rather not ship a Desktop client.

Meta's App Review and Business Verification still apply before people other than you can sign in.
Until then, creators can connect with their own Meta app ([SETUP-META.md](SETUP-META.md)), which the
Accounts screen walks them through.
