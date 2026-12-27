/**
 * Kingdom Projects explains itself as "Suggest a need" (founder, 2026-11-04: the feature the website conversation
 * called "Suggest a Need" IS this one). What the screen says has to be what the database does, so the explainer's
 * claims are checked against migration 132 as well as rendered.
 */
import React from "react";
import ReactDOM from "react-dom";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { citizensWorld } from "./support/loadFrontend";
import { browserJs } from "./support/browserJs";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "ReactDOM", "document", browserJs(read("src/frontend/app/" + file)))(window, React, ReactDOM, document);
const h = React.createElement;

const submitIdea = vi.fn();
const toggleIdeaVote = vi.fn();
const confirmIdea = vi.fn();
const scheduleKingdomProject = vi.fn();
const go = vi.fn();
const toast = vi.fn();
let Page: React.ComponentType;

function app(ideas: unknown[] = [], extra: Record<string, unknown> = {}) {
  (window as unknown as Record<string, unknown>).useApp = () => ({
    authed: true,
    isAdmin: false,
    realUser: null,
    events: [],
    contributors: [],
    connected: new Set(),
    nav: { page: "community", params: {} },
    ideas,
    submitIdea,
    toggleIdeaVote,
    confirmIdea,
    scheduleKingdomProject,
    go,
    toast,
    showSignIn: vi.fn(),
    shareLink: vi.fn(),
    ...extra,
  });
}
const need = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: "Need " + id,
  description: "What it looks like",
  category: "",
  votes: 2,
  threshold: 20,
  status: "voting",
  votedByMe: false,
  tierLabel: "Small Volunteer",
  authorName: "Grace",
  projectLeadId: null,
  associatedEventId: null,
  ...extra,
});

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  w.WORLD = citizensWorld;
  w.Icon = ({ name }: { name: string }) => h("svg", { "data-icon": name });
  w.useBackGuard = () => {};
  w.UI = { SmartImage: () => null, Avatar: () => null };
  ["data.tsx", "kept-lib.tsx", "lets-lib.tsx", "map-v2-strings.tsx", "map-v2-time.tsx", "dialog.tsx", "do-kit.tsx", "projects.tsx"].forEach(load);
  Page = w.CommunityPage as React.ComponentType;
});

