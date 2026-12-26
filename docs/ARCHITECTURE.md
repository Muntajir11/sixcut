# How Sixcut works

Sixcut is one Node.js process that runs on the creator's own computer. It serves a small web app
to the browser on `http://localhost:4780`, drives FFmpeg to cut and render video, and talks
directly to YouTube and Meta to publish. There is no Sixcut server anywhere.

## Goals

- One raw video in, up to six posts out: YouTube video, YouTube Short, Facebook video,
  Facebook Reel, Instagram video, Instagram Reel.
- The video never leaves the computer except to the platforms the creator publishes to.
- Point it at a folder and it handles new videos by itself.
- The whole cutting, rendering and publishing engine is free. Paid features sit on top.

## Non-goals

- A timeline editor. Sixcut cuts, reframes, captions and publishes; it does not replace an editor.
- A hosted service, accounts, analytics or telemetry.
- TikTok, X, LinkedIn and others. The uploader interface is small on purpose so they can be added.

## The pieces

| File | Job |
| --- | --- |
| `server.mjs` | HTTP server bound to 127.0.0.1, JSON API, static files, OAuth callbacks |
| `src/store.mjs` | The database: one JSON file in `data/`, written atomically |
| `src/ffmpeg.mjs` | Runs `ffmpeg` and `ffprobe`, reports progress |
| `src/analyze.mjs` | Loudness curve, silence detection, clip picking (pure functions) |
| `src/render.mjs` | Builds the FFmpeg command for one output file (pure function) |
| `src/captions.mjs` | Speech to subtitles with FFmpeg's built-in Whisper filter |
| `src/targets.mjs` | The six targets, their limits, and how text is shaped per platform |
| `src/pipeline.mjs` | The job loop: analyse, render, upload |
| `src/watch.mjs` | Watched folders and the server-side file browser |
| `src/pick.mjs` | The operating system's own file and folder dialogs |
| `src/privacy.mjs` | The log of every connection the program makes, shown on the Privacy screen |
| `src/platforms/` | YouTube and Meta uploaders, and `shipped.mjs` for a build's own sign-in settings |
| `relay/` | Optional sign-in relay a publisher can host (see RELAY.md) |
| `src/premium/` | Licence check and AI suggestions (Sixcut Pro) |
| `public/` | The browser app: plain HTML, CSS and JS modules, no build step |

## Data flow

1. **Import.** A video enters as a path. Files in a watched folder or picked from disk are used
   where they are; nothing is copied. Files dragged into the browser are streamed into
   `data/uploads/`, because a browser cannot reveal a file's real path.
2. **Analyse.** `ffprobe` reads the format. FFmpeg measures loudness ten times a second.
   Silences are runs quieter than 30 dB below the loud parts of that recording. Clip candidates
   start where speech starts and end at a pause; the ones with the most sound in them win.
3. **Render.** Each enabled target needs a file in one of three shapes: 16:9 (1920x1080),
   9:16 (1080x1920) or 4:5 (1080x1350). Targets that share a shape share a file, so six targets
   and three clips make five files, not twelve. Each file is H.264 + AAC, loudness-normalised to
   -14 LUFS, with a bitrate cap that keeps it under the strictest size limit for its shape.
4. **Publish.** A post is one file going to one target. Posts are uploaded straight from disk to
   the platform. A scheduled post waits until its time.

## Signing in

Sign-in happens in the person's own default browser, not inside the app window, so they can see
the real address and use their own password manager. The app asks the engine to start
(`POST /api/connect/:platform`), the engine opens the browser at Google or Facebook, and the
platform sends the browser back to `http://localhost:4780/oauth/.../callback`. The engine swaps
the code for a token (with PKCE for Google), stores it in `data/db.json`, and shows a small
"connected, you can close this tab" page. Meanwhile the app window waits and updates by itself.

## Scheduling

A post is "queued" with an optional time. `staggerTimes` in `src/targets.mjs` spreads platforms
out in a fixed order (YouTube, Facebook, Instagram) when asked. The upload worker looks every few
seconds for queued posts whose time has come. Nothing else holds the schedule, so it runs only
while Sixcut is running.

## The job loop

