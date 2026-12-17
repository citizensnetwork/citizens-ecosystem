# Citizens Connect — Public API v1

Read-only public directory endpoints that power the Citizens ecosystem
(Citizens Central and other channels).

> **This API is the cross-app contract.** Sibling Citizens apps (Vision, Wear, …) consume
> Connect's commons data through these endpoints — **never** Connect's raw tables. See
> [`docs/SHARED_DB_CONTRACT.md`](./SHARED_DB_CONTRACT.md) Rule 2 for why, and the stability
> policy at the bottom of this file for what counts as a breaking change.

All responses return a consistent envelope:

```json
{ "data": ... , "meta": { ... } }
```

Error responses:

```json
{ "error": "human readable message" }
```

Rate limits:

- Anonymous: **60 requests / minute / IP** per endpoint.
- With a valid API key: **600 requests / minute / key** by default; per-key overrides available.
- Per-resource secondary cap (anonymous only): 120 req/min/slug on detail endpoints, so a rotating-IP DoS can't target a single contributor.

Cache headers (`s-maxage=60, stale-while-revalidate=120`) are set so CDN edges and polling consumers don't hammer the origin.

Authentication (optional): pass an API key via either header:

```
Authorization: Bearer cck_live_...
X-API-Key: cck_live_...
```

API keys start with `cck_live_` and are minted via the `create_api_key`
Supabase RPC (admins or approved contributors). Keys can be scoped
(currently only `read:public`) and revoked via `revoke_api_key`. The raw
token is shown exactly once at creation; only its SHA-256 hash is
stored. Provide no header to stay on the anonymous tier.

These endpoints surface only approved, public-facing data (contributors
with `contributor_status = 'approved'`, events with `visibility = 'public'`
and `status = 'published'`).

---

## GET /api/v1/contributors

Directory of approved contributors.

### Query parameters

| Param    | Type    | Default | Notes                                                                |
| -------- | ------- | ------- | -------------------------------------------------------------------- |
| `kind`   | enum    | —       | `ministry` \| `organization` \| `business` \| `individual` (mig 173) |
| `q`      | string  | —       | Case-insensitive match on name / bio                                 |
| `limit`  | integer | 50      | 1..100                                                               |
| `offset` | integer | 0       | 0..10000                                                             |

`category` (added migration 164) is the map/pin category. It is one of the 12 Contributor types for new
listings (`CONTRIBUTOR_TYPES`, CATEGORIES.md); older rows may still carry an EVENT_CATEGORIES or
PLACE_CATEGORIES slug. It is distinct from `contributor_kind`
(ministry/organization/business/individual). `contributor_hidden` rows (an
admin-only moderation flag, also migration 164) are always excluded —
never exposed in this response.

### Example response

```json
{
  "data": [
    {
      "id": "…uuid…",
      "full_name": "Rooted Pretoria",
      "role": "contributor",
      "contributor_kind": "ministry",
      "category": "worship-prayer",
      "contributor_slug": "rooted-pretoria",
      "bio": "…",
      "avatar_url": null,
      "logo_url": "https://…",
      "website_url": "https://…",
      "instagram_handle": "rootedpta",
      "facebook_url": null,
      "tiktok_handle": null,
      "youtube_url": null,
      "physical_address": "…",
      "physical_latitude": -25.7479,
      "physical_longitude": 28.2293,
      "no_fixed_location": false,
      "cover_photo_urls": [{ "url": "https://…", "caption": "Sunday service" }],
      "contact_email": "hello@rootedpretoria.org",
      "created_at": "2026-…"
    }
  ],
  "meta": { "count": 42, "limit": 50, "offset": 0 }
}
```

`no_fixed_location: true` means the contributor operates online, mobile, or
without a permanent office — `physical_address`/`physical_latitude`/
`physical_longitude` are intentionally `null` in that case, and the
contributor is deliberately excluded from map markers (still listed here and
in Kingdom Discovery).

