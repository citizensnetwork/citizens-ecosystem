/**
 * Citizens Posts: what an organisation posts on Connect itself (founder, 2027-01-02), in its row (`src/frontend/app/citizens-posts.tsx`)
 * and opened (`src/frontend/app/posts-view.tsx`).
 *
 * What this pins down: https links only, never HTML; the cards are the socials' own, with the crown and an address on Connect; the opened
 * view holds that page's posts and nobody else's; its reactions, comments and share are about the post they stand under; the ring opens the
 * Moment and the name the page; it ends, with real events of that city or with nothing. Swiping through them is e2e/citizens-posts.spec.ts.
 */
import React from "react";
import * as ReactDOM from "react-dom";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { browserJs } from "./support/browserJs";
import { appStub, contributors, loadExplore, NOW, setApp, w, type AppStub } from "./support/exploreScreens";

type Post = { id: string; contributorId: string; title?: string; body?: string; date?: string; createdAt?: string; image?: string | null; media?: { url: string; alt?: string }[] };
type Api = {
  Row: React.ComponentType<Record<string, unknown>>; Host: React.ComponentType; open: (p: Post) => void; openLinked: (posts: Post[], owner: string, post: unknown) => void;
  listOf: (posts: Post[] | null, owner: string) => Post[]; picturesOf: (p: Post) => { url: string; alt: string }[]; postedAt: (p: Post) => string; linkify: (text: string) => React.ReactNode[];
};
const U = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const PIC = "https://pics.test/a.jpg";
const post = (n: number, over: Partial<Post> = {}): Post => ({ id: U(n), contributorId: "c-church", title: `Post ${n}`, body: `The words of post ${n}.`, date: `2026-12-2${n}`, createdAt: `2026-12-2${n}T08:00:00Z`, image: "", media: [], ...over });
let C: Api;
let app: AppStub;
/** Every read and write, and what the comments answer. */
let asked: unknown[][] = [];
let talk = 0;
function database() {
  const from = (table: string) => {
    const said: unknown[] = [table];
    const chain: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => { asked.push(said); return Promise.resolve({ data: [], count: table === "content_comments" ? talk : null, error: null }).then(ok); } };
    for (const m of ["select", "eq", "order", "limit", "maybeSingle", "insert", "delete", "update"]) chain[m] = (...a: unknown[]) => { said.push([m, ...a]); return chain; };
    return chain;
  };
  w.CC_SUPABASE = { from };
}
const use = (posts: Post[], over: Record<string, unknown> = {}) => { app = appStub({ newsPosts: posts, nav: { page: "explore", params: {} }, ...over }); setApp(app); };
const start = async (p: Post) => { render(React.createElement(C.Host)); await act(async () => { C.open(p); }); return screen.getByRole("dialog", { name: /^Posts from/ }); };

beforeAll(() => {
  loadExplore();
  for (const f of ["social-view.tsx", "posts-view.tsx"]) new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(process.cwd(), "src/frontend/app/" + f), "utf8")))(window, React, ReactDOM, document);
  C = w.CitizensPosts as Api;
});
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  asked = []; talk = 0;
  database();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); vi.useRealTimers(); delete w.CC_SUPABASE; });

