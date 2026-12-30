import type { SearchProfile } from "@/lib/searchProfile";

export type EventCategory =
  | "worship-prayer"
  | "church-services"
  | "outreach-missions"
  | "markets-expos"
  | "sport-recreation"
  | "arts-culture"
  | "social-gatherings"
  | "community-upliftment"
  | "education-equipping"
  | "marriage-family"
  | "mens-community"
  | "womens-community"
  | "youth-students"
  | "kids"
  | "care-recovery"
  | "members-only"
  | "conferences-summits";

export type PlaceCategory =
  | "churches-ministries"
  | "hospitality-cafes"
  | "recreation-sport"
  | "media-broadcasting"
  | "retail-shopping"
  | "health-wellness"
  | "education-training"
  | "arts-creative"
  | "christian-businesses"
  | "safe-spaces";

export type EventStatus = "draft" | "published" | "cancelled";

export type EventVisibility = "public" | "private";

export type AttendeesVisibility = "public" | "authenticated" | "count_only";

export type MarkerType = "category" | "profile" | "icon" | "logo";

export type Event = {
  id: string;
  title: string;
  description: string;
  date: string;
  end_time: string | null;
  location: string;
  category: EventCategory | null;
  image_url: string | null;
  website_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  max_attendees: number | null;
  status: EventStatus;
  visibility: EventVisibility;
  attendees_visible: AttendeesVisibility;
  latitude: number | null;
  longitude: number | null;
  marker_type: MarkerType;
  marker_icon: string | null;
  marker_color: string | null;
  marker_image_url: string | null;
  category_id: string | null;
  created_by: string;
  created_at: string;
  /** Map tiering: server-maintained popularity score [0,1] (migration 119).
   *  Combined client-side with live time-proximity + newcomer boost to pick
   *  a marker's tier. Optional so partially-constructed events stay valid;
   *  absent/null is treated as 0 (fairness floor — still shown as a dot). */
  prominence_base?: number;
  /** True when this event was created by a Citizen (not an approved
   *  Contributor).  UI renders a "Community-organised" chip so viewers
   *  can distinguish editorially-curated events from community ones.
   *  Added in migration 036; force-tagged by a DB trigger in 037. */
  community_contributor?: boolean;
  /** Let's gathering starter id (issue #313, migration 202). Null on an ordinary event. */
  lets_starter?: string | null;
  /** Structured discovery tags used by the AI search engine (Phase 1). */
  search_profile?: SearchProfile | null;
  /** Social media handles / URLs for the event or organiser. */
  instagram_url?: string | null;
  facebook_url?: string | null;
  tiktok_url?: string | null;
  youtube_url?: string | null;
  /** True when the event is looking for volunteers. */
  volunteer_openings?: boolean;
  /** True when this event recurs on a defined schedule. */
  is_recurring?: boolean;
  /** Recurrence schedule: { frequency, days_of_week?, end_date?, count? }. */
  recurring_pattern?: {
    frequency: "daily" | "weekly" | "monthly" | "yearly";
    days_of_week?: string[];
    end_date?: string;
    count?: number;
  } | null;
  /** Optional embedded creator profile — populated by `select("*, creator:profiles!events_created_by_fkey(avatar_url, role, contributor_status)")`.
   *  Used by the map to auto-render an organiser's avatar as the marker when
   *  `marker_type === "category"`, and by the verified-contributor crown. */
  creator?: {
    avatar_url: string | null;
    role: UserRole;
    contributor_status?: string | null;
  } | null;
};

export type MediaKind = "image" | "video";

export type EventMediaKind = MediaKind;

export type EntityMedia = {
  id: string;
  url: string;
  kind: MediaKind;
  thumbnail_url: string | null;
  title: string | null;
  sort_order: number;
  uploaded_by: string;
  created_at: string;
};

export type EventMedia = EntityMedia & {
  event_id: string;
};

export type PlaceMedia = EntityMedia & {
  place_id: string;
};

/** @deprecated — kept for backwards compatibility; prefer `EventMedia`. */
export type EventPhoto = EventMedia;

export type RsvpStatus = "attending" | "considering";

export type RSVP = {
  id: string;
  user_id: string;
  event_id: string;
  status: RsvpStatus;
  created_at: string;
};

export type ConsiderJoin = {
  id: string;
  rsvp_id: string;
  joiner_id: string;
  created_at: string;
  profiles?: { full_name: string; avatar_url: string | null };
};