`cover_photo_urls` (added migration 100, exposed here from migration 171
onward) is an ordered array managed via `/api/contributor/cover-photos`
(upload/caption/reorder/delete, up to 5) — the first entry is the
contributor's public hero image. `contact_email` (added migration 171,
column `contributor_contact_email`) is a public-facing address the
contributor chooses to display — `null` until they set one via
`/api/contributor/profile`, and distinct from any private/notification
email the platform holds for them.

---

## GET /api/v1/contributors/{slug}

Full public view of a single contributor by vanity slug, with upcoming
and past events plus places they own. The event lists include the events
the contributor **co-hosts** (an invitation they accepted) next to the ones
they created; a pending or declined invitation is never exposed.

### Example response

```json
{
  "data": {
    "profile": { "id": "…", "full_name": "…", ... },
    "upcoming_events": [ { "id": "…", "title": "…", "date": "…", ... } ],
    "past_events":     [ ... ],
    "places":          [ { "id": "…", "name": "…", "latitude": -25.…, ... } ],
    "moments":         [ { "id": "…", "body": "…", "image_url": null, "created_at": "…", "expires_at": "…" } ],
    "social": {
      "youtube": {
        "title": "…", "handle": "@…", "url": "https://www.youtube.com/@…", "verified": false,
        "items": [ { "id": "…", "kind": "live_upcoming", "title": "…", "url": "https://www.youtube.com/watch?v=…",
                     "thumbnail": "https://i.ytimg.com/…", "published_at": "…", "starts_at": "…" } ]
      },
      "instagram": null,
      "facebook": {
        "title": "…", "handle": null, "url": "https://www.facebook.com/…", "verified": true,
        "items": [ { "id": "…", "kind": "post", "title": "…", "url": "https://www.facebook.com/…",
                     "thumbnail": "https://scontent.xx.fbcdn.net/…", "published_at": "…", "starts_at": null } ]
      },
      "tiktok": null
    },
    "counts": {
      "followers": 100,
      "events_total": 12,
      "places_total": 3
    }
  },
  "meta": { "generated_at": "2026-…" }
}
```

404 when the slug does not resolve to an approved contributor.

`counts.followers` is a **bucket**: `0` below 100, otherwise rounded down to 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000 or 100000. The exact number is never public (migration 185). `moments` are the short notes the contributor posted that have **not yet ended** (they clear themselves after a day), newest first, at most 5; a failed read of them never fails the profile.

`social.youtube` is the YouTube channel the contributor connected under **Connected accounts** (migration 209), or `null` when none is connected. `items` are read from the channel once a day by Connect's server (the API key never leaves Connect), at most 12: a stream that is `live_now` first, then `live_upcoming` streams soonest first (`starts_at` is set for both), then recent `video`s newest first. `thumbnail` is `null` or an `https://i.ytimg.com/` image. A failed read of them never fails the profile; every entry of `social` is then `null`.

`social.facebook` and `social.instagram` (migration 210) are the Facebook Page the owner connected by logging in with Facebook, and the Instagram professional account linked to that Page, or `null`. Their `items` are recent public posts (`kind: "post"`), newest first, at most 10, read once a day; `title` is the first line of the post's text; `thumbnail` is `null` or an image on Meta's image hosts (`*.fbcdn.net`, `*.cdninstagram.com`). `verified` is `true` only for an account whose owner proved it is theirs by logging in (Facebook and Instagram); a YouTube channel connected by pasting its link stays `false`. Each account carries only its own items.

`social.tiktok` is the TikTok account the owner connected by logging in with TikTok, or `null`. Its `items` are recent public videos (`kind: "video"`), newest first, at most 10, read once a day; `title` is the video's title or the first line of its description; `url` is `https://www.tiktok.com/@<handle>/video/<id>`. `thumbnail` is always `null`: TikTok's picture links expire within hours, so Connect does not keep them. `verified` is `true` (the owner logged in).

