<p align="center">
  <img src="brand/sixcut-mark.svg" width="72" alt="Sixcut">
</p>

<h1 align="center">Sixcut</h1>

<p align="center">
  <b>Privacy-first posting: one video to YouTube, Facebook and Instagram, from your own computer.</b><br>
  Free and open source. No account, no upload to anyone's server, no tracking, no watermark.
</p>

<p align="center">
  <a href="https://github.com/Muntajir11/sixcut/releases/latest"><b>Download for Windows, macOS or Linux</b></a>
</p>

![Sixcut: the video on the left, where it goes on the right, and one band that posts](docs/img/post.png)

## What it does

You give it one video. It makes the six posts you would otherwise make by hand, and publishes them.

| | Full video | Short clips |
| --- | --- | --- |
| **YouTube** | Video, 16:9 | Shorts, 9:16 |
| **Facebook** | Video, 16:9 | Reels, 9:16 |
| **Instagram** | Video, 4:5 | Reels, 9:16 |

- **Cuts the short clips for you**, and never mid-sentence. Or read the transcript and drag across the
  words you want.
- **Writes the captions** on your computer and keeps them clear of each app's buttons.
- **Fits every shape**, evens out the sound, and checks each platform's length and size limits.
- **Lets you edit everything first**: title, description, tags and thumbnail (a moment from the video or
  your own picture), plus different text per platform if you want it.
- **Posts now or on a schedule**, all at once or one platform after another.
- **Tells you when each post is really live**, by asking the platform, and shows you the link.
- **Keeps going when the window is closed.** On Windows it sits near the clock, tells you when a post
  goes live or fails, and can start with Windows.

## Is it safe to connect my accounts?

A fair question for any app you have not heard of. Here is exactly what happens, and how to check
it yourself.

```mermaid
flowchart LR
    You["Your computer<br/>Sixcut runs here"] -- your video --> YT["YouTube"]
    You -- your video --> FB["Facebook"]
    You -- your video --> IG["Instagram"]
```

There is no fourth box. Sixcut is a program on your computer, not a website. It has no servers,
so there is nowhere else for your videos or sign-ins to go.

**Signing in**

- You sign in on **google.com** or **facebook.com**, in your own browser, where you can see the
  address bar. Sixcut never sees your password.
- Before you connect, the app shows what it is about to ask for:

  | | Sixcut asks to | It never |
  | --- | --- | --- |
  | **YouTube** | Upload videos to your channel. See your channel's name. | Deletes or changes videos you already have. Reads Gmail, Drive or anything else. |
  | **Facebook and Instagram** | See which Pages you manage. Publish videos and Reels to the Page you pick, and to the Instagram account linked to it. | Reads your messages or friends list. Posts anything you did not ask it to. |

