# Sixcut

**Drop a video. Press one button. It is posted to YouTube, Facebook and Instagram, straight from your own computer.**

Sixcut takes a raw recording and turns it into everything you would normally make by hand:

| | Full video | Short clips |
| --- | --- | --- |
| **YouTube** | Video, 16:9 | Shorts, 9:16 |
| **Facebook** | Video, 16:9 | Reels, 9:16 |
| **Instagram** | Video, 4:5 | Reels, 9:16 |

Then it publishes them, now or on a schedule, straight from your computer to your accounts.

- **Nothing is uploaded to us.** There is no "us". Sixcut is a program on your computer. Your
  videos go only to the platforms you connect, and only when you publish.
- **Point it at a folder.** Choose the folder you record into and Sixcut picks up every new
  video by itself: analyses it, cuts the clips, renders every format, and can publish too.
- **Free and open source.** The whole engine is AGPL-3.0. No watermark, no upload limit, no account.

## What it does to a video

1. **Writes down what you said.** Every video is transcribed on your computer. Read it, drag across
   the words you want, and that is a clip. No scrubbing.
2. **Never cuts you off mid-sentence.** Suggested clips start where a sentence starts and end where
   one ends.
3. **Fits every shape.** Landscape, vertical and 4:5, either cropped to fill or with the whole
   picture kept and the edges blurred.
4. **Keeps captions out from under the buttons.** Captions are placed clear of the areas YouTube,
   Instagram and Facebook cover with their own text and buttons, and **See it in the app** shows
   each clip with those areas drawn on, before you post.
5. **Fixes the sound.** Evens out loudness to the level the platforms expect, and can cut dead air.
6. **Posts now or later.** One click sends it everywhere, or press Later to pick a date and time, and
   optionally spread the platforms out (YouTube first, then Facebook an hour later, then Instagram).
   The Schedule screen shows everything coming up on a calendar, where you can move, cancel or post any
   item now. Scheduled posts go out from this computer, so Sixcut must be running at that time.
7. **Posts in one click.** One title, description and tag set, with different wording per platform
   if you want it. Sixcut respects each platform's limits and tells you when a clip is too long for one.
8. **Checks it really went live.** After uploading, Sixcut asks the platform about each post and
   only calls it live when the platform confirms it. If YouTube changed the visibility or rejected
   the video, you are told.

## Install

### Windows: one file

Download **Sixcut-Setup.exe** from the Releases page and double-click it. Everything Sixcut needs
is inside, so there is nothing else to install. It adds Sixcut to the Start menu and the desktop,
installs for your user only (no administrator password), and keeps your library in
`%APPDATA%\Sixcut`. To stop it, use **Quit Sixcut** at the bottom of Settings.

Windows may show a blue "Windows protected your PC" box the first time, because the installer is
not yet signed with a paid certificate. Choose **More info**, then **Run anyway**.

### macOS (Apple silicon)

Download **Sixcut-mac-arm64.zip** from the Releases page, unzip it and move **Sixcut** to your
Applications folder. The first time, macOS will refuse to open it because the app is not yet signed
with an Apple Developer ID: open **System Settings**, **Privacy & Security**, scroll down and press
**Open Anyway**. Your library is kept in `~/Library/Application Support/Sixcut`.

### Linux (64-bit)

Download **Sixcut-linux-x64.tar.gz** from the Releases page, unpack it and run `./sixcut` inside
the `Sixcut` folder. Your library is kept in `~/.local/share/Sixcut`.

Captions and the transcript editor work on both: these downloads carry their own copy of Whisper.
The macOS and Linux downloads are built automatically, and each build transcribes a spoken test
sentence before it is published, but they have not been tried by hand on real machines yet.

### Running from source

You need two things:

- **Node.js 22 or newer**: <https://nodejs.org>
- **FFmpeg 8 or newer** (a "full" build, which includes Whisper for captions)
  - Windows: `winget install Gyan.FFmpeg`
  - macOS: `brew install ffmpeg`
  - Linux: your package manager, or <https://ffmpeg.org/download.html>

Then download this repository (green **Code** button, **Download ZIP**, or `git clone`) and run:

- **Windows:** double-click `start.bat`
- **macOS / Linux:** run `./start.sh`
- **Anywhere:** `node server.mjs`

Sixcut opens in your browser at <http://localhost:4780>.

## First video in two minutes

1. Press **Add video** and pick a file, or drag one into the window. To automate it, press
   **Watch a folder** and choose where your recordings land.
2. Sixcut analyses it and proposes clips. Adjust them if you like.
3. Press **Render files**. Preview every version in the page, or press **Open folder** to grab
   the MP4s and upload them yourself.
