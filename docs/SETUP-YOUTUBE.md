# Connect YouTube

You do this once. It takes about ten minutes and costs nothing. At the end, Sixcut can upload to
your channel directly from your computer.

## 1. Create a Google Cloud project

1. Open <https://console.cloud.google.com> and sign in with the Google account that owns your channel.
2. At the top, open the project menu and choose **New project**. Name it anything, for example
   `Sixcut`, and press **Create**.

## 2. Turn on the YouTube API

1. With the new project selected, go to **APIs & Services**, then **Library**.
2. Search for **YouTube Data API v3**, open it and press **Enable**.

## 3. Set up the consent screen

1. Go to **APIs & Services**, then **OAuth consent screen** (Google may call it **Google Auth Platform**).
2. Choose **External** and fill in the app name (`Sixcut`) and your email where asked.
3. Under **Audience** or **Test users**, add your own Google account as a test user.

## 4. Create the credentials

1. Go to **APIs & Services**, then **Credentials**.
2. Press **Create credentials**, then **OAuth client ID**.
3. Application type: **Desktop app**. Name it anything. Press **Create**.
4. Copy the **Client ID** and **Client secret**.

## 5. Connect in Sixcut

1. In Sixcut, open **Settings**.
2. Paste the client ID and client secret under **YouTube** and press **Save**.
3. Press **Connect YouTube**. Google shows a warning that the app is not verified, because it is
   your own private app: press **Advanced**, then **Go to Sixcut**, and allow access.
4. You land back in Sixcut and the card shows **Connected as** your channel name.

## Already have a refresh token?

If you already run a YouTube upload script, you can reuse its credentials and skip the steps
above. Copy `.env.example` to `.env` in the Sixcut folder, fill in the three values, and start
Sixcut. It checks them at start-up and says in its window whether YouTube accepted them.

The refresh token only works together with the client ID and secret that created it, and it must
have been granted the `youtube.upload` permission. The `.env` file is ignored by git.

## Things to know

- **Signed out after 7 days?** While your Google project is in "Testing", Google expires the
  sign-in weekly. To stop this, open the consent screen page and press **Publish app**. For an
  app only you use, you do not need to complete Google's verification.
- **Uploads show up as private?** Google can lock videos uploaded by API projects it has not
  audited to private. You can make each one public by hand in YouTube Studio, or request an audit
  for your project here: <https://support.google.com/youtube/contact/yt_api_form>.
- **Daily limit.** A new project can upload about 100 videos a day, which is far more than a
  creator needs.
- **Videos longer than 15 minutes** need a verified YouTube account: <https://www.youtube.com/verify>.
- **Shorts.** Any vertical or square video of three minutes or less is treated as a Short by
  YouTube automatically. Sixcut uploads each clip as its own Short.