- The sign-in is kept in a folder on your computer, and the app shows you where.
- You can disconnect in the app, or remove Sixcut's access at
  [Google](https://myaccount.google.com/connections) or
  [Facebook](https://www.facebook.com/settings/?tab=business_tools), at any time.

**Check it yourself**

![The Privacy screen lists every connection the program makes](docs/img/privacy.png)

- **The Privacy screen** in the app lists every connection the program has made: where to, how
  many times, and how much it sent.
- **The code is all here.** Every network request the program makes is in five short files:
  [`net.mjs`](src/platforms/net.mjs), [`youtube.mjs`](src/platforms/youtube.mjs) and
  [`meta.mjs`](src/platforms/meta.mjs) (the platforms), [`captions.mjs`](src/captions.mjs) (the
  one-time model download) and [`suggest.mjs`](src/premium/suggest.mjs) (Sixcut Pro suggestions).
- **No analytics, no telemetry, no update checks,** and no fonts or scripts loaded from the internet.
- **Only you can use your copy.** The app's window holds a key that is made fresh at every start and
  kept in your own user folder. Another person signed in to the same computer, or a web page you
  visit, cannot reach it.

The complete list of places Sixcut connects to:

| Where | When | What is sent |
| --- | --- | --- |
| Google / YouTube | When you connect or post to YouTube | Your sign-in, your video and its text |
| Meta | When you connect or post to Facebook or Instagram | Your sign-in, your video and its text |
| Hugging Face | Once, the first time captions are made | Nothing about you. It downloads the speech model (about 150 MB) |
| Anthropic | Only in Sixcut Pro, only when you press Suggest | The transcript text of that video, under your own key |

One exception to know about: someone who publishes their own build of Sixcut can add a small
sign-in relay so their users connect with one click ([docs/RELAY.md](docs/RELAY.md)). In such a
build, the sign-in code passes through that publisher's relay once. Videos never do. The Privacy
screen names the relay when a build uses one, and the builds on this page do not.

## Download

Get the latest version from the [Releases page](https://github.com/Muntajir11/sixcut/releases/latest).

| System | File | First run |
| --- | --- | --- |
| **Windows** | `Sixcut-Setup-x.y.z.exe` | Windows may say "Windows protected your PC", because the installer is not yet signed with a paid certificate. Choose **More info**, then **Run anyway**. |
| **macOS** (Apple silicon) | `Sixcut-x.y.z-mac-arm64.zip` | Unzip and move Sixcut to Applications. macOS blocks it the first time because it is not yet signed with an Apple Developer ID: open **System Settings**, **Privacy & Security**, and press **Open Anyway**. |
| **Linux** (64-bit) | `Sixcut-x.y.z-linux-x64.tar.gz` | Unpack it and run `./sixcut`. |

Everything Sixcut needs is inside the download. It installs for your user only and needs no
administrator password. Those first-run warnings appear because signing certificates cost money
this project has not spent yet, not because of anything the app does.

## Your first post

![The welcome screen](docs/img/welcome.png)

1. **Connect an account** under Accounts. The app walks you through it.
2. **Add a video**: drag it into the window or press Add video.
3. **Press Post.** Each place shows its progress and turns green when the platform confirms the
   post is live.

To hand off the routine, press **Watch a folder** and choose the folder you record into. Sixcut
picks up every new video by itself. Your original files are never changed, moved or deleted.

![The Schedule screen](docs/img/schedule.png)

### About connecting accounts

YouTube and Meta only let an *app* post on your behalf, and they give each app a key. Hosted tools
keep that key on their servers and route your videos through them. Sixcut has no servers, so:

- **For now, you create your own free key** with Google or Meta, once. It takes 10 to 15 minutes
  and the Accounts screen opens the right page for each step. Guides:
  [YouTube](docs/SETUP-YOUTUBE.md), [Facebook and Instagram](docs/SETUP-META.md).
- **One-click connect** is built, and becomes available once the project's own apps have passed
  Google's and Meta's reviews. See [docs/ONE-CLICK.md](docs/ONE-CLICK.md).

## Built to be left running

Posting for you is only useful if it never does the wrong thing while you are not looking.

![After posting: each place shows when its platform has confirmed the post, and what needs you comes first](docs/img/track.png)

- **It never posts twice.** Asking again skips what is already queued, uploading or live. A post you
  cancelled stays cancelled.
- **It never posts late by surprise.** If the computer was off or asleep at the time, the post is held
  and you are asked, instead of going out hours later.
- **No internet for a moment is not a failure.** A post that could not reach the platform waits and
  tries again a few times before it asks for you.
- **A post goes to the account it was queued for.** If you reconnect as a different channel or Page,
  what was already waiting is held rather than sent to the new one.
- **Your library is backed up.** Every save keeps the one before it, and one copy a day is kept for
  a week. A library file that cannot be read stops the app instead of being replaced by an empty one.
- **It tidies up.** Settings shows how much disk Sixcut is using and can remove rendered files that
  are already posted. Your original videos are never changed, moved or deleted.

## What Sixcut does not do

- **Scheduled posts go out only while Sixcut is running** and the computer is awake. There is no
  server to send them for you. That is the trade for keeping everything on your machine. Closing the
  window does not stop it on Windows; on macOS and Linux it runs until you choose Quit in Settings.
- **It does not pick "viral moments".** It finds where you start and stop talking and proposes
  clips; you decide.
- **It is new.** YouTube posting has been tested on a real channel. Facebook and Instagram posting
  follow Meta's documented steps but have had little real-world use yet, and the macOS and Linux
  downloads are built and start-tested automatically but not yet widely tried. Please
  [report what you find](https://github.com/Muntajir11/sixcut/issues).
- **No TikTok, X or LinkedIn yet.**

## Sixcut Pro

Everything above is free and stays free. **Sixcut Pro** adds two things for people who do this for
a living:

- **Proof of posting.** A printable page listing every post from a video with its link, when it
  went out, and the platform's own confirmation that it is live. Send it to a sponsor instead of a
  folder of screenshots.
- **Suggestions.** Title, description and tags written from what is actually said in your video.

Pro needs a licence key (Settings, Sixcut Pro). Suggestions also need your own Anthropic API key.
Licence keys are checked on your computer; there is no licence server.

## For developers

```
node server.mjs    # run it: opens the app in your browser
node --test        # the tests
```

To run from source you need Node.js 22 or newer and FFmpeg 8 or newer (a "full" build, which
includes Whisper for captions: `winget install Gyan.FFmpeg`, or `brew install ffmpeg`). The core
has no npm dependencies; `npm install` only adds the optional Claude SDK that Sixcut Pro uses.

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how it fits together.
- Adding a platform means one entry in `src/targets.mjs` and one upload function in `src/platforms/`.
- `node build/win.mjs` builds the Windows installer (needs Inno Setup 6). The macOS and Linux
  downloads are built by GitHub Actions when a release is published.
- Environment variables: `PORT` (default 4780), `SIXCUT_DATA` (data folder), `SIXCUT_NO_OPEN=1`,
  `FFMPEG_PATH`, `FFPROBE_PATH`, `WHISPER_CLI`.
- The local server only answers its own window. To call it from a script, send the key from the
  `session` file in the data folder as an `X-Sixcut-Key` header.
- [brand/](brand/): the mark, colours and type.

## Licence

[AGPL-3.0](LICENSE). Use it, change it and share it freely. If you run a changed version as a
service for other people, share your changes under the same licence.

Bundled font: Source Sans 3, under the SIL Open Font License.
Interface design informed by [unslop](https://x.com/heydamir) by Damir Sokolovsky, CC BY 4.0.
