import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// POST /api/contributor/[handle]/volunteers: apply to join a team, and review it. The database's row-level security is the
// wall (migration 217); these tests pin what the route asks of it and how it answers.

const ME = "11111111-1111-4111-8111-111111111111";
const ORG = "22222222-2222-4222-8222-222222222222";
const OWNER = "66666666-6666-4666-8666-666666666666";
const APP = "33333333-3333-4333-8333-333333333333";
const APPLICANT = "44444444-4444-4444-8444-444444444444";
const EVENT = "55555555-5555-4555-8555-555555555555";

type Reply = { data: unknown; error: unknown };
type Op = { table: string; op: string; payload?: unknown; filters: Record<string, unknown>; opts?: unknown };
let ops: Op[];
let replies: Record<string, Reply>;
let notifications: unknown[];
let user: { id: string } | null;
let access: { hasAccess: boolean; contributorId: string; teamRole: string };
const rateOk = { success: true, resetMs: 0 };

function from(table: string) {
  const call: Op = { table, op: "select", payload: undefined, filters: {} };
  const chain: Record<string, unknown> = {};
  const key = () => `${table}.${call.op}`;
  const done = () => {
    ops.push(call);
    return Promise.resolve(replies[key()] ?? { data: null, error: null });
  };
  chain.select = () => chain;
  chain.insert = (p: unknown) => { call.op = "insert"; call.payload = p; return chain; };
  chain.update = (p: unknown) => { call.op = "update"; call.payload = p; return chain; };
  chain.upsert = (p: unknown, o: unknown) => { call.op = "upsert"; call.payload = p; call.opts = o; return chain; };
  chain.eq = (k: string, v: unknown) => { call.filters[k] = v; return chain; };
  chain.in = (k: string, v: unknown) => { call.filters[k] = v; return chain; };
  chain.maybeSingle = done;
  chain.single = done;
  chain.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => done().then(res, rej);
  return chain;
}

const own = await vi.hoisted(async () => (await import("../../helpers/own-contributor")).mockOwn());
vi.mock("@/lib/contributors/own", () => own.module);
vi.mock("@/lib/supabase/route", () => ({
  getRouteAuth: vi.fn(async () => ({ supabase: { from }, user })),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => ({ insert: async (n: unknown) => { notifications.push(...[n].flat()); return { error: null }; } }) }),
}));
vi.mock("@/lib/dashboard/access", () => ({ checkDashboardAccess: vi.fn(async () => access) }));
vi.mock("@/lib/dashboard/permissions", () => ({ canAdministerListing: () => true }));
vi.mock("@/lib/dashboard/activity", () => ({ recordContributorMutation: vi.fn(async () => undefined) }));
vi.mock("@/lib/rate-limit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit");
  return { ...actual, checkRateLimit: vi.fn(async () => rateOk) };
});

const { POST } = await import("@/app/api/contributor/[handle]/volunteers/route");

const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/contributor/helpers/volunteers", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve({ handle: "helpers" }) },
  );

beforeEach(() => {
  ops = [];
  notifications = [];
  user = { id: ME };
  access = { hasAccess: true, contributorId: ORG, teamRole: "owner" };
  own.contributorOwnerIds.mockResolvedValue([OWNER]);
  replies = {
    "contributors.select": { data: { id: ORG }, error: null },
    "team_memberships.select": { data: null, error: null },
    "volunteer_applications.insert": { data: { id: APP }, error: null },
  };
});

