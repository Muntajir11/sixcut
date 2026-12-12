# Connect Facebook and Instagram

You do this once. It takes about fifteen minutes and costs nothing. One Meta app covers both
Facebook and Instagram.

## Before you start

- You need a **Facebook Page** (not a personal profile). Meta only lets apps publish to Pages.
- For Instagram, you need an **Instagram professional account** (Business or Creator) that is
  **linked to that Facebook Page**. Link it in the Instagram app: Settings, Account Centre or
  Business tools, then connect a Facebook Page.

## 1. Create a Meta app

1. Open <https://developers.facebook.com/apps> and sign in with the Facebook account that
   manages your Page. Register as a developer if asked.
2. Press **Create app**. Give it a name, for example `Sixcut`.
3. When asked what the app does, pick the use cases for managing a **Page** and for managing
   **Instagram** content (the wording changes; choose the options that mention publishing to
   Pages and Instagram). If asked for an app type, choose **Business**.

## 2. Add the redirect address

1. In the app dashboard, open **Facebook Login for Business** (or **Facebook Login**), then **Settings**.
2. Under **Valid OAuth Redirect URIs**, add exactly:

   ```
   http://localhost:4780/oauth/meta/callback
   ```

3. Save.

## 3. Copy the app ID and secret

1. Open **App settings**, then **Basic**.
2. Copy the **App ID**. Press **Show** next to **App secret** and copy that too.

## 4. Connect in Sixcut

1. Open Sixcut at <http://localhost:4780> (use `localhost`, not `127.0.0.1`, so the address
   matches the one you gave Meta).
2. In **Settings**, paste the app ID and app secret under **Facebook and Instagram** and press **Save**.
3. Press **Connect Facebook**. Choose the Page, and the Instagram account linked to it, and allow
   every permission Sixcut asks for.
4. Back in Sixcut, choose which Page to publish to. The list shows the Instagram account linked
   to each Page.

## Permissions Sixcut asks for

| Permission | Why |
| --- | --- |
| `pages_show_list` | To list your Pages so you can pick one |
| `pages_read_engagement` | Required by Meta for publishing to a Page |
| `pages_manage_posts` | To publish videos and Reels to the Page |
| `instagram_basic` | To find the Instagram account linked to the Page |
| `instagram_content_publish` | To publish Reels to Instagram |

Because you are the admin of your own app, these work for your own Pages straight away. Meta's
app review is only needed if you wanted other people to sign in to your app.

## Things to know

- **You sign in again every 60 days.** Meta's sign-in for this kind of app lasts about two
  months. Settings shows the date. When it runs out, press **Connect Facebook** again.
- **The app can stay in Development mode.** That is enough to publish to your own Pages.
- **Reels:** 3 to 90 seconds on Facebook, up to 15 minutes on Instagram, 9:16.
- **Instagram limits:** 100 posts a day through the API, 300 MB per video.
- **No Instagram in the list?** The Instagram account is not a professional account, or it is
  not linked to that Facebook Page. Fix that in the Instagram app, then press **Disconnect** and
  **Connect Facebook** again.