Two workers, each running one job at a time: one for CPU work (analyse, render) and one for
uploads, so a long render never delays a scheduled post. A job is found by scanning the database
for the next thing in a "to do" state, so the loop has no queue of its own to lose. On start-up,
interrupted renders are queued again. An interrupted upload is marked failed instead of retried,
because the platform may have received it and a blind retry could post twice. For the same
reason, an error that arrives after the whole file was sent tells the creator to check the
platform before retrying, and a scheduled post found more than six hours overdue is held for
the creator instead of being published at a time they did not choose.

## Trust boundaries

- The server listens on 127.0.0.1 only and rejects any request whose `Host` is not
  `localhost:<port>` or `127.0.0.1:<port>`, and any write whose `Origin` is another site. This
  stops other websites, and DNS rebinding, from driving Sixcut through the browser.
- Sixcut assumes one person uses the computer. Any program or other user account on the same
  machine that can reach the port can use the app, as with any local tool.
- OAuth client secrets and tokens are stored in `data/db.json` on the creator's disk and are
  never sent to the browser. The API reports only whether each secret is set.
- Sixcut makes outbound requests to: Google and Meta (sign-in and uploads), Hugging Face (one
  download of the Whisper model, the first time captions are made), and, only when the creator
  presses Suggest in Sixcut Pro, the Claude API with the transcript text.

## Open core

The Pro feature (`src/premium/`) is gated by a licence key: an Ed25519-signed token checked
offline against a public key in the source. The private key and the key-minting script are kept
out of the repository. Because the code is AGPL, anyone can read the check; the licence is a
fair-play gate for people who want to support the project, not copy protection.

## Known limits

- Uploads are sent in one request. A dropped connection means starting that upload again.
- Scheduling runs only while Sixcut is running.
- Watched folders are scanned at the top level only.
- "Instagram video" is published as a Reel that also appears in the feed, which is how
  Instagram has treated all video since 2022.

## Who may talk to the server

The server listens on 127.0.0.1 only and checks the Host and Origin of every request. On top of that,
`server.mjs` makes a random key at every start and writes it to `session` in the data folder. The
launcher opens the window at `/?k=<key>`; the server answers with a cookie and a redirect, so the key
leaves the address bar. Every other request needs the cookie or an `X-Sixcut-Key` header. Open
without it: `/api/ping` (lets the launcher tell Sixcut from another program on the port) and the two
OAuth callbacks, which arrive from the default browser and are protected by their `state` value. A
page of Sixcut's own that opens in the default browser (the proof-of-posting report) gets a one-use
ticket in its address. Responses carry `X-Frame-Options: DENY`, so no web page can frame the app.

## Staying running

`build/launcher.cs` (Windows) starts the engine, opens the window, and stays in the notification
area. It asks `/api/notices` every few seconds and shows what `src/notices.mjs` has collected: a post
confirmed live, a post that did not go out, a Facebook sign-in about to end. Its menu can open the
window, switch "Start with Windows" on (a value under the user's Run key) and quit. It leaves when the
engine has gone. macOS and Linux have no such icon yet; the engine runs until Quit is chosen in Settings.

## What the queue refuses to do

All in `src/pipeline.mjs`:

- `createPosts` never makes a second post for the same video, place and clip, and only revives a
  cancelled or failed one when it is asked for by name.
- `nextUpload` holds a post that is more than six hours past the time it was asked for, whether that
  time was "now" or a date.
- A post that could not reach the platform at all (`isOffline` in `src/platforms/net.mjs`) and had
  sent nothing goes back in the queue with a growing wait, five times, before it is marked failed.
- Each post records the channel, Page or Instagram account it was queued for; `publish` refuses if
  the connected account is a different one.
- A render that a waiting post needs is done before any other reading or rendering.

## The library file

`src/store.mjs` writes `db.json` by writing a temporary file and renaming it, keeping the previous
save as `db.json.bak`, and copies the file to `backups/db-YYYY-MM-DD.json` once a day (seven kept).
If `db.json` exists but cannot be read and the `.bak` cannot either, the app logs why and exits
without saving anything. `src/storage.mjs` reports disk use, removes rendered files no waiting post
needs, and sweeps leftovers at start.
