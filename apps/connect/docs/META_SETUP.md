# Setting up "Connect with Facebook" (Connected accounts, Phase 2)

Until these steps are done, Facebook and Instagram stay **"Coming soon"** on every listing's Connected accounts card. Nothing breaks while they wait.

What it does once it is on: a listing's **owner** presses **Connect with Facebook**, logs in at Facebook (never on our pages), and chooses their Page. The Page's linked Instagram professional account comes with it. Both are marked **Verified**, and their latest public posts appear on the listing (the **Socials** tab), refreshed every 15 minutes (see "How often they are read"). Citizens only **reads** public posts. It never posts and never reads messages.

Meta's screens change often. If a button below has a slightly different name, look for the nearest match. The things that must be **exact** are the addresses in steps 3 and 4.

Production address used below: `https://219.co.za/citizens/connect`. Every address is that, plus a path.

---

## 0. Before you start (once)

1. **Apply migration 210.** Say yes in a Claude session. It creates the two server-only tables that hold the sealed Facebook permissions.
2. **The three legal pages are final** (approved with the contact address on 20 December 2026). Meta checks them:
   - `https://219.co.za/citizens/connect/privacy`
   - `https://219.co.za/citizens/connect/terms`
   - `https://219.co.za/citizens/connect/data-deletion`

   They are in `apps/connect/src/frontend/legal/`. If the contact address or who runs Connect ever changes, update all three pages and `legalPages.test.ts`.
3. Paste each legal page's address into Meta's **Sharing Debugger** (developers.facebook.com/tools/debug) and check that it answers **200**. Meta treats a privacy page its crawler cannot read as broken.
4. Have a **Meta Business portfolio** (business.facebook.com) for Citizens. You need one for Business Verification in step 7.

## 1. Create the Meta app

1. Go to **developers.facebook.com** → **My Apps** → **Create app**.
2. When it asks what the app is for, choose the option for **Facebook Login for Business**. If you are asked for an app type, choose **Business**.
3. App name: `Citizens Connect`. Contact email: the Citizens address you use for Meta. Connect it to the Citizens **Business portfolio**.

## 2. Basic settings (App settings → Basic)

| Field | Value |
| --- | --- |
| App domains | `219.co.za` |
| Privacy policy URL | `https://219.co.za/citizens/connect/privacy` |
| Terms of service URL | `https://219.co.za/citizens/connect/terms` |
| User data deletion | choose **Data deletion callback URL**, then `https://219.co.za/citizens/connect/api/social/meta/data-deletion` |
| Category | Lifestyle (or Community) |
| App icon | the Citizens Connect icon (1024 × 1024) |

Save. Copy the **App ID** and, after pressing **Show**, the **App secret**. You need both in step 5. Never paste the secret in a chat or a file.

## 3. Facebook Login for Business → Settings

| Setting | Value |
| --- | --- |
| Valid OAuth Redirect URIs | `https://219.co.za/citizens/connect/api/social/meta/callback`, **exactly** this, nothing else |
| Deauthorize callback URL | `https://219.co.za/citizens/connect/api/social/meta/deauthorize` |
| Client OAuth login | On |
| Web OAuth login | On |
| Enforce HTTPS | On |
| Use Strict Mode for redirect URIs | On |
| Login from Devices | Off |

## 4. A login configuration (recommended)

**Facebook Login for Business → Configurations → Create configuration.**

1. Name: `Citizens Connect: read Page posts`.
2. Login variation: **General**.
3. Access token: **User access token**.
4. Permissions: tick only these four:
   - `pages_show_list`
   - `pages_read_engagement`
   - `instagram_basic`
   - `business_management`
5. Create, then copy the **Configuration ID**.

Without a configuration, Connect asks Facebook for the same four permissions directly, which also works. The configuration is what Meta prefers for business apps.

## 5. Vercel environment variables (Connect project → Settings → Environment Variables)

| Name | Value | Type |
| --- | --- | --- |
| `META_APP_ID` | the App ID (digits) | Plain |
| `META_APP_SECRET` | the App secret | **Sensitive** |
| `META_LOGIN_CONFIG_ID` | the Configuration ID from step 4 (optional) | Plain |
| `SOCIAL_TOKEN_KEY` | 32 random bytes, base64 (see below) | **Sensitive** |

To make `SOCIAL_TOKEN_KEY`, run this once on any computer and paste the result straight into Vercel. Do not keep a copy anywhere else.