describe("apply to join a team", () => {
  it("sends a pending team application for the Contributor and tells them", async () => {
    const res = await post({ action: "apply", entity_type: "team", entity_id: ORG, message: "I can  cook\u0007 for \u202Eall" });
    expect(res.status).toBe(201);
    const insert = ops.find((o) => o.table === "volunteer_applications" && o.op === "insert")!;
    expect(insert.payload).toEqual({
      applicant_id: ME,
      contributor_id: ORG,
      entity_type: "team",
      entity_id: ORG,
      message: "I can  cook  for all",
      status: "pending",
    });
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({ user_id: OWNER, type: "volunteer_application", title: "New request to join your team" });
  });

  it("only looks for an approved Contributor", async () => {
    await post({ action: "apply", entity_type: "team", entity_id: ORG });
    const lookup = ops.find((o) => o.table === "contributors")!;
    expect(lookup.filters).toMatchObject({ id: ORG, contributor_status: "approved" });
  });

  it("refuses a missing Contributor and a bad id, without inserting", async () => {
    expect((await post({ action: "apply", entity_type: "team", entity_id: "nope" })).status).toBe(400);
    replies["contributors.select"] = { data: null, error: null };
    expect((await post({ action: "apply", entity_type: "team", entity_id: ORG })).status).toBe(404);
    expect((await post({ action: "apply", entity_type: "club", entity_id: ORG })).status).toBe(400);
    expect(ops.some((o) => o.op === "insert")).toBe(false);
  });

  it("answers 409 for someone already on (or invited to) the team, and for a second application", async () => {
    replies["team_memberships.select"] = { data: { id: "m1" }, error: null };
    const onTeam = await post({ action: "apply", entity_type: "team", entity_id: ORG });
    expect(onTeam.status).toBe(409);
    expect((await onTeam.json()).error).toMatch(/already part/i);
    expect(ops.some((o) => o.op === "insert")).toBe(false);

    replies["team_memberships.select"] = { data: null, error: null };
    replies["volunteer_applications.insert"] = { data: null, error: { code: "23505" } };
    expect((await post({ action: "apply", entity_type: "team", entity_id: ORG })).status).toBe(409);
  });

  it("answers 403 when the database refuses the row, and sends no notification", async () => {
    replies["events.select"] = { data: { contributor_id: ORG }, error: null };
    replies["volunteer_applications.insert"] = { data: null, error: { code: "42501" } };
    const res = await post({ action: "apply", entity_type: "event", entity_id: EVENT });
    expect(res.status).toBe(403);
    expect(notifications).toHaveLength(0);
  });

  it("still works for an event: the host comes from the event", async () => {
    replies["events.select"] = { data: { contributor_id: ORG }, error: null };
    const res = await post({ action: "apply", entity_type: "event", entity_id: EVENT });
    expect(res.status).toBe(201);
    const insert = ops.find((o) => o.op === "insert")!;
    expect(insert.payload).toMatchObject({ contributor_id: ORG, entity_type: "event", entity_id: EVENT, status: "pending" });
    expect(notifications[0]).toMatchObject({ body: "Someone has applied to volunteer at one of your events." });
  });

  it("needs a signed-in person", async () => {
    user = null;
    expect((await post({ action: "apply", entity_type: "team", entity_id: ORG })).status).toBe(401);
  });
});

describe("review a team application", () => {
  beforeEach(() => {
    replies["volunteer_applications.select"] = { data: { id: APP, applicant_id: APPLICANT, entity_type: "team" }, error: null };
    replies["volunteer_applications.update"] = { data: null, error: null };
    replies["team_memberships.select"] = { data: null, error: null };
    replies["team_memberships.upsert"] = { data: null, error: null };
  });

  it("invites the person when the Contributor approves, and says so", async () => {
    user = { id: OWNER };
    const res = await post({ action: "update_status", application_id: APP, status: "approved" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, invited: true });
    const invite = ops.find((o) => o.table === "team_memberships" && o.op === "upsert")!;
    expect(invite.payload).toMatchObject({ contributor_id: ORG, member_id: APPLICANT, role: "viewer", status: "pending", invited_by: OWNER });
    expect(invite.opts).toEqual({ onConflict: "contributor_id,member_id" });
    expect(notifications[0]).toMatchObject({
      user_id: APPLICANT,
      body: "Your request to join the team was approved. Accept the invitation to join.",
      data: { url: "/account/team-invites" },
    });
  });

  it("only approves, with no invite, when a team editor (not the Contributor) reviews", async () => {
    user = { id: ME };
    access.teamRole = "editor";
    const res = await post({ action: "update_status", application_id: APP, status: "approved" });
    expect(await res.json()).toEqual({ ok: true, invited: false });
    expect(ops.some((o) => o.table === "team_memberships" && o.op === "upsert")).toBe(false);
    expect(notifications[0]).toMatchObject({ body: "Your request to join the team was approved." });
  });

  it("does not invite when the person is already on the team or invited", async () => {
    user = { id: OWNER };
    replies["team_memberships.select"] = { data: { id: "m1", status: "active" }, error: null };
    const res = await post({ action: "update_status", application_id: APP, status: "approved" });
    expect((await res.json()).invited).toBe(false);
    expect(ops.some((o) => o.op === "upsert")).toBe(false);
  });

  it("declines without inviting, with its own words", async () => {
    user = { id: OWNER };
    await post({ action: "update_status", application_id: APP, status: "declined" });
    expect(ops.some((o) => o.op === "upsert")).toBe(false);
    expect(notifications[0]).toMatchObject({ body: "Your request to join the team was not accepted this time." });
  });

  it("answers 409 when the database says the application can no longer change", async () => {
    replies["volunteer_applications.update"] = { data: null, error: { code: "42501" } };
    const res = await post({ action: "update_status", application_id: APP, status: "approved" });
    expect(res.status).toBe(409);
    expect(notifications).toHaveLength(0);
  });
});