/**
 * Canonical user role.
 *
 * Migration 033 collapsed the previous seven-way enum
 * (individual / ministry / organization / business / vendor / client / admin)
 * into a clean three-way model that mirrors the platform's vocabulary:
 *
 *   - "citizen"     — anyone who shows up to discover, RSVP, comment, follow
 *   - "contributor" — anyone who creates events, manages places, or hosts gatherings
 *   - "admin"       — operations / moderation
 *
 * The old "kind of contributor" (ministry / organization / business; + individual, mig 173) is preserved
 * on the profile via {@link ContributorKind} so we don't lose affiliation data.
 */
export type UserRole = "citizen" | "contributor" | "admin";

/**
 * Sub-type of contributor.  Only meaningful when {@link UserRole} is "contributor";
 * always null for citizens and admins.  Used purely for display ("Contributor —
 * Ministry") and downstream personalisation; carries no extra permissions.
 * `individual` (mig 173) = a person serving in their own capacity (freelancer,
 * counsellor, speaker, photographer, artist). Every kind CHECK in the DB and
 * every route validates against this one list.
 */
export const CONTRIBUTOR_KINDS = ["ministry", "organization", "business", "individual"] as const;
export type ContributorKind = (typeof CONTRIBUTOR_KINDS)[number];

export function isContributorKind(value: unknown): value is ContributorKind {
  return typeof value === "string" && (CONTRIBUTOR_KINDS as readonly string[]).includes(value);
}

/** Roles that can create & manage events / places.  Single source of truth. */
export const CONTRIBUTOR_ROLES: UserRole[] = ["contributor", "admin"];

/**
 * Legacy alias for {@link CONTRIBUTOR_ROLES}.  Existing call sites import
 * `ORGANISER_ROLES` from this module; we keep the alias to avoid a churn
 * commit that touches a dozen unrelated files.  New code should prefer
 * `CONTRIBUTOR_ROLES`.
 *
 * @deprecated Use {@link CONTRIBUTOR_ROLES} instead.
 */
export const ORGANISER_ROLES: UserRole[] = CONTRIBUTOR_ROLES;

/** Human-readable label for each role. */
export const ROLE_LABELS: Record<UserRole, string> = {
  citizen: "Citizen",
  contributor: "Contributor",
  admin: "Admin",
};

/** Human-readable label for each contributor sub-type. */
export const CONTRIBUTOR_KIND_LABELS: Record<ContributorKind, string> = {
  ministry: "Ministry",
  organization: "Organization",
  business: "Business",
  individual: "Individual",
};

/**
 * Returns a human-readable role label, expanding contributors to include
 * their sub-type when available (e.g. "Contributor - Ministry").
 */
export function getRoleDisplayLabel(
  role: UserRole,
  contributorKind?: ContributorKind | null
): string {
  if (role === "contributor" && contributorKind) {
    return `Contributor - ${CONTRIBUTOR_KIND_LABELS[contributorKind]}`;
  }
  return ROLE_LABELS[role] ?? "Citizen";
}

/** Single cover photo entry in `profiles.cover_photo_urls` (migration 100). */
export type CoverPhoto = {
  url: string;
  caption?: string | null;
  /** What matters in the picture, as parts of its width and height (0 to 1), and its shape (width / height): every frame it is cut to keeps this in sight. */
  focus?: CoverFocus | null;
};
export type CoverFocus = { x: number; y: number; r: number };

export const COVER_PHOTOS_MAX = 5;
export const COVER_PHOTO_CAPTION_MAX = 140;