4. To let Sixcut publish for you, connect your accounts once in **Settings**:
   - [Connect YouTube](docs/SETUP-YOUTUBE.md) (about 10 minutes, one time)
   - [Connect Facebook and Instagram](docs/SETUP-META.md) (about 15 minutes, one time)
5. Press **Publish now**, or pick a time and press **Schedule**.

### Why do I need my own API keys?

YouTube and Meta only let an *app* upload on your behalf. Hosted tools use their own app and
route your videos through their servers. Sixcut has no servers, so there are two ways to connect:

- **One click.** A build of Sixcut can ship its publisher's Google sign-in. Then you press
  **Connect YouTube**, choose your channel on Google's own page, and you are done. Your password
  is typed at Google, never into Sixcut, and the sign-in is stored only on your computer. If your
  copy shows a single Connect button under Settings, YouTube, it has this.
- **Your own keys.** You create your own small app with Google or Meta, which is free and means
  nobody sits between you and your channel. The setup guides walk through every click.

If you publish your own build of Sixcut, [docs/ONE-CLICK.md](docs/ONE-CLICK.md) (YouTube) and
[docs/RELAY.md](docs/RELAY.md) (YouTube, Facebook and Instagram) explain how to ship one-click
sign-in. Builds that use a relay send the one-time sign-in code, and the token that comes back, through
the publisher's relay once. Videos never go through it.

## Privacy

The **Privacy** screen in the app lists every connection the Sixcut program has made: where, how many
times and how much it sent, so you can check these claims yourself.

Sixcut makes network requests to exactly these places:

| Where | When | What is sent |
| --- | --- | --- |
| Google / YouTube | When you connect or publish to YouTube | Sign-in, your video and its text |
| Meta | When you connect or publish to Facebook or Instagram | Sign-in, your video and its text |
| Hugging Face | Once, the first time captions are made | Nothing about you. It downloads the Whisper speech model (about 150 MB) |
| Anthropic (Claude API) | Only in Sixcut Pro, only when you press **Suggest** | The transcript text of that video, under your own API key |

No analytics, no telemetry, no update checks, no fonts or scripts loaded from the internet. Your
library, rendered files and sign-in tokens live in the `data/` folder next to the program. Delete
that folder and Sixcut forgets everything. Treat `data/db.json` like a password file: it holds
the tokens that let Sixcut post to your accounts.

## Sixcut Pro

Everything above is free and always will be. **Sixcut Pro** adds two things:

- **Proof of posting.** A printable page listing every post from a video with its link, the time
  it went out and the platform's own confirmation that it is live. Send it to a sponsor or client
  instead of a folder of screenshots.
- **Suggestions.** Title, description and tags written from what is actually said in your video,
  for each platform.

Pro needs a licence key (Settings, Sixcut Pro). Suggestions also need your own Anthropic API key.
Licence keys are checked on your computer; there is no licence server.

## Good to know

- **Scheduled posts go out only while Sixcut is running.** Leave it open, or publish now.
- **YouTube may hold uploads from a brand-new API project as private** until Google has reviewed
  the project. If your uploads appear as private, see the note in the YouTube guide.
- **"Instagram video"** is posted as a Reel that also appears in your feed, which is how Instagram
  handles all video. It is rendered at 4:5 so it fills the feed.
- **Limits Sixcut enforces for you:** YouTube Shorts up to 3 minutes, Facebook Reels 3 to 90
  seconds, Instagram up to 15 minutes and 300 MB.
- Your original video files are never changed, moved or deleted.

## For developers

```
node --test        # unit tests for the engine
node server.mjs    # run it
```

The core has no runtime dependencies beyond Node.js and FFmpeg. The only npm package is the
optional Claude SDK used by Sixcut Pro (`npm install` to enable it). Environment variables:
`PORT` (default 4780), `SIXCUT_DATA` (data folder), `SIXCUT_NO_OPEN=1` (do not open the browser),
`FFMPEG_PATH` and `FFPROBE_PATH`.

The macOS and Linux downloads are built by GitHub Actions (`.github/workflows/release.yml`) whenever
a release is published, and attached to it. To build the Windows installer, install Inno Setup 6 (`winget install JRSoftware.InnoSetup`) and run
`node build/win.mjs`. It bundles the Node.js and FFmpeg on your machine into
`dist/Sixcut-Setup-<version>.exe`, and ships `oauth-client.json` if you have one.

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together. Adding a platform
means one entry in `src/targets.mjs` and one upload function in `src/platforms/`.

## Licence

[AGPL-3.0](LICENSE). You can use, change and share Sixcut freely. If you run a changed version as
a service for other people, you must share your changes under the same licence.

Interface design pass uses [unslop](https://x.com/heydamir) by Damir Sokolovsky, CC BY 4.0.