### Fan-out caps

Per-contributor responses cap events at **100 upcoming** and
**100 past**, and places at **100**, to keep the payload bounded.
Ecosystem consumers needing the full history should paginate against
a future `/api/v1/contributors/{slug}/events?before=…` endpoint.

---

## GET /api/v1/contributors/{slug}/stats

Public counts for a single approved, visible contributor, derived only
from public data. Never exposes demographics, `event_views`, private
events, or a hidden listing. Backed by the `get_contributor_public_stats`
RPC, which returns `null` unless the profile is an approved Contributor,
not hidden, and not deleted.

`followers` is a **bucket**, the same one as `counts.followers` on
`GET /api/v1/contributors/{slug}`: `0` below 100, otherwise rounded down
to 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000 or 100000.
The exact number is never returned.

```json
{
  "data": {
    "total_events": 12,
    "upcoming_events": 4,
    "total_rsvps": 318,
    "followers": 100
  },
  "meta": { "generated_at": "2026-…" }
}
```

`400` when the slug is missing, `404` when it does not resolve to an
approved, visible contributor (including when the RPC returns null).
A per-slug secondary rate cap applies (anonymous tier) so a rotating-IP
client cannot single out one contributor.
Cached `s-maxage=60, stale-while-revalidate=120`.

---

## GET /api/v1/events

Paginated feed of published public events.

Each row carries the event's own social handles — `instagram_url`,
`facebook_url`, `tiktok_url`, `youtube_url`, `x_url`, `linkedin_url`,
`whatsapp_url` (the last three added by migration 172). They were stored from
the day the create form shipped but were never SELECTed here, so no consumer
could show them; they are part of the response now. Each accepts **either a
handle or a URL** — build the platform link from the value rather than assuming
a scheme.

### Query parameters

| Param        | Type     | Default | Notes                                                                               |
| ------------ | -------- | ------- | ----------------------------------------------------------------------------------- |
| `category`   | slug     | —       | Event category slug (e.g. `worship`)                                                |
| `from`       | ISO-8601 | —       | Earliest event date (inclusive)                                                     |
| `to`         | ISO-8601 | —       | Latest event date (inclusive)                                                       |
| `lat`, `lng` | number   | —       | Centre point for proximity filter                                                   |
| `radius_km`  | integer  | 25      | 1..500, only used when `lat`+`lng` present                                          |
| `created_by` | uuid     | —       | Filter to one contributor: the events they created **plus the events they co-host** |
| `limit`      | integer  | 50      | 1..100                                                                              |
| `offset`     | integer  | 0       | 0..10000                                                                            |

Only `status = 'published'` AND `visibility = 'public'` events are
returned. Draft, private and cancelled events are never exposed.

Every event carries `co_host_ids`: the UUIDs of the contributors who
**accepted** an invitation to co-host it, sorted, usually an empty list.
`created_by` is still the organiser. Pending and declined invitations are
never exposed. (Additive: consumers that ignore the field are unaffected.)

### Example

```bash
curl "https://citizens-connect.app/api/v1/events?category=worship&lat=-25.7479&lng=28.2293&radius_km=15"
```

```json
{
  "data": [
    {
      "id": "…uuid…",
      "title": "Night of Worship",
      "date": "2026-03-12T18:30:00+00:00",
      "end_time": null,
      "location": "Pretoria CBD",
      "category": "worship",
      "image_url": "https://…",
      "gallery_urls": [],
      "latitude": -25.7479,
      "longitude": 28.2293,
      "created_by": "…uuid…",
      "co_host_ids": [],
      "community_contributor": false
    }
  ],
  "meta": { "count": 17, "limit": 50, "offset": 0 }
}
```

`gallery_urls` is additive (Slice C): ordered https URLs from `event_photos`, max 8. Empty when none.

---

## GET /api/v1/events/{id}