export type Profile = {
  id: string;
  email: string;
  role: UserRole;
  /** Sub-type of contributor; null for citizens, admins, and contributors who
   *  never picked one.  See {@link ContributorKind}. */
  contributor_kind: ContributorKind | null;
  full_name: string;
  avatar_url: string | null;
  notification_email: string | null;
  home_latitude: number | null;
  home_longitude: number | null;
  notification_radius_km: number;
  notification_digest: NotificationDigest;
  /** Per-type notification toggles. Missing keys default to true. Added in
   *  migration 049. Cancellation notices are not gated — always delivered. */
  notification_prefs?: NotificationPrefs;
  /** Per-user muted notification sources. Event mutes apply to event fan-out;
   *  place mutes and org mutes apply to place/contributor fan-out. */
  muted_source_ids?: NotificationSourceMute[];
  location_sharing: boolean;
  /** @handle for citizen discovery opt-in (migration 107). `null` = no handle set. */
  handle?: string | null;
  /** Whether this citizen is discoverable at shared events (migration 107). */
  discoverable?: boolean;
  instagram_handle: string | null;
  facebook_url: string | null;
  tiktok_handle: string | null;
  /** Contributor application status — "not_applied" for citizens who haven't
   *  applied; flipped to "pending" on submission; set by admin RPCs to
   *  "approved" or "rejected".  Added in migration 036. */
  contributor_status?: "not_applied" | "pending" | "approved" | "rejected";
  /** Public Contributor profile fields.  All NULL for citizens.  Added in
   *  migration 036.  `gallery_urls` is a JSONB array of image URLs. */
  bio?: string | null;
  website_url?: string | null;
  physical_address?: string | null;
  physical_latitude?: number | null;
  physical_longitude?: number | null;
  logo_url?: string | null;
  gallery_urls?: string[];
  /** Ordered cover photos for contributor public profile. Max 5. Each entry
   *  is `{url, caption?}`. Stored as JSONB in `profiles.cover_photo_urls`
   *  (migration 100). Contributors only — citizens leave this empty. */
  cover_photo_urls?: CoverPhoto[];
  youtube_url?: string | null;
  contributor_slug?: string | null;
  needs_re_review?: boolean;
  community_contributor_score?: number;
  /** Demographic columns (migration 035).  All NULL by default — populated
   *  opportunistically by Easter-egg micro-prompts.  Never required. */
  gender: string | null;
  age_range: string | null;
  relationship_status: string | null;
  stage_of_life: string | null;
  energy_level: string | null;
  /** Per-user preference bag (migrations 034 + 035).  Structure below is
   *  enforced client-side; the DB just stores `jsonb`. */
  preferences: Preferences;
  /** Bumped to `now()` by a DB trigger whenever `role` changes (Batch E,
   *  migration 057). Middleware invalidates sessions whose `iat` is older
   *  than this, forcing re-login so JWT + RLS pick up the new role. */
  force_reauth_at?: string | null;
  /** Set to TRUE on citizen→contributor promotion. Cleared by
   *  `/api/contributor/setup`. Middleware routes contributors with this
   *  flag to `/contributor/setup` before any other protected page. */
  bio_setup_required?: boolean;
  /** Citizens Wear style preferences bag (migration 072).  Free-form jsonb;
   *  schema is enforced client-side by `apps/wear`.  Empty `{}` for users
   *  who have not used Wear. */
  wear_style_preferences?: Record<string, unknown>;
  /** Wear wardrobe visibility (migration 072).  Default `'private'`. */
  wear_wardrobe_visibility?: "public" | "private" | "friends";
  /** Citizens Learn enrolled course/listing ids (migration 072).
   *  Empty array for users who have not enrolled in anything. */
  learn_enrolled_listings?: string[];
  /** Connect-specific home province for province-level filtering and
   *  badges (migration 072).  FK to `public.provinces(name)` (migration 079). */
  connect_home_province?: string | null;
  /** FEAT-06 billing tier (migration 081). `'individual'` = R30/event,
   *  `'medium'` = R150/event, `'large'` = R250/event. Default `'individual'`.
   *  Set by admin during contributor approval. */
  billing_tier?: BillingTier;
  /** Optional explicit start of the contributor's 3-month free trial
   *  (migration 081). When null the UI falls back to `created_at`. */
  billing_trial_started_at?: string | null;
  created_at: string;
};

/** FEAT-06 — contributor billing tier (migration 081). */
export type BillingTier = "individual" | "medium" | "large";

export const BILLING_TIER_LABELS: Record<BillingTier, string> = {
  individual: "Individual / Small brand",
  medium: "Medium organisation (50–500)",
  large: "Large ministry / Corporate (500+)",
};

export const BILLING_TIER_EVENT_RATE_ZAR: Record<BillingTier, number> = {
  individual: 30,
  medium: 150,
  large: 250,
};

/** Row in `public.contributor_billing` (migration 081). Monthly tally of
 *  billable activity per contributor, written by DB triggers. */
