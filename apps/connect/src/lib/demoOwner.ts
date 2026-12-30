/**
 * The no-login "Citizens Builder" Contributor (migration 215): every place and event it owns is a demo listing that shows how Connect works
 * (supabase/seeds/002_realistic_demo_pretoria.sql). The app shows them like any other; search engines are never told about them, so nobody
 * travels to one. The browser keeps the same id (ListingPages.DEMO_OWNER_ID); src/__tests__/lib/search/pages.test.ts holds the two equal.
 */
export const DEMO_OWNER_ID = "5e1f0000-b017-4de2-8c11-000000000001";

export const isDemoOwner = (contributorId: string | null | undefined): boolean => contributorId === DEMO_OWNER_ID;
