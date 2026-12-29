import type { Page, Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS } from "./fake-project";
import { HOLIDAYS, LINES } from "../../src/__tests__/frontend/support/lineBook";

/** Migration 236 in a fake project: the lists as the migration fills them, what a listing says, and every save of it. */
export type Lined = {
  lines: { line: string; words?: string; picks?: string[]; times?: { n: string; d: number; t: string; e?: string }[] }[];
  closed: { place_id: string; day: string }[];
  list: { skipped: string[]; checked: Record<string, string> } | null;
  about: Record<string, unknown> | null; offers: { id: string; service: string }[]; services: Record<string, unknown>[];
  saved: Record<string, unknown>[];
};
export async function lineWorld(page: Page, patch: Partial<Lined> = {}): Promise<Lined> {
  const world: Lined = { lines: [], closed: [], list: null, about: null, offers: [], services: [], saved: [], ...patch };
  const reply = (route: Route, json: unknown, status = 200) => route.fulfill({ status, headers: FAKE_PROJECT_CORS, json });
  const at = (path: string, answer: (route: Route) => unknown) => page.route((url) => url.origin + url.pathname === `${FAKE_PROJECT}/rest/v1/${path}`, (route: Route) => (route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: FAKE_PROJECT_CORS }) : answer(route)));
  const one = (route: Route) => (route.request().headers().accept ?? "").includes("vnd.pgrst.object");
  const body = (route: Route) => (route.request().postData() ? route.request().postDataJSON() as Record<string, unknown> : {});
  const idOf = (route: Route) => new URL(route.request().url()).searchParams.get("id")?.replace(/^eq\./, "") ?? "";
  for (const [name, rows] of Object.entries(LINES)) await at(name, (r) => reply(r, rows));
  await at("public_holidays", (r) => reply(r, HOLIDAYS));
  const kinds = LINES.listing_line_kinds;
  await at("listing_lines", (r) => reply(r, world.lines.map((l) => ({ words: "", picks: [], times: [], ...l, kind: kinds.find((k) => k.key === l.line) ?? null }))));
  await at("place_closed_days", (r) => reply(r, world.closed));
  await at("listing_checklists", (r) => reply(r, one(r) ? world.list : world.list ? [world.list] : []));
  await at("rpc/save_listing_lines", (r) => { world.saved.push(body(r)); return reply(r, null); });
  await at("listing_about", (r) => {
    if (r.request().method() === "GET") return reply(r, one(r) ? world.about : world.about ? [world.about] : []);
    world.about = { id: "c0000000-0000-4000-8000-000000000001", ...world.about, ...body(r) };
    return reply(r, null, 201);
  });
  await at("specialised_services", (r) => reply(r, world.offers));
  await page.route(/\/api\/contributor\/[^/]+\/places\/[^/]+\/services/, (route: Route) => {
    if (route.request().method() === "DELETE") { const id = new URL(route.request().url()).searchParams.get("id"); world.offers = world.offers.filter((o) => o.id !== id); return route.fulfill({ json: { success: true } }); }
    const row = { id: `d0000000-0000-4000-8000-00000000000${world.offers.length + 1}`, service: String(body(route).service) };
    world.offers.push(row);
    return route.fulfill({ status: 201, json: row });
  });
  await at("offered_services", (r) => {
    const method = r.request().method();
    if (method === "POST") world.services.push({ id: `90000000-0000-4000-8000-00000000000${world.services.length + 1}`, ...body(r) });
    if (method === "PATCH") world.services.filter((s) => s.id === idOf(r)).forEach((s) => Object.assign(s, body(r)));
    if (method === "DELETE") world.services = world.services.filter((s) => s.id !== idOf(r));
    return reply(r, method === "GET" ? world.services : null, method === "POST" ? 201 : 200);
  });
  return world;
}