export type ContributorBilling = {
  profile_id: string;
  /** YYYY-MM, e.g. `"2026-05"`. */
  month: string;
  event_count: number;
  place_count: number;
  /** ZAR. Computed by trigger from `billing_tier × event_count`. */
  calculated_total: number;
  updated_at: string;
};

/**
 * Row in `public.content_labels` (migration 073).  Labels are written by
 * admins or by the `apply_event_content_labels` trigger; they are read by
 * every client (RLS allows SELECT for anon).  Labels are short, lowercase
 * tags such as `'market'` or `'education'` used by filter chips and search.
 */
export type ContentLabel = {
  id: string;
  entity_type: "event" | "place" | "profile";
  entity_id: string;
  label: string;
  created_at: string;
};

/**
 * Shape of `profiles.preferences`.  Kept flexible — every slice is optional
 * so partial writes are safe.  See {@link PreferenceTag} for the tag-entry
 * contract.  New keys can be added without a migration.
 */
export type Preferences = {
  /** Legacy Would-You-Rather answers (migration 034). */
  wyr?: Record<string, "left" | "right">;
  /** Date-stamped Easter-egg answers keyed by tag slug (migration 035). */
  tags?: Record<string, PreferenceTag>;
  /** Server-cached per-category interest percentages (0..100).  Recomputed
   *  on every `/api/preferences` write. */
  percentages?: Partial<Record<EventCategory | PlaceCategory, number>>;
  /** Unlocked when the user opts into the leadership Easter egg. */
  leadership_interest?: boolean | null;
  /** Timestamp of the last time the Rainbow "?" long-form sheet was shown. */
  last_longform_asked_at?: string | null;
  /** User-selected quick-filter category IDs (≤5) shown as pills on the map.
   *  Written by Settings; read by the map via localStorage (synced on save). */
  quick_panel_ids?: string[];
  /** User-selected interest category IDs. Used to personalise map layers. */
  interests?: string[];
  /** Any other forward-compatible keys clients may start writing. */
  [key: string]: unknown;
};

/**
 * A single Easter-egg answer stored under `preferences.tags[tagKey]`.
 * `expires_at` is advisory — when in the past, the orchestrator treats the
 * tag as "needs answer" and may re-ask.  `null` means the answer never
 * expires (e.g. gender, a lifetime tag).
 */
export type PreferenceTag = {
  value: unknown;
  answered_at: string;
  expires_at: string | null;
};

export type Comment = {
  id: string;
  event_id: string;
  user_id: string;
  body: string;
  created_at: string;
  profiles?: { full_name: string };
};

/**
 * Additional physical venues for a Contributor profile (migration 060).
 * The primary venue still lives on `profiles.physical_address` + lat/lng;
 * this table captures zero-or-more secondary venues (e.g. U-Turn
 * operates a head-office shop in Roeland Street AND a Life-Change Centre
 * in Claremont). Public-read via RLS.
 */
export type ContributorLocation = {
  id: string;
  profile_id: string;
  label: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  sort_order: number;
  created_at: string;
};

export type CategoryAppliesTo = "events" | "places" | "both";

export type Category = {
  id: string;
  name: string;
  slug: string;
  emoji: string;
  color: string;
  applies_to: CategoryAppliesTo;
  sort_order: number;
  created_at: string;
};

export type Place = {
  id: string;
  name: string;
  description: string;
  address: string;
  category_id: string | null;
  custom_category: string | null;
  image_url: string | null;
  phone: string | null;
  website: string | null;
  latitude: number;
  longitude: number;
  created_by: string;
  verified: boolean;
  verification_flagged?: boolean;
  avg_rating?: number | null;
  reviews_count?: number;
  negative_signals?: number;
  created_at: string;
  /** Map tiering: server-maintained popularity score [0,1] (migration 119).
   *  See Event.prominence_base. Absent/null treated as 0 (fairness floor). */
  prominence_base?: number;
  /** Structured discovery tags used by the AI search engine (Phase 1). */
  search_profile?: SearchProfile | null;
  /** True when the place advertises an ongoing need for volunteers
   *  (distinct from per-event volunteer openings on `events.volunteer_openings`).
   *  Surfaced as a "Volunteer" pill on the public place view. Added in
   *  migration 103. */
  volunteer_openings?: boolean;
  categories?: Category;
};

export type Review = {
  id: string;
  place_id: string | null;
  event_id?: string | null;
  user_id: string;
  rating: number;
  body: string;
  still_exists: boolean;
  created_at: string;
  profiles?: { full_name: string };
};

