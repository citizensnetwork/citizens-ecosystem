import { describe, it, expect } from "vitest";
import { POST_COLUMNS, POST_COLUMNS_ALL, POST_COLUMNS_EXPLORE, missingExploreColumn, missingWordsColumn, publicAccount, readPosts, type AccountRow, type PostRow } from "@/lib/social/accounts";

/** The owner's choice of which items show in the Explore pull-up (migration 213). */
const A = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
type Reply = { data: unknown; error: { code?: string; message?: string } | null };

function client(replies: Reply[]) {
  const asked: string[] = [];
  const from = (table: string) => {
    expect(table).toBe("contributor_social_posts");
    return {
      select: (columns: string) => {
        asked.push(columns);
        const reply = replies.shift() as Reply;
        return { eq: (col: string, v: string) => { expect([col, v]).toEqual(["contributor_id", A]); return { limit: (n: number) => { expect(n).toBe(48); return Promise.resolve(reply); } }; } };
      },
    };
  };
  return { asked, db: { from } as unknown as Parameters<typeof readPosts>[0] };
}

describe("missingExploreColumn", () => {
  it("is true only for a missing show_in_explore column", () => {
    expect(missingExploreColumn({ code: "42703", message: 'column "show_in_explore" does not exist' })).toBe(true);
    expect(missingExploreColumn({ code: "PGRST204", message: "Could not find the 'show_in_explore' column of 'contributor_social_posts' in the schema cache" })).toBe(true);
    expect(missingExploreColumn({ code: "42703", message: 'column "other" does not exist' })).toBe(false);
    expect(missingExploreColumn({ code: "42501", message: "permission denied for show_in_explore" })).toBe(false);
    expect(missingExploreColumn(null)).toBe(false);
  });
});

describe("readPosts", () => {
  it("asks for the choice first and keeps the rows", async () => {
    const { asked, db } = client([{ data: [{ external_id: "x", show_in_explore: false }], error: null }]);
    const res = await readPosts(db, A, 48);
    expect(asked).toEqual([POST_COLUMNS_ALL]);
    expect(res.data).toEqual([{ external_id: "x", show_in_explore: false }]);
  });

  it("asks again without the column when the database does not have it yet", async () => {
    const { asked, db } = client([
      { data: null, error: { code: "42703", message: 'column "body" does not exist' } },
      { data: null, error: { code: "42703", message: 'column "show_in_explore" does not exist' } },
      { data: [{ external_id: "x" }], error: null },
    ]);
    const res = await readPosts(db, A, 48);
    expect(asked).toEqual([POST_COLUMNS_ALL, POST_COLUMNS_EXPLORE, POST_COLUMNS]);
    expect(res).toEqual({ data: [{ external_id: "x" }], error: null });
  });

  it("does not retry for any other failure", async () => {
    const { asked, db } = client([{ data: null, error: { code: "XX000", message: "down" } }]);
    const res = await readPosts(db, A, 48);
    expect(asked).toHaveLength(1);
    expect(res.error).toEqual({ code: "XX000", message: "down" });
  });
});

describe("missingWordsColumn (migration 239)", () => {
  it("is true only for one of its three columns", () => {
    expect(missingWordsColumn({ code: "42703", message: "column contributor_social_posts.body does not exist" })).toBe(true);
    expect(missingWordsColumn({ code: "PGRST204", message: "Could not find the 'video_url' column of 'contributor_social_posts' in the schema cache" })).toBe(true);
    expect(missingWordsColumn({ code: "42703", message: 'column "show_in_explore" does not exist' })).toBe(false);
    expect(missingWordsColumn({ code: "23514", message: "violates check constraint contributor_social_posts_body_check" })).toBe(false);
    expect(missingWordsColumn(null)).toBe(false);
  });
});

describe("publicAccount", () => {
  const account = { id: "acc", platform: "youtube", display_name: "Org", handle: null, profile_url: "https://www.youtube.com/@o", verified: false } as AccountRow;
  const post = (extra: Partial<PostRow>): PostRow => ({ account_id: "acc", external_id: "i", kind: "video", title: "T", url: "https://www.youtube.com/watch?v=i", thumbnail_url: null, published_at: null, starts_at: null, ...extra });

  it("says in_explore only when the row carries the choice", () => {
    const items = publicAccount(account, [post({ external_id: "a", show_in_explore: false }), post({ external_id: "b", show_in_explore: true }), post({ external_id: "c" })], "youtube")!.items;
    expect(items.map((i) => ("in_explore" in i ? i.in_explore : "absent"))).toEqual([false, true, "absent"]);
  });

  it("carries the words, the pictures and the video's file only where there are any", () => {
    const [full, bare] = publicAccount(account, [post({ body: "One\n\ntwo", pictures: ["https://a.fbcdn.net/1", "https://a.fbcdn.net/2"], video_url: "https://a.fbcdn.net/v" }), post({ body: null, pictures: null, video_url: null })], "youtube")!.items;
    expect(full).toMatchObject({ text: "One\n\ntwo", pictures: ["https://a.fbcdn.net/1", "https://a.fbcdn.net/2"], video: "https://a.fbcdn.net/v" });
    for (const k of ["text", "pictures", "video"]) expect(k in bare).toBe(false);
  });
});