Full public view of a single event with aggregated stats.

```json
{
  "data": {
    "id": "…",
    "title": "Night of Worship",
    "description": "…",
    "date": "2026-…",
    "co_host_ids": [],
    "stats": {
      "going": 128,
      "considering": 34,
      "views": 2104,
      "average_rating": 4.7,
      "review_count": 22
    }
  },
  "meta": { "generated_at": "2026-…" }
}
```

404 when the event does not exist, is private, or is not published.

---

## GET /api/v1/places

Public, read-only directory of places (venues, churches, creative
spaces…). Only `status = 'published'` rows are returned: `places` RLS
permits public SELECT on every row, so the visibility rule lives in this
route, exactly as it does for `/api/v1/events`. A place a contributor has
cancelled (migration 167's reversible cancel) is therefore never public.

### Query parameters

| Param        | Type    | Default | Notes                                        |
| ------------ | ------- | ------- | -------------------------------------------- |
| `created_by` | uuid    | —       | Owning contributor (`places.created_by`)     |
| `q`          | string  | —       | Case-insensitive match on name / description |
| `limit`      | integer | 50      | 1..100                                       |
| `offset`     | integer | 0       | 0..10000                                     |

Each row flattens its category into `category` (slug) +
`category_emoji` / `category_color`, so a map can colour pins without a
second round-trip. `category` is `null` for places using a free-text
`custom_category`.

```json
{
  "data": [
    {
      "id": "…uuid…",
      "name": "Rooted House",
      "description": "…",
      "address": "Pretoria CBD",
      "custom_category": null,
      "image_url": "https://…",
      "gallery_urls": [],
      "phone": "…",
      "website": "https://…",
      "open_hours": "Mon–Fri 08:00–17:00",
      "status": "published",
      "instagram_url": "@rootedhouse",
      "facebook_url": "https://facebook.com/rootedhouse",
      "tiktok_url": null,
      "youtube_url": null,
      "x_url": null,
      "linkedin_url": null,
      "whatsapp_url": "+27 12 000 0000",
      "latitude": -25.7479,
      "longitude": 28.2293,
      "created_by": "…uuid…",
      "verified": true,
      "volunteer_openings": 2,
      "category": "creative",
      "category_emoji": "🎨",
      "category_color": "#c8a24f"
    }
  ],
  "meta": { "count": 40, "limit": 50, "offset": 0 }
}

`gallery_urls` is additive (Slice C): ordered https URLs from `place_media`, max 8. Empty when none.
```

Social fields accept **either a handle or a URL** (migration 172 gave places
the same seven social columns events and contributors carry). Consumers should
not assume a scheme: build the platform link from the value, or render it as
text. Connect does this in one place — `window.DATA.SOCIAL_PLATFORMS`.

Cached `s-maxage=60, stale-while-revalidate=120`.

---

## GET /api/v1/categories

Lists event/place categories plus a denormalised `event_count` per slug.

### Query parameters

| Param        | Type | Default | Notes                          |
| ------------ | ---- | ------- | ------------------------------ |
| `applies_to` | enum | —       | `events` \| `places` \| `both` |

```json
{
  "data": [
    {
      "id": "…",
      "name": "Worship",
      "slug": "worship",
      "emoji": "🎵",
      "color": "#c8a24f",
      "applies_to": "both",
      "sort_order": 4,
      "event_count": 32
    }
  ],
  "meta": { "count": 8 }
}
```

Cached for 5 minutes at the edge (`s-maxage=300`).

---

## GET /api/v1/profiles/{id}

Minimal, **display-safe** public identity for a single user by id. Exists
so a sibling app (e.g. Citizens Wear) can render the display identity of a
Connect user it hasn't seen sign in yet — the rare backfill case its own
user mirror can't hydrate from the user's session. Keeps that read inside
the `/api/v1` contract instead of a raw `public.profiles` table read (see
[`SHARED_DB_CONTRACT.md`](./SHARED_DB_CONTRACT.md) Rule 2 and
[`strategy/STEP3_WEAR_INTEGRATION_SCOPE.md`](./strategy/STEP3_WEAR_INTEGRATION_SCOPE.md) §5 Q1).

Returns **only** `id`, `full_name`, `avatar_url`. Email, address,
contributor internals and every other column are intentionally never
exposed here. For an approved contributor's richer public profile, use
`/api/v1/contributors/{slug}` instead.

```json
{
  "data": {
    "id": "…uuid…",
    "full_name": "Thabo Mokoena",
    "avatar_url": "https://…"
  },
  "meta": {}
}
```

`400` when the id is not a valid UUID, `404` when it does not resolve to a
profile. `generated_at` is returned as the `X-Generated-At` response
header (body stays byte-stable for CDN caching). A per-id secondary rate
cap applies (anonymous tier). Cached `s-maxage=60, stale-while-revalidate=120`.

---

## GET /api/v1/analytics/community

Platform-wide aggregated analytics (no PII). Individual contributor
analytics stay private; only `org_id IS NULL` rows are returned here.

### Query parameters

| Param    | Type    | Default | Notes                           |
| -------- | ------- | ------- | ------------------------------- |
| `metric` | string  | —       | Filter to a single `metric_key` |
| `days`   | integer | 30      | Lookback window, 1..365         |

```json
{
  "data": [{ "day": "2026-03-11", "metric_key": "events_published", "metric_value": 14 }],
  "meta": { "days": 30, "from": "2026-02-10", "to": "2026-03-12" }
}
```

Cached for 5 minutes at the edge.

---

## Stability policy

- Additive changes (new fields, new endpoints) are **not** a breaking
  change. Consumers must tolerate unknown fields.
- Removal or type changes bump the path prefix (`/api/v2/...`).
- `role`, `contributor_kind`, `contributor_slug`, `id` are guaranteed
  to be present on every contributor payload.
- `id`, `full_name`, `avatar_url` are guaranteed to be present on every
  `/api/v1/profiles/{id}` payload; that endpoint will never widen beyond
  display-safe fields without a `/api/v2` bump.

---

## Central feed (added 2026-11-11)

Design, rules and guardrails: [`docs/central/CENTRAL_FEED_GUIDE.md`](../../../docs/central/CENTRAL_FEED_GUIDE.md).

### `GET /api/v1/central/feed`

Today's edition of the Central feed: one finite, ordered stream of cards, the same for everyone
in the same coarse place on the same day.

| Query    | Meaning                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------- |
| `near`   | optional `lat,lng`, rounded to 1 decimal by the client (about 11 km). Rounded again on the server, never stored or logged. Malformed means "no place". |
| `cursor` | optional, the previous page's `nextCursor`.                                                        |
| `limit`  | 1 to 24, default 12.                                                                               |

Response: `{ data: { edition: { day, cell, size }, lead: { encouragement }, items: FeedItem[], nextCursor, caughtUp, nextEditionAt }, meta: { status: "ok" | "partial", source: "connect-live" } }`.
`FeedItem` is defined in `packages/central/src/contract.ts`. The page that holds the last card
has `caughtUp: true` and `nextCursor: null`; there is nothing after it until `nextEditionAt`.

Errors: `400 invalid_cursor`, `409 edition_changed` (start again without a cursor), `429`,
`503 feed_unavailable`. Cache: `public, s-maxage=300, stale-while-revalidate=600`.

Stability: additive only. `meta.source` will become `table` when the `central` tables are in
use; consumers must not depend on its value.

### `GET /api/v1/central/apps`

The Central app registry: `{ data: CentralApp[], meta: { status, source } }`, one entry per
ecosystem app (slug, name, label, accent, icon, explanation, visitUrl, status, sortOrder, kinds).
Cache: one hour.