export type Follow = {
  id: string;
  follower_id: string;
  followee_id: string;
  created_at: string;
};

export type PlaceFollow = {
  id: string;
  user_id: string;
  place_id: string;
  created_at: string;
};

export type InterestGroup = {
  id: string;
  slug: string;
  label: string;
  sort_order: number;
};

export type Interest = {
  id: string;
  group_id: string;
  slug: string;
  label: string;
  emoji: string;
  sort_order: number;
};

export type InterestGroupWithItems = InterestGroup & {
  interests: Interest[];
};

export type UserInterest = {
  user_id: string;
  interest_id: string;
  created_at: string;
};

export type EventInterestTag = {
  event_id: string;
  interest_id: string;
};

export type NotificationType =
  | "event_reminder"
  | "event_host_nudge"
  | "new_event_match"
  | "event_cancelled"
  | "new_follower"
  | "event_update"
  | "new_message"
  | "review_prompt"
  | "friend_convince"
  | "friend_attending"
  // Admin / contributor pipeline (DB CHECK in migrations 069 + 085).
  | "admin_elevation_request"
  | "contributor_approved"
  | "contributor_rejected"
  // Phase 3 types added in migrations 107+ (messaging, team, volunteers, suggestions).
  | "spam_flag"
  | "broadcast_flood"
  | "dm_received"
  | "dm_response"
  | "suggestion_response"
  | "volunteer_application"
  | "volunteer_application_response"
  | "team_invite"
  | "team_invite_response"
  | "team_owner_transfer"
  // Kept in step with notifications_type_check (migrations 184 and 187 added the last four).
  | "contributor_type_change_request"
  | "admin_on_behalf_action"
  | "broadcast_sent"
  | "cohost_invite"
  | "cohost_invite_response"
  | "followed_new_event"
  | "followed_new_news"
  // Migration 223: a visitor's post on a Place waits for its owner, or was approved.
  | "place_post_waiting"
  | "place_post_approved";

/**
 * FEAT-04 Convince row — one per (from, to, event); permanent UNIQUE.
 * RLS lets sender and target read; only mutual friends can insert when
 * the target is currently considering the event. See migration 069.
 */
export type Convince = {
  id: string;
  from_user_id: string;
  to_user_id: string;
  event_id: string;
  created_at: string;
};

/**
 * FEAT-04 Friends-considering aggregate: one event + the list of mutual
 * friends who are currently considering it. Returned by `useBurgerMenuData`
 * (retained for future social surfaces; the burger menu itself was retired).
 */
export type FriendConsidering = {
  event: Event;
  friends: {
    id: string;
    full_name: string;
    avatar_url: string | null;
  }[];
};

/**
 * Reusable event tag (migration 056). Tags are a flat namespace distinct
 * from the curated {@link EventCategory}: any authenticated user can
 * propose one. `is_official` marks admin-seeded tags; `is_hidden` is a
 * moderation flag that suppresses the tag from public surfaces without
 * deleting existing assignment rows.
 */
export type EventTag = {
  id: string;
  slug: string;
  label: string;
  is_official: boolean;
  is_hidden: boolean;
  usage_count: number;
  created_by: string | null;
  created_at: string;
};

export type EventTagAssignment = {
  event_id: string;
  tag_id: string;
  created_by: string | null;
  created_at: string;
};

/** Max tags allowed per event (DB-enforced by trigger in migration 056). */
export const EVENT_TAG_LIMIT = 5;

export type EventUpdate = {
  id: string;
  event_id: string;
  author_id: string;
  body: string;
  is_system: boolean;
  created_at: string;
};

export type NotificationDigest = "instant" | "daily" | "off";

export type NotificationSourceMute = {
  type: "event" | "place" | "org";
  id: string;
};

/**
 * Per-type notification toggles stored in `profiles.notification_prefs`
 * (jsonb). All keys are optional — missing notification keys default to `true` (opt-out
 * model). See migration 049. Cancellation notices are never gated.
 * `share_considering` is not a notification: `false` hides a person's "considering" from their mutual friends
 * (Convince, FEAT-04); a missing key means shown.
 * `connect_*` is the event Connect default (PR #459, mig 218): follows the account; guests keep localStorage.
 * Missing connect_ask/connect_notify → true; missing connect_calendar → false; missing connect_reminder → '1h'.
 */