```bash
openssl rand -base64 32
```

Set them for **Production**. Then **Redeploy** the latest production deployment, so it reads them. The card now shows **Connect with Facebook** to listing owners.

> `SOCIAL_TOKEN_KEY` seals every stored Facebook permission. If it is ever changed or lost, nothing leaks: every owner simply has to press **Connect again**.

## 6. Try it while the app is in Development mode

While the app is in **Development** mode, only people with a role on the app can log in: you, plus anyone you add under **App roles → Roles** as Tester or Developer.

1. Sign in to Citizens Connect as the owner of a listing.
2. Go to **Dashboard › Social › Connected accounts** and press **Connect with Facebook**.
3. Allow the Page (and its Instagram account) when Facebook asks.
4. Back on Citizens, choose the Page and press **Connect this Page**.
5. Open the listing's **Socials** tab. The posts show there; the next day's refresh keeps them current (03:41 UTC).

Connect from the production site. Connecting from a preview deployment ends on production, because the callback address is production's.

## 7. Go Live (App Review + Business Verification)

To let every listing owner connect, not only app roles:

1. **Business Verification**: Business portfolio → Security Center → Start verification. Meta needs the organisation's registration documents.
2. **App Review → Permissions and features**: request **Advanced Access** for each of the four permissions in step 4. For each one:
   - **How it is used:** "Citizens Connect is a directory of churches and ministries. A listing's owner logs in with Facebook to connect their Page. We read the Page's (and its linked Instagram account's) latest public posts every 15 minutes at most and show them on the listing. We never post, never read messages, and the owner can disconnect at any time."
   - **Screencast:** record steps 6.2 to 6.5, plus a Disconnect.
   - **Test user:** give Meta a test Citizens login that owns a test listing.
3. When the review is approved, switch the app from **Development** to **Live** (top of the app dashboard).

## Troubleshooting

| What you see | What it means |
| --- | --- |
| The card still says "Coming soon" | One of `META_APP_ID`, `META_APP_SECRET` or `SOCIAL_TOKEN_KEY` is missing, misspelled, or the wrong size. Or the deployment was not redeployed after setting them. |
| "Connecting Facebook did not work" right after Facebook | Usually the redirect URI in step 3 does not match exactly (check the `https`, the path and that there is no slash at the end). It also happens if more than 10 minutes passed on Facebook's screens. |
| "Facebook did not share any Pages" | The person did not tick their Page on Facebook's screen, or they are not an admin of a Page. Press Connect again and tick it. |
| A Facebook or Instagram row says "Needs attention" | Facebook stopped accepting the permission (password change, Citizens removed in Facebook settings, or the person lost their Page role). The owner presses **Connect again**. |
| No Instagram row after connecting | The Page has no Instagram **professional** account linked. Link it in Facebook (Page settings → Linked accounts), then press **Change Page**. |

## How often they are read

Every 15 minutes, by a timer in the database (migration 242). It calls `/api/cron/social-sync` with a ticket that works once, so there is no password to set up or to keep. Each account waits at least 12 minutes between two reads; one that needs its owner to connect again is tried once a day. YouTube channels wait longer when there are many, because Google gives us 10,000 units a day: up to about 27 channels every 15 minutes, 100 about once an hour.

The timer is off until it is switched on in Supabase's SQL editor, with the address Connect lives at:

```sql
select public.social_sync_on('https://<where Connect lives>/api/cron/social-sync');   -- on, or a new address
select public.social_sync_off();                                                       -- off
select status_code, content, created from net._http_response order by id desc limit 5; -- the last answers: how many were read
```

With the timer off, Vercel's own run at 05:41 (South African time) still reads everything once a day.

## What is stored, and where (for the record)

- `contributor_social_accounts` / `contributor_social_posts` (migration 209): the public name, link and latest public posts. Migration 239 adds all the words of a post, its other pictures and the link to a video's own file (Meta's hosts only; the link lasts a few days and each refresh replaces it). These are public while the listing is public.
- `contributor_social_tokens` (migration 210): one **sealed** Page permission per connected account, server-only (no client can read it, under RLS). It is deleted with the account.
- `contributor_social_pending` (migration 210): for at most 15 minutes after the Facebook login, the person's sealed permission and the list of their Pages, until they pick one.
- Meta's **deauthorize** and **data-deletion** callbacks delete everything that came from that person's Facebook, immediately.
