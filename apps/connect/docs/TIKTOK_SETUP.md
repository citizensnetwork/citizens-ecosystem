# Setting up "Connect with TikTok" (Connected accounts, Phase 3)

Until these steps are done, TikTok stays **"Coming soon"** on every listing's Connected accounts card. Nothing breaks while it waits.

What it does once it is on: a listing's **owner** presses **Connect with TikTok**, logs in at TikTok (never on our pages) and allows Citizens to read their profile and public videos. The account is marked **Verified**, and its latest public videos appear on the listing (the **Socials** tab), refreshed once a day. Citizens only **reads**. It never posts, and it never reads messages or private videos.

There is **no database step** for TikTok: the tables from migrations 209 and 210 already hold it.

TikTok's developer screens change often. If a button has a slightly different name, look for the nearest match. The things that must be **exact** are the addresses in step 3.

Production address used below: `https://219.co.za/citizens/connect`. Every address is that, plus a path.

> **Check first in the sandbox (step 6).** The developer documentation at developers.tiktok.com could not be opened from the session that built this. The code follows TikTok's published v2 API (login, tokens, user info, video list, webhooks) as quoted in search results. One test in the sandbox confirms it before you submit the app for review. If anything in step 6 fails, tell a Claude session what you saw.

---

## 0. Before you start (once)

1. **The legal pages are the same as for Facebook**, and TikTok's review reads them too:
   - `https://219.co.za/citizens/connect/privacy`
   - `https://219.co.za/citizens/connect/terms`

   They must be final (contact address added, the DRAFT line and the `noindex` line removed). A Claude session can do this for you: tell it the contact address in chat.
2. `SOCIAL_TOKEN_KEY` must already be set in Vercel. It is the same key Facebook uses (see `META_SETUP.md`, step 5). If Facebook is not set up yet, make it now with `openssl rand -base64 32`.

## 1. Create the TikTok app

1. Go to **developers.tiktok.com**, log in, and register as a developer if asked. Use the Citizens organisation, not a personal account.
2. **Manage apps → Connect an app** (or **Create app**).
3. App name: `Citizens Connect`. Category: the nearest to "Lifestyle" or "Social networking". Description: "A directory of churches and ministries. A listing's owner connects their TikTok so their latest public videos show on their listing."
4. Icon: the Citizens crown (`apps/connect/public/icons/icon-192.png` at 1024 × 1024 if it asks for a larger one).
5. **Terms of Service URL** and **Privacy Policy URL**: the two addresses in step 0.
6. **Platforms**: tick **Web** only. Website URL: `https://219.co.za/citizens/connect`.

   TikTok's review guidelines say the website URL "cannot be a landing page or login page", and that the Privacy Policy and Terms links must be visible on it "without having to open a menu". Connect's front door is its sign-in screen, which now shows **Privacy · Terms** under "Browse as Guest". If the review still calls it a login page, use the Citizens site, `https://219.co.za/citizens`, as the Website URL instead, after adding Privacy and Terms links to its footer (it has none yet).
7. **Verify the URLs.** TikTok requires every URL in the app's settings (Terms of Service, Privacy Policy and Website) to be verified before you submit for review. Under **URL properties**, choose **Domain** and verify `219.co.za`: one check covers all three, because they share the domain. If you choose **URL prefix** instead, TikTok gives you a signature file to put at that address, which needs a code change: ask a Claude session and send it the file.

## 2. Products and scopes

Add these two products to the app:

