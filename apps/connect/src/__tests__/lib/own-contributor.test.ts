import { describe, it, expect } from "vitest";
import { contributorOwnerIds, ownContributor, ownContributors } from "@/lib/contributors/own";

/** Which organisation is this person acting for (migration 229)? This helper is the authorisation in front of every service-role write to `contributors`. */
const ANN = "66666666-6666-4666-8666-666666666666";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const WAITING = "33333333-3333-4333-8333-333333333333";
const GONE = "44444444-4444-4444-8444-444444444444";
const NOT_HERS = "55555555-5555-4555-8555-555555555555";

const org = (id: string, over = {}) => ({ id, contributor_slug: null, contributor_status: "approved", contributor_hidden: false, deleted_at: null, ...over });
function client(answer: { data: unknown; error: unknown }) {
  const filters: [string, unknown][] = [];
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "order"]) chain[op] = () => chain;
  chain.eq = (c: string, v: unknown) => { filters.push([c, v]); return chain; };
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve(answer).then(res);
  return { filters, sb: { from: () => chain } as unknown as Parameters<typeof ownContributors>[0] };
}
const seats = () => client({
  data: [
    { contributor: org(GONE, { deleted_at: "2026-01-01T00:00:00Z" }) }, { contributor: org(WAITING, { contributor_status: "pending" }) },
    { contributor: org(A) }, { contributor: org(B, { contributor_hidden: true }) }, { contributor: null },
  ],
  error: null,
});
const req = (id?: string) => new Request("http://localhost/", { headers: id ? { "x-contributor-id": id } : {} });

describe("ownContributor", () => {
  it("asks for this person's active owner seats only", async () => {
    const { sb, filters } = seats();
    expect((await ownContributors(sb, ANN)).map((c) => c.id)).toEqual([WAITING, A, B]);
    expect(filters).toEqual([["member_id", ANN], ["role", "owner"], ["status", "active"]]);
  });

  it("is the one the app names, and the first approved one when it names none", async () => {
    expect((await ownContributor(req(), seats().sb, ANN))?.id).toBe(A);
    expect((await ownContributor(req(B), seats().sb, ANN))?.id).toBe(B);
    expect((await ownContributor(req(B.toUpperCase()), seats().sb, ANN))?.id).toBe(B);
  });

  it("is nothing for one she does not own, a removed one, a waiting one or a bad id: never another one instead", async () => {
    for (const id of [NOT_HERS, GONE, WAITING, "x", `${A},${B}`]) expect(await ownContributor(req(id), seats().sb, ANN), id).toBeNull();
  });

  it("includes a waiting one only when the caller asks for any status", async () => {
    expect((await ownContributor(req(WAITING), seats().sb, ANN, { anyStatus: true }))?.id).toBe(WAITING);
  });

  it("a failed read owns nothing", async () => {
    expect(await ownContributor(req(A), client({ data: null, error: { message: "boom" } }).sb, ANN)).toBeNull();
  });

  it("contributorOwnerIds lists the people to tell", async () => {
    const { sb, filters } = client({ data: [{ member_id: ANN }], error: null });
    expect(await contributorOwnerIds(sb as never, A)).toEqual([ANN]);
    expect(filters).toEqual([["contributor_id", A], ["role", "owner"], ["status", "active"]]);
  });
});
