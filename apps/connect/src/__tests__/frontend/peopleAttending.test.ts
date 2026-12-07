/**
 * People attending data helper (people-attending.jsx).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { loadFrontend } from "./support/loadFrontend";

type Person = { id: string; name: string; photo: string; handle: string };
type LoadResult = { ok: boolean; people: Person[]; hasMore: boolean; offset: number };

type Api = {
  MAX: number;
  COPY: { seeMore: string; showFewer: string };
  loadPeople: (
    sb: { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> } | null,
    eventId: string,
    offset?: number,
  ) => Promise<LoadResult>;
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
  it("calls people_attending_event with p_event and p_offset", async () => {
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
    expect(calls).toEqual([{ fn: "people_attending_event", args: { p_event: EV, p_offset: 0 } }]);
    expect(r.ok).toBe(true);
    expect(r.hasMore).toBe(false);
    expect(r.offset).toBe(0);
    expect(r.people).toEqual([
      {
        id: "22222222-2222-4222-8222-000000000002",
        name: "Grace",
        photo: "https://example.com/a.jpg",
        handle: "grace_walker",
      },
    ]);
  });

  it("passes a positive offset and marks hasMore when a full page returns", async () => {
    const page = Array.from({ length: A.MAX }, (_, i) => ({
      id: `22222222-2222-4222-8222-${String(i).padStart(12, "0")}`,
      display_name: `P${i}`,
      avatar_url: "",
      handle: "",
    }));
    const calls: Record<string, unknown>[] = [];
    const sb = {
      rpc: async (_fn: string, args: Record<string, unknown>) => {
        calls.push(args);
        return { data: page, error: null };
      },
    };
    const r = await A.loadPeople(sb, EV, 20);
    expect(calls).toEqual([{ p_event: EV, p_offset: 20 }]);
    expect(r.hasMore).toBe(true);
    expect(r.people).toHaveLength(A.MAX);
  });

  it("returns empty on junk input or rpc failure", async () => {
    expect(await A.loadPeople(null, EV)).toEqual({ ok: false, people: [], hasMore: false, offset: 0 });
    expect(await A.loadPeople({ rpc: async () => ({ data: null, error: { message: "x" } }) }, EV)).toEqual({
      ok: false,
      people: [],
      hasMore: false,
      offset: 0,
    });
    expect(await A.loadPeople({ rpc: async () => ({ data: [], error: null }) }, "not-a-uuid")).toEqual({
      ok: false,
      people: [],
      hasMore: false,
      offset: 0,
    });
  });

  it("exposes See more / Show fewer copy", () => {
    expect(A.COPY.seeMore).toBe("See more");
    expect(A.COPY.showFewer).toBe("Show fewer");
  });
});