export type ConnectReminderPref = "none" | "15m" | "1h" | "1d";

export type NotificationPrefKey =
  | "friends_activity"
  | "event_reminders"
  | "contributor_updates"
  | "announcements"
  | "weekly_digest"
  | "share_considering"
  | "connect_ask"
  | "connect_notify"
  | "connect_calendar"
  | "connect_reminder";

export type NotificationPrefs = Partial<{
  friends_activity: boolean;
  event_reminders: boolean;
  contributor_updates: boolean;
  announcements: boolean;
  weekly_digest: boolean;
  share_considering: boolean;
  connect_ask: boolean;
  connect_notify: boolean;
  connect_calendar: boolean;
  connect_reminder: ConnectReminderPref;
}>;

export const NOTIFICATION_PREF_DEFAULTS: Required<
  Pick<
    NotificationPrefs,
    | "friends_activity"
    | "event_reminders"
    | "contributor_updates"
    | "announcements"
    | "weekly_digest"
    | "share_considering"
  >
> = {
  friends_activity: true,
  event_reminders: true,
  contributor_updates: true,
  announcements: true,
  weekly_digest: true,
  share_considering: true,
};

export type Notification = {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  image_url: string | null;
  data: Record<string, unknown>;
  read: boolean;
  created_at: string;
};

export type PushTokenRecord = {
  id: string;
  user_id: string;
  token: string;
  platform: "ios" | "android" | "web";
  created_at: string;
};

/** Trending event — includes RSVP count. */
export type TrendingEvent = Event & { rsvp_count: number };

/** Favourite org — a followed vendor with their upcoming events. */
export type FavouriteOrg = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  upcoming_events: Event[];
};

/** Friend with events they're attending. */
export type FriendAttending = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  attending_events: Event[];
};

// ── Phase 11: Direct Messaging ──────────────────

// ── Direct Messaging ────────────────────────────

// ── Phase 12C: Live Location ────────────────────

export type UserLocation = {
  id: string;
  user_id: string;
  event_id: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  updated_at: string;
  profiles?: { full_name: string; avatar_url: string | null };
};

// ── Direct Messaging (continued) ────────────────

export type Conversation = {
  id: string;
  created_at: string;
  updated_at: string;
};

export type ConversationParticipant = {
  conversation_id: string;
  user_id: string;
  last_read_at: string;
};

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  body: string;
  created_at: string;
};

/** Conversation with preview info for inbox list */
export type ConversationPreview = {
  id: string;
  updated_at: string;
  /** pending = awaiting recipient Allow/Deny; active = open thread; rejected = denied */
  status: "pending" | "active" | "rejected";
  muted: boolean;
  other_user: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    deleted_at?: string | null;
    /** True when the other participant is an approved contributor (org ✦ badge). */
    is_contributor?: boolean;
  };
  last_message: {
    body: string;
    sender_id: string | null;
    created_at: string;
  } | null;
  unread_count: number;
};

// ── Phase 17: Indemnity Forms ───────────────────

export type IndemnityTemplate = {
  id: string;
  slug: string;
  title: string;
  body: string;
  version: number;
  applies_to: "events" | "places" | "both";
  required: boolean;
  created_at: string;
  updated_at: string;
};

export type IndemnitySignature = {
  id: string;
  template_id: string;
  user_id: string;
  event_id: string | null;
  place_id: string | null;
  full_name: string;
  agreed_at: string;
  ip_address: string | null;
  template_version: number;
  created_at: string;
};

// ── Contributor Dashboard (migration 100) ─────────────────────────────────

export type AccessRequestStatus = "pending" | "approved" | "denied";