- **Login Kit**
- **Display API** (it may be listed as part of Login Kit's scopes)

Then, under **Scopes**, make sure exactly these three are added:

| Scope | Why Citizens needs it |
| --- | --- |
| `user.info.basic` | Who the account is (its id and display name) |
| `user.info.profile` | Its @username, to link to the profile and its videos |
| `video.list` | Its latest public videos, to show on the listing |

Do not add any other scope. If the owner unticks one of these on TikTok's screen, Citizens hands the permission straight back and says what was missing.

## 3. Login Kit → Redirect URI (must be exact)

| Field | Value |
| --- | --- |
| Redirect URI (Web) | `https://219.co.za/citizens/connect/api/social/tiktok/callback` |

No slash at the end. Only this one address.

## 4. Webhooks (so a removal in TikTok deletes our copy)

Under **Webhooks** (or **Events**):

| Field | Value |
| --- | --- |
| Callback URL | `https://219.co.za/citizens/connect/api/social/tiktok/webhook` |

Subscribe to **authorization.removed**. When someone removes Citizens in their TikTok settings, TikTok tells us, and we delete that person's TikTok account from every listing straight away (its cached videos and stored permission go with it). Deliveries are checked against the app's Client secret, so nobody else can trigger it.

## 5. Vercel environment variables (Connect project → Settings → Environment Variables)

From the app's **Basic information** page:

| Name | Value | Type |
| --- | --- | --- |
| `TIKTOK_CLIENT_KEY` | the Client key | Plain |
| `TIKTOK_CLIENT_SECRET` | the Client secret | **Sensitive** |

Set them for **Production**. Then **Redeploy** the latest production deployment so it reads them. The card now shows **Connect with TikTok** to listing owners.

## 6. Try it in the sandbox

While the app is not yet approved, only the TikTok accounts you add as **target users** in the app's **Sandbox** can log in.

1. In the TikTok app, open **Sandbox**, create one, and add your own TikTok account as a target user. Use the sandbox's own Client key and secret in Vercel for this test (step 5), then swap in the production ones after approval.
2. Sign in to Citizens Connect as the owner of a listing.
3. Go to **Dashboard › Profile › Connected accounts** and press **Connect with TikTok**.
4. Allow everything TikTok asks for.
5. Back on Citizens, the card says **TikTok is connected**. Open the listing's **Socials** tab: the latest videos are listed (title and date, no pictures, see below).
6. Press **Disconnect TikTok** on the card, then connect again. Both should work.

Connect from the production site. Connecting from a preview deployment ends on production, because the callback address is production's.

## 7. Submit for review

1. **Submit for review** in the developer portal.
2. **How the scopes are used:** "Citizens Connect is a directory of churches and ministries. A listing's owner logs in with TikTok to connect their account. We read the account's display name, @username and latest public videos once a day and show them on the listing, linking each to TikTok. We never post, never read messages or private videos, and the owner can disconnect at any time. When TikTok tells us a user removed our app, we delete their data at once."
3. **Demo video:** record steps 6.2 to 6.6.
4. When the review is approved, put the production Client key and secret in Vercel (if you used the sandbox ones) and redeploy.

## Troubleshooting

| What you see | What it means |
| --- | --- |
| The card still says "Coming soon" | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` or `SOCIAL_TOKEN_KEY` is missing or the wrong shape, or the deployment was not redeployed after setting them. |
| "Connecting TikTok did not work" right after TikTok | Usually the redirect URI in step 3 does not match exactly. It also happens if more than 10 minutes passed on TikTok's screens, or if the account is not a sandbox target user yet. |
| "Citizens needs permission to read your profile and public videos" | The owner unticked a permission on TikTok's screen. Press Connect again and leave them ticked. |
| The TikTok row says "Needs attention" | TikTok stopped accepting the permission (it expired after a year without use, the password changed, or Citizens was removed in TikTok). The owner presses **Connect again**. |

## Why there are no pictures

TikTok's cover-image links stop working about six hours after TikTok hands them out, and Citizens reads each account once a day. Showing them would mean broken pictures most of the day, so a TikTok video shows as a card with its title, its date and a link to TikTok. (It also means no TikTok image server needs to be allowed in Connect's security settings.)

## What is stored, and where (for the record)

- `contributor_social_accounts` / `contributor_social_posts` (migration 209): the account's public name, @username, link, and its latest public videos' titles, dates and links. These are public while the listing is public.
- `contributor_social_tokens` (migration 210): one **sealed** entry per connected TikTok account, holding its access permission (renewed about daily) and its refresh permission (valid about a year). Server-only (no client can read it, under RLS). It is deleted with the account.
- Disconnecting also tells TikTok to withdraw the permission. TikTok's **authorization.removed** webhook deletes everything that came from that person's TikTok, immediately.