afterEach(() => {
  cleanup();
  [submitIdea, toggleIdeaVote, confirmIdea, scheduleKingdomProject, go, toast].forEach((f) => f.mockClear());
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

const part = (name: string) => screen.getByRole("region", { name });

describe("the Kingdom Projects page speaks of a need", () => {
  it("keeps its proper name, says how a need becomes a project, and offers to suggest one", () => {
    app();
    render(h(Page));
    expect(screen.getByRole("heading", { level: 1, name: "Kingdom Projects" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Suggest a need" })).toBeTruthy();
    const how = part("How it works");
    expect(how.querySelectorAll("ol li")).toHaveLength(4);
    expect(how).toHaveTextContent("Whoever suggested it leads it, and picks the first day.");
    expect(how).toHaveTextContent("Everyone who joined is told, and is down to go.");
    for (const t of citizensWorld.configuration.ideas?.tiers ?? []) expect(how).toHaveTextContent(t.label);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(go).toHaveBeenCalledWith("do");
  });

  it("says so when nothing is open and nothing has reached its goal, and draws no empty Done", () => {
    app();
    render(h(Page));
    expect(part("Open polls")).toHaveTextContent("None open right now. Suggest the first.");
    expect(part("Current projects")).toHaveTextContent("Nothing has reached its goal yet.");
    expect(screen.queryByRole("region", { name: "Done" })).toBeNull();
  });

  it("lists open polls closest to their goal first, and counts people in", () => {
    app([need("a"), need("b", { votes: 15 }), need("c", { status: "inProcess" })]);
    render(h(Page));
    expect([...part("Open polls").querySelectorAll("h3")].map((e) => e.textContent)).toEqual(["Need b", "Need a"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Count me in" })[0]);
    expect(toggleIdeaVote).toHaveBeenCalledWith("b");
  });

  it("lets its lead alone set the first day, and shows everyone else where it stands", () => {
    app(
      [
        need("mine", { status: "inProcess", projectLeadId: "me" }),
        need("theirs", { status: "inProcess", projectLeadId: "x" }),
        need("set", { status: "inProcess", associatedEventId: "e1" }),
      ],
      { realUser: { id: "me" } },
    );
    render(h(Page));
    expect(screen.getAllByRole("button", { name: "Set the first day" })).toHaveLength(1);
    expect(screen.getByText("Its lead still has to pick a day.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark as done" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "See the first day" }));
    expect(go).toHaveBeenCalledWith("event", { id: "e1" });
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "2199-01-05" } });
    fireEvent.change(screen.getByLabelText("Time"), { target: { value: "09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Set the first day" }));
    expect(scheduleKingdomProject.mock.calls[0].slice(0, 4)).toEqual(["mine", new Date("2199-01-05T09:00").toISOString(), null, null]);
  });

  it("lets an admin mark a current project done", () => {
    app([need("c", { status: "inProcess" }), need("d", { status: "confirmed" })], { isAdmin: true });
    render(h(Page));
    fireEvent.click(screen.getByRole("button", { name: "Mark as done" }));
    expect(confirmIdea).toHaveBeenCalledWith("c");
    expect(part("Done")).toHaveTextContent("Need d");
  });

  it("takes a longer story and a kind with a need, and leaves both out when they are empty", () => {
    app();
    render(h(Page));
    fireEvent.click(screen.getByRole("button", { name: "Suggest a need" }));
    fireEvent.change(screen.getByLabelText("What is needed?"), { target: { value: "A clean-up of the park" } });
    fireEvent.change(screen.getByLabelText("How many people would it take?"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("What would it look like?"), { target: { value: "The park behind the clinic is full of litter." } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest it" }));
    expect(submitIdea.mock.calls[0][0]).toMatchObject({
      title: "A clean-up of the park",
      description: "The park behind the clinic is full of litter.",
      category: "",
      voteThreshold: 20,
    });
  });
});

describe("Impact, which is still coming", () => {
  const press = () => fireEvent.click(screen.getByRole("button", { name: "I\u2019d be interested" }));
  it("counts one tap per device, and sends nothing about who it was", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetch);
    app();
    render(h(Page));
    press();
    expect(await screen.findByRole("button", { name: "Thanks, you\u2019re counted" })).toBeDisabled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toMatch(/\/api\/app-interest$/);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ app: "impact", kind: "want" });
    cleanup();
    render(h(Page));
    expect(screen.getByRole("button", { name: "Thanks, you\u2019re counted" })).toBeDisabled();
  });

  it("never says it counted a tap that did not arrive", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    app();
    render(h(Page));
    press();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("That didn\u2019t go through. Try again.", "red"));
    expect(screen.getByRole("button", { name: "I\u2019d be interested" })).toBeEnabled();
  });
});

describe("what the explainer says is what the database does", () => {
  const migration = read("../../supabase/migrations/132_kingdom_projects_flow.sql");
  const voting = read("../../supabase/migrations/130_kingdom_projects_voting.sql");

  it("makes whoever suggested the idea its project lead, and lets only the lead schedule the kickoff", () => {
    expect(migration).toContain("project_lead_id = coalesce(project_lead_id, v_idea.user_id)");
    expect(migration).toContain("only the project lead can schedule this project");
  });

  it("tells the voters when the goal is reached and connects them when the lead picks a real date", () => {
    expect(migration).toContain("moves the idea");
    expect(migration).toContain("voters auto-RSVP'd");
    expect(migration).toContain("manual review");
  });

  it("has the tiers the hub's explanation quotes (a small volunteer group up to 20 votes, a provincial vision of 10,000)", () => {
    // The screen reads its ladder from the world (engine step E7 part 2).
    expect(read("src/frontend/app/projects.tsx")).toContain("window.WORLD.configuration.ideas");
    const tiers = citizensWorld.configuration.ideas?.tiers ?? [];
    expect(tiers).toContainEqual({ id: "small_volunteer", label: "Small Volunteer", min: 1, max: 20, fixed: false });
    expect(tiers).toContainEqual({ id: "provincial_vision", label: "Provincial Vision", min: 10000, max: 10000, fixed: true });
    expect(voting).toContain("'small_volunteer'");
    expect(voting).toContain("'provincial_vision'");
  });

  it("says 'need' in the toasts too, and nowhere says 'Post Idea' any more", () => {
    const pages = read("src/frontend/app/projects.tsx") + read("src/frontend/app/map-v2-strings.tsx");
    const store = read("src/frontend/app/store.tsx");
    expect(pages).not.toMatch(/Post Idea|Post an Impact Idea/);
    expect(store).toContain("toast('Need suggested! 💡', 'green');");
    expect(store).toContain("toast('Need added to the board (demo) — sign in to make it real.', 'gold');");
  });
});