export type ContributorAccessRequest = {
  id: string;
  contributor_id: string;
  admin_id: string;
  status: AccessRequestStatus;
  denial_reason: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
  viewing_started_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ActivityLog = {
  id: string;
  contributor_id: string;
  actor_id: string;
  actor_role: "contributor" | "admin" | "system" | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type BroadcastMessage = {
  id: string;
  contributor_id: string;
  entity_type: "event" | "place";
  entity_id: string;
  body: string;
  sent_by: string;
  deleted_at: string | null;
  created_at: string;
};

export type ContributorDraftType = "event" | "place" | "broadcast" | "other";

export type ContributorDraft = {
  id: string;
  contributor_id: string;
  draft_type: ContributorDraftType;
  title: string | null;
  body: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type TeamRole = "editor" | "viewer";
export type TeamMemberStatus = "active" | "removed";

export type TeamMembership = {
  id: string;
  contributor_id: string;
  member_id: string;
  role: TeamRole;
  status: TeamMemberStatus;
  created_at: string;
};

export type VolunteerStatus = "pending" | "approved" | "declined";

export type VolunteerApplication = {
  id: string;
  contributor_id: string;
  applicant_id: string;
  entity_type: "event" | "place";
  entity_id: string;
  message: string | null;
  status: VolunteerStatus;
  created_at: string;
};

export type ContributorKeyword = {
  id: string;
  contributor_id: string;
  keyword: string;
  created_at: string;
};

export type SpecialisedService = {
  id: string;
  contributor_id: string;
  place_id: string;
  service: string;
  created_at: string;
};

export type TaskStatus = "pending" | "in_progress" | "completed";

export type PlanningTask = {
  id: string;
  contributor_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  due_date: string | null;
  visible_to_team: boolean;
  completed_at: string | null;
  sort_order: number;
  linked_event_id: string | null;
  linked_place_id: string | null;
  created_at: string;
};

export type PlanningIdea = {
  id: string;
  contributor_id: string;
  title: string;
  description: string | null;
  tags: string[];
  visible_to_team: boolean;
  linked_event_id: string | null;
  linked_place_id: string | null;
  created_at: string;
};

export type AnalyticsMetric =
  | "views"
  | "rsvps"
  | "cancellations"
  | "follows"
  | "comments"
  | "reports"
  | "shares"
  | "convinces"
  | "broadcasts";

export type AnalyticsEntityType = "contributor" | "event" | "place";

export type ContributorAnalytics = {
  id: string;
  contributor_id: string;
  entity_type: AnalyticsEntityType;
  entity_id: string | null;
  date: string;
  metric: AnalyticsMetric;
  value: number;
};

export type SuggestionStatus = "open" | "in_review" | "actioned" | "declined";

export type Suggestion = {
  id: string;
  user_id: string | null;
  title: string;
  body: string;
  page_url: string | null;
  status: SuggestionStatus;
  admin_response: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
};

/** Period in days for analytics selectors */
export type AnalyticsPeriod = 7 | 14 | 30 | 60 | 90 | 180 | 365;

export const ANALYTICS_PERIOD_LABELS: Record<AnalyticsPeriod, string> = {
  7: "7d",
  14: "14d",
  30: "30d",
  60: "60d",
  90: "90d",
  180: "6m",
  365: "1y",
};

export type PredefinedService = string;

// ── Analytics source tables (Stage H follow-ups, migration 116) ──

/** Raw un-RSVP log feeding the `cancellations` metric. */
export type RsvpCancellation = {
  id: string;
  event_id: string;
  user_id: string;
  cancelled_at: string;
};

export type ShareEntityType = "event" | "place" | "contributor";

/** Raw share log feeding the `shares` metric. */
export type Share = {
  id: string;
  entity_type: ShareEntityType;
  entity_id: string;
  user_id: string | null;
  created_at: string;
};

/** Yearly nested analytics rollup exported to Citizens Vision. */
export type ContributorAnalyticsSnapshot = {
  id: string;
  contributor_id: string;
  period_label: string;
  period_start: string;
  period_end: string;
  payload: Record<string, unknown>;
  created_at: string;
};

// ── Search term analytics (Stage L, migration 117) ──

/** Row returned by the get_top_search_terms RPC. */
export type TopSearchTerm = {
  term: string;
  hits: number;
};

/** Row returned by the get_search_autocomplete RPC. */
export type SearchSuggestion = {
  suggestion: string;
  source: "keyword" | "popular";
};

export const PREDEFINED_SERVICES: PredefinedService[] = [
  "Youth ministry",
  "Women's ministry",
  "Men's ministry",
  "Children's church",
  "Counselling",
  "Food bank",
  "Homeless outreach",
  "Prison ministry",
  "Marriage enrichment",
  "Alpha course",
  "Bible study",
  "Prayer groups",
  "Worship team",
  "Community development",
  "Skills training",
  "Addiction recovery",
  "Grief support",
  "Language classes",
  "Tutoring",
  "Music",
];

export type ActivityEntry = {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  actor: { full_name: string | null; avatar_url: string | null } | null;
};
