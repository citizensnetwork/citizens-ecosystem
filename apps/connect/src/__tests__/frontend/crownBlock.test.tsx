/**
 * The block the crown opens (crown-block.tsx): the Citizens apps from @citizens/ecosystem, the one on screen first, and the round
 * buttons this person really has. The apps come through the real engine-world.js, so what the page gets is what is tested.
 */
import React from "react";
import ReactDOM from "react-dom";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within, act } from "@testing-library/react";
import { APP_SLUGS, COMING_SOON, SITE_ORIGIN } from "@citizens/ecosystem";
import { browserJs } from "./support/browserJs";

type Api = { open: (home: () => void) => void; Host: React.ComponentType; appsHere: () => { slug: string; soon: boolean }[] };
const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const load = (file: string) => new Function("window", "React", "ReactDOM", "document", browserJs(read("src/frontend/app/" + file)))(window, React, ReactDOM, document);
const w = window as unknown as Record<string, unknown>;
const go = vi.fn();
let block: Api;

beforeAll(async () => {
  await import("../../frontend/engine-world.js");
  w.Icon = function Icon({ name }: { name: string }) {
    return React.createElement("svg", { "data-icon": name });
  };
  w.UI = { Avatar: ({ name }: { name: string }) => React.createElement("i", { "data-avatar": name }) };
  w.useBackGuard = () => {};
  ["map-v2-strings.tsx", "kept-lib.tsx", "dialog.tsx", "crown-block.tsx"].forEach(load);
  block = w.CrownBlock as Api;
});
afterEach(() => {
  cleanup();
  go.mockClear();
});

const NOBODY = { go, authed: false, user: null, isAdmin: false, isContributor: false, isPendingApplicant: false, listingRole: null };
const open = (app: Record<string, unknown> = {}, home = vi.fn()) => {
  w.useApp = () => ({ ...NOBODY, ...app });
  render(React.createElement(block.Host));
  act(() => block.open(home));
  return { home, box: screen.getByRole("dialog") };
};
const rounds = () => within(screen.getByRole("list", { name: "Yours" })).getAllByRole("button").map((b) => b.textContent);

describe("the apps", () => {
  it("are every app the ecosystem has, the one on screen first and the ones still coming last", () => {
    expect(block.appsHere().map((a) => a.slug)).toEqual(["connect", ...APP_SLUGS.filter((s) => s !== "connect"), ...COMING_SOON.map((a) => a.slug)]);
  });

  it("follow the app they are shown in", () => {
    const was = w.CITIZENS as { apps: unknown };
    w.CITIZENS = { ...was, here: "wear" };
    expect(block.appsHere()[0].slug).toBe("wear");
    w.CITIZENS = was;
  });

  it("each lead to their own address, and one that isn't built says so", () => {
    const { box } = open();
    const apps = within(within(box).getByRole("list", { name: "Citizens apps" }));
    expect(apps.getByRole("link", { name: "Wear" })).toHaveAttribute("href", SITE_ORIGIN + "/citizens/wear");
    for (const a of COMING_SOON) expect(box.querySelector(`[data-app='${a.slug}'] a`)).toHaveTextContent(/Soon$/);
    expect(box.querySelectorAll("[data-soon]")).toHaveLength(COMING_SOON.length);
    // a picture of its own for each, never the stand-in
    expect(box.querySelector("[data-icon='Sparkles']")).toBeNull();
  });

  it("keeps what the crown did: the app you are in does it, and the block closes", () => {
    const { home } = open();
    fireEvent.click(screen.getByRole("button", { name: "Connect, back to the map" }));
    expect(home).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the round buttons", () => {
  it("are a guest's and a citizen's profile, and nothing they don't have", () => {
    open();
    expect(rounds()).toEqual(["Profile"]);
    fireEvent.click(screen.getByRole("button", { name: "Profile" }));
    expect(go).toHaveBeenCalledWith("profile", {});
    cleanup();
    open({ authed: true, user: { name: "Grace" } });
    expect(rounds()).toEqual(["Profile"]);
    expect(document.querySelector("[data-avatar='Grace']")).not.toBeNull();
  });

  it("add the portal for an owner and a team member, the application while it waits, and the panel for an admin", () => {
    open({ isContributor: true });
    expect(rounds()).toEqual(["Profile", "Portal"]);
    cleanup();
    open({ listingRole: "viewer", isAdmin: true });
    expect(rounds()).toEqual(["Profile", "Portal", "Admin"]);
    fireEvent.click(screen.getByRole("button", { name: "Admin" }));
    expect(go).toHaveBeenCalledWith("admin", {});
    cleanup();
    open({ isPendingApplicant: true });
    expect(rounds()).toEqual(["Profile", "My application"]);
  });
});

describe("closing", () => {
  it("closes on Escape and on a press beside it, and gives the crown its focus back", () => {
    const crown = document.body.appendChild(document.createElement("button"));
    crown.focus();
    open();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Connect, back to the map" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(crown);
    act(() => block.open(vi.fn()));
    fireEvent.click(document.querySelector("[data-crown='scrim']")!);
    expect(screen.queryByRole("dialog")).toBeNull();
    crown.remove();
  });

  it("is what every crown opens: the phone's and the rail's; no page has a crown of its own (founder, 2026-12-27)", () => {
    const uses = (file: string) => read("src/frontend/app/" + file).split("window.CrownBlock.open(").length - 1;
    expect([uses("shell.tsx"), uses("me-identity.tsx"), uses("connect-explore.tsx"), uses("connect-me.tsx")]).toEqual([2, 0, 0, 0]);
    expect(read("src/frontend/app/shell.tsx")).toContain("window.CrownBlock.Host");
  });
});
