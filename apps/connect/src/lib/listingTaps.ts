/**
 * The closed lists behind a listing's tap counts (migrations 225 and 226, public.listing_taps). The database checks the same lists, so
 * a value that is not here is refused twice. The app reads its own copy from src/frontend/app/taps.jsx; listingTaps.test.ts
 * keeps the two the same.
 */
export const TAP_ENTITIES = ["contributor", "event", "place"] as const;
export const TAP_KINDS = ["open", "directions", "website", "email", "social", "updates"] as const;

export type TapEntity = (typeof TAP_ENTITIES)[number];
export type TapKind = (typeof TAP_KINDS)[number];

/** A social platform's key: lower-case letters only, as the database's check has it. */
export const PLATFORM_RE = /^[a-z]{1,20}$/;

export type Tap = { entity_type: TapEntity; entity_id: string; kind: TapKind; platform: string };
