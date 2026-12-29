import type { Page, Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS } from "./fake-project";
import { TABLES } from "../../src/__tests__/frontend/support/tagBook";

/** The words of migration 234 in a fake project: the four lists as the migration fills them, what listings carry, and every change to it. */
export type Tagged = { words: Record<string, { part: string; key?: string; own?: string; off?: boolean }[]>; saved: Record<string, unknown>[] };

export async function tagWorld(page: Page, words: Tagged["words"] = {}): Promise<Tagged> {
  const world: Tagged = { words, saved: [] };
  const answer = (name: string, get: () => unknown, write?: (route: Route) => void) => page.route(new RegExp(`${FAKE_PROJECT.replace(/\./g, "\\.")}/rest/v1/${name}(\\?|$)`), (route: Route) => {
    const method = route.request().method();
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: FAKE_PROJECT_CORS });
    if (method !== "GET" && write) { write(route); return route.fulfill({ status: 201, headers: FAKE_PROJECT_CORS, json: [] }); }
    return route.fulfill({ headers: FAKE_PROJECT_CORS, json: get() });
  });
  for (const [name, rows] of Object.entries(TABLES)) await answer(name, () => rows);
  await answer("listing_tags", () => [], (route) => {
    const body = route.request().postData();
    const rows = body ? (JSON.parse(body) as Record<string, unknown> | Record<string, unknown>[]) : [];
    world.saved.push(...(Array.isArray(rows) ? rows : [rows]));
  });
  await page.route(`${FAKE_PROJECT}/rest/v1/rpc/listing_words`, (route: Route) => (route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: FAKE_PROJECT_CORS }) : route.fulfill({ headers: FAKE_PROJECT_CORS, json: world.words })));
  return world;
}
