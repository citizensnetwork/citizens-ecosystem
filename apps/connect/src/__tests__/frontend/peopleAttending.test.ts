/**
 * People attending data helper (people-attending.jsx).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Api = {
  MAX: number;
  loadPeople: (
    sb: { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> } | null,
    eventId: string,
  ) => Promise<{ ok: boolean; people: { id: string; name: string; photo: string; handle: string }[] }>;
};

const EV = "0f8fad5b-d9cb-469f-a165-70867728950e";
let A: Api;

beforeAll(() => {
  const win = {
    CC_ROUTES: { isHandle: (v: string) => /^[a-z0-9_]{3,30}$/.test(v) },
    UI: { Avatar: () => null },
  };
  A = loadFrontend("people-attending.jsx", win).CCPeopleAttending as Api;
});

describe("CCPeopleAttending.loadPeople", () => {
  it("calls people_attending_event with p_event", async () => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const sb = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        return {
          data: [
            {
              id: "22222222-2222-4222-8222-000000000002",
              display_name: "Grace",
              avatar_url: "https://example.com/a.jpg",
              handle: "grace_walker",
            },
          ],
          error: null,
        };
      },
    };
    const r = await A.loadPeople(sb, EV);
    expect(calls).toEqual([{ fn: "people_attending_event", args: { p_event: EV } }]);
    expect(r.ok).toBe(true);
    expect(r.people).toEqual([
      {
        id: "22222222-2222-4222-8222-000000000002",
        name: "Grace",
        photo: "https://example.com/a.jpg",
        handle: "grace_walker",
      },
    ]);
  });

  it("returns empty on junk input or rpc failure", async () => {
    expect(await A.loadPeople(null, EV)).toEqual({ ok: false, people: [] });
    expect(await A.loadPeople({ rpc: async () => ({ data: null, error: { message: "x" } }) }, EV)).toEqual({
      ok: false,
      people: [],
    });
    expect(await A.loadPeople({ rpc: async () => ({ data: [], error: null }) }, "not-a-uuid")).toEqual({
      ok: false,
      people: [],
    });
  });
});