describe("how a post is read", () => {
  const textOf = (parts: React.ReactNode[]) => render(React.createElement("p", null, parts)).container.textContent;

  it("turns a bare https address into a link, leaves the full stop outside it, and everything else as plain text", () => {
    const { container } = render(React.createElement("p", null, C.linkify("See https://example.org/line-up. And https://example.org/b, today.")));
    const links = [...container.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://example.org/line-up", "https://example.org/b"]);
    expect(links.every((a) => a.target === "_blank" && a.rel === "noopener noreferrer")).toBe(true);
    expect(container.textContent).toBe("See https://example.org/line-up. And https://example.org/b, today.");
    cleanup();
    for (const plain of ["javascript:alert(1) and http://insecure.example and **bold** <b>x</b>", "", "A\n\nB"]) {
      expect(C.linkify(plain).every((p) => typeof p === "string")).toBe(true);
      expect(textOf(C.linkify(plain))).toBe(plain);
    }
  });

  it("keeps to one organisation's posts, newest first", () => {
    const list = [post(1), post(3), post(2, { contributorId: "c-cafe" }), post(2)];
    expect(C.listOf(list, "c-church").map((p) => p.title)).toEqual(["Post 3", "Post 2", "Post 1"]);
    expect(C.listOf(list, "")).toEqual([]);
    expect(C.listOf(null, "c-church")).toEqual([]);
  });

  it("shows every picture it has, and only from a safe address", () => {
    expect(C.picturesOf(post(1, { image: PIC }))).toEqual([{ url: PIC, alt: "" }]);
    expect(C.picturesOf(post(1, { image: PIC, media: [{ url: PIC, alt: "The choir" }, { url: "javascript:alert(1)" }, { url: PIC + "?2" }] })).map((p) => p.url)).toEqual([PIC, PIC + "?2"]);
    expect(C.picturesOf(post(1))).toEqual([]);
  });

  it("is dated by the day the organisation chose; the hour counts only on that day", () => {
    expect(C.postedAt(post(1))).toBe("2026-12-21T08:00:00Z");
    for (const date of ["2026-10-06", "2026-12-20"]) expect(C.postedAt(post(1, { date }))).toBe(date);
    expect(C.postedAt(post(1, { date: "" }))).toBe("2026-12-21T08:00:00Z");
    expect(C.postedAt(post(1, { createdAt: "" }))).toBe("2026-12-21");
  });
});

describe("the row", () => {
  const row = (posts: Post[]) => render(React.createElement(C.Row, { posts, owner: contributors[0], title: "Citizens Posts", id: "x", begin: true })).container;

  it("has the socials' cards, each with the crown and its own address on Connect", () => {
    const c = row([post(2), post(1, { image: PIC })]);
    expect(within(c).getByRole("button", { name: "Citizens Posts" }).getAttribute("aria-expanded")).toBe("true");
    const cards = [...c.querySelectorAll<HTMLAnchorElement>("a.so-card")];
    expect(cards.map((a) => a.getAttribute("href"))).toEqual([`/c/hillside/posts/${U(2)}`, `/c/hillside/posts/${U(1)}`]);
    expect(cards.every((a) => !!a.querySelector(".so-crown") && !a.querySelector(".so-play"))).toBe(true);
    expect(cards[0].querySelector(".so-words")!.textContent).toBe("The words of post 2.");
    expect(cards[0].textContent).toContain("Post 2");
    expect(cards[1].querySelector("img[src='" + PIC + "']")).not.toBeNull();
    expect(within(c).getByRole("link", { name: /Post 2.*Citizens/ })).toBeTruthy();
  });

  it("opens one with a plain press; sample data, which has no address, opens too", async () => {
    use([post(1)]);
    const sample = post(1, { id: "n1" });
    row([sample]);
    use([sample]);
    render(React.createElement(C.Host));
    const card = document.querySelector<HTMLElement>(".so-card")!;
    expect(card.tagName).toBe("BUTTON");
    await act(async () => { fireEvent.click(card); });
    const d = screen.getByRole("dialog", { name: "Posts from Hillside Church" });
    expect(d.querySelector(".cz-react, [data-act='talk']")).toBeNull();      // nothing in the database to react to
  });
});

describe("opened", () => {
  it("holds that page's posts and nobody else's, one of them on screen", async () => {
    use([post(1), post(2), post(3), post(4, { contributorId: "c-cafe" })]);
    const d = await start(post(2));
    expect([...d.querySelectorAll(".cz-post h2")].map((x) => x.textContent)).toEqual(["Post 3", "Post 2", "Post 1"]);
    expect(d.querySelectorAll(".cz-post[data-on]")).toHaveLength(1);
    expect(d.querySelector(".cz-who")!.textContent).toBe("Hillside ChurchCitizens, 4 days ago");
    expect(document.activeElement).toBe(within(d).getByRole("button", { name: "Close" }));
  });

  it("asks for reactions and comments only around the one on screen, about that post", async () => {
    talk = 2;
    use([1, 2, 3, 4, 5].map((n) => post(n)));
    const d = await start(post(5));
    const counted = asked.filter((a) => a[0] === "content_comments");
    expect(counted).toHaveLength(2);
    expect(counted[0]).toContainEqual(["eq", "target_type", "news_post"]);
    expect(counted[0]).toContainEqual(["eq", "target_id", U(5)]);
    const first = d.querySelector<HTMLElement>(`[data-post='${U(5)}']`)!;
    expect(within(first).getAllByRole("button", { name: /^(Amen|Love|Celebrate|Praise|Fire|.*)$/ }).filter((b) => b.dataset.engage === "react")).toHaveLength(5);
    expect(within(first).getByRole("button", { name: "2 comments" })).toBeTruthy();
    expect(d.querySelector(`[data-post='${U(1)}'] [data-engage='react']`)).toBeNull();
  });

  it("opens the comments of its post over it; Escape closes those first", async () => {
    use([post(1), post(2)]);
    const d = await start(post(2));
    const talkOf = within(d.querySelector<HTMLElement>(`[data-post='${U(2)}']`)!).getByRole("button", { name: "Comment" });
    talkOf.focus();
    await act(async () => { fireEvent.click(talkOf); });
    const panel = screen.getByRole("dialog", { name: "Comments" });
    expect(asked.some((a) => a[0] === "content_comments" && JSON.stringify(a).includes(U(2)) && JSON.stringify(a).includes("author_name"))).toBe(true);
    await act(async () => { fireEvent.keyDown(panel, { key: "Escape" }); });
    expect(screen.queryByRole("dialog", { name: "Comments" })).toBeNull();
    expect(document.activeElement).toBe(talkOf);
    await act(async () => { fireEvent.keyDown(talkOf, { key: "Escape" }); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shares the post's own link", async () => {
    use([post(1), post(2)]);
    const d = await start(post(1));
    fireEvent.click(within(d.querySelector<HTMLElement>(`[data-post='${U(1)}']`)!).getByRole("button", { name: "Share" }));
    expect(app.shareLink).toHaveBeenCalledWith({ page: "profile", params: { id: "c-church", post: U(1) } });
  });

  it("leads to their page from their name, and from their picture when no Moment is up", async () => {
    use([post(1)]);
    const d = await start(post(1));
    expect(within(d).getAllByRole("button", { name: "Open the page of Hillside Church" })).toHaveLength(2);
    await act(async () => { fireEvent.click(d.querySelector(".cz-who")!); });
    expect(app.go).toHaveBeenCalledWith("profile", { id: "c-church" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("only closes when their page is what is under it", async () => {
    use([post(1)], { nav: { page: "profile", params: { id: "c-church" } } });
    const d = await start(post(1));
    await act(async () => { fireEvent.click(d.querySelector(".cz-who")!); });
    expect(app.go).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("wears the ring of a Moment, and a press on the picture plays it", async () => {
    use([post(1)], { contributors: [{ ...contributors[0], moment: "new" }] });
    const d = await start(post(1));
    expect(d.querySelector(".ex-portrait")!.getAttribute("data-ring")).toBe("new");
    fireEvent.click(within(d).getByRole("button", { name: "See the moment from Hillside Church" }));
    expect((w.MomentView as { face: ReturnType<typeof vi.fn> }).face).toHaveBeenCalledWith("contributor", "c-church", "c-church");
  });

  it("shows several pictures sideways, and the words of a post without one large", async () => {
    use([post(1, { media: [{ url: PIC, alt: "The choir" }, { url: PIC + "?2" }] }), post(2, { body: "Short." })]);
    const d = await start(post(2));
    expect([...d.querySelectorAll(".cz-post")].map((x) => x.getAttribute("data-look"))).toEqual(["words", "post"]);
    expect(d.querySelector(".so-text")!.getAttribute("data-size")).toBe("large");
    expect(screen.getByRole("group", { name: "2 pictures" }).querySelector("img")!.alt).toBe("The choir");
  });

  it("ends with what is really coming up in that city, and leads there", async () => {
    use([post(1)]);
    const d = await start(post(1));
    const end = within(d).getByRole("region", { name: "Coming up near Pretoria" });
    expect(end.textContent).toContain("That\u2019s everything from Hillside Church");
    expect([...end.querySelectorAll(".ex-ln b")].map((x) => x.textContent)).toEqual(["Carols in the park", "Saturday run", "Saturday run"]);      // never the cancelled one or Cape Town's
    await act(async () => { fireEvent.click(end.querySelector(".ex-ln")!); });
    expect(app.go).toHaveBeenCalledWith("event", { id: "e-today" });
  });

  it("just ends where nothing is coming up", async () => {
    use([post(1)], { events: [] });
    const d = await start(post(1));
    expect(d.querySelector(".cz-end")).toBeNull();
  });

  it("closes when the last of its posts is taken down", async () => {
    use([post(1)]);
    const { rerender } = render(React.createElement(C.Host));
    await act(async () => { C.open(post(1)); });
    use([]);
    await act(async () => { rerender(React.createElement(C.Host, { key: "same" } as object)); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a link to one", () => {
  it("opens it once it is here, once, and only if it is theirs", async () => {
    use([post(1), post(2, { contributorId: "c-cafe" })]);
    render(React.createElement(C.Host));
    const link = async (id: unknown, posts = app.newsPosts as Post[]) => { await act(async () => { C.openLinked(posts, "c-church", id); }); return !!screen.queryByRole("dialog"); };
    expect(await link(undefined)).toBe(false);
    expect(await link(U(2))).toBe(false);
    expect(await link(U(1), [])).toBe(false);      // not read yet
    expect(await link(U(1))).toBe(true);
    await act(async () => { fireEvent.click(document.querySelector("[data-back]")!); });
    expect(await link(U(1))).toBe(false);      // Back to the page later
  });
});
