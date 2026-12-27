/**
 * Back, against the app's own history (`store.tsx`) with the real portal in it: every press of Back is one step, an overlay that has
 * something to ask first stays, and nothing that was typed is lost. The browser's Back and the Android button run the same journeys.
 * Founder, 2026-12-24: "back takes back to previous steps and doesn't exit all the way back to the map screen".
 */
import React from "react";
import ReactDOM from "react-dom";
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, act, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { browserJs } from "./support/browserJs";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const w = window as unknown as Any;
const root = join(process.cwd(), "src/frontend/app");
const build = readFileSync(join(process.cwd(), "scripts/build-frontend.js"), "utf8");
const names = (key: string) => [...build.slice(build.indexOf(`${key}: [`)).split("]")[0].matchAll(/'([\w-]+\.tsx)'/g)].map((m) => m[1]);

beforeAll(() => {
  Object.assign(w, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }), scrollTo() {} });
  for (const file of [...names("appFileOrder"), ...names("laterFiles")]) {
    if (/^(app|tweaks|tweaks-panel)\.tsx$/.test(file)) continue;      // the page itself, and the review tools
    new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(root, file), "utf8")))(window, React, ReactDOM, document);
  }
});

// The screens these journeys pass, drawn as the shell draws them; the map itself needs a real browser (e2e/contributor-portal.spec.ts).
const h = React.createElement;
let app: Any;
function Screens() {
  app = w.useApp();
  const { page, params } = app.nav;
  return h("div", { "data-page": page },
    page === "dashboard" ? h(w.DashboardPage) : page === "event" ? h(w.ListingPages.EventPage, { id: params.id }) : page === "apply" ? h(w.ApplyPage) : h("p", null, page),
    app.createKind ? h(w.CreateFlow, { key: app.createKind + ((app.createEditing && app.createEditing.id) || ""), kind: app.createKind, editing: app.createEditing }) : null);
}
/** The history moves a moment after it is asked to, later still on a busy machine: wait until it and the screen have stood still. */
const settle = async () => {
  const now = () => `${JSON.stringify(window.history.state)} ${document.body.innerHTML.length}`;
  let was = "";
  for (let still = 0, i = 0; still < 4 && i < 200; i += 1) {
    await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
    still = now() === was ? still + 1 : 0;
    was = now();
  }
};
const press = async (node: Element | null) => { expect(node).not.toBeNull(); fireEvent.click(node!); await settle(); };
const go = async (page: string, params?: Any) => { act(() => { app.go(page, params); }); await settle(); };
const dialogs = () => [...document.querySelectorAll<HTMLElement>("[role='dialog']")];
const top = () => dialogs()[dialogs().length - 1];
const heading = () => (top() ? top().querySelector("h2")!.textContent : "");
const button = (name: RegExp | string) => within(top()).getByRole("button", { name });
const section = () => document.querySelector("[data-portal]")?.getAttribute("data-atmosphere");
const tab = (name: string) => press(screen.getByRole("tab", { name }));
const depth = () => window.history.state.idx as number;

describe.each(["the browser's Back", "the Android button"])("%s", (kind) => {
  let android: () => void;
  const exit = vi.fn();
  const back = async () => {
    if (kind === "the Android button") act(() => android());
    else await act(() => new Promise<void>((moved) => { window.addEventListener("popstate", () => moved(), { once: true }); window.history.back(); }));
    await settle();
  };

  beforeEach(async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
    exit.mockClear();
    w.CapCore = kind === "the Android button" ? { isNativePlatform: () => true } : undefined;
    w.CapApp = { addListener: async (name: string, fn: () => void) => { if (name === "backButton") android = fn; return { remove() {} }; }, exitApp: exit };
    window.history.pushState(null, "", "/");      // a new visit
    localStorage.setItem("cc_session_v1", JSON.stringify({ authed: true, role: "contributor" }));
    document.body.innerHTML = "<div id='root'></div>";
    await act(async () => { render(h(w.AppProvider, null, h(Screens)), { container: document.getElementById("root")! }); });
    await go("dashboard");
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); w.useKept.clear(); });

  it("walks the sections, and leaves the portal only from the one it opened on", async () => {
    await tab("Page");
    await tab("Social");
    await back();
    expect(section()).toBe("page");
    await back();
    expect(section()).toBe("today");
    await back();
    expect(app.nav.page).toBe("home");
    expect(exit).not.toHaveBeenCalled();
  });

  it("closes the pull-ups one at a time, and the section stays", async () => {
    await tab("Numbers");
    await press(screen.getByRole("button", { name: "Settings" }));
    await press(button(/^Buttons and rows/));
    expect(dialogs()).toHaveLength(2);
    await back();
    expect(heading()).toBe("Settings");
    await back();
    expect(dialogs()).toHaveLength(0);
    expect(section()).toBe("numbers");
    await back();
    expect(section()).toBe("today");
  });

  it("a pull-up asked for from another screen closes onto its section, and the next Back returns to that screen", async () => {
    await go("home");
    await go("dashboard", { tab: "preferences" });
    expect(dialogs()).toHaveLength(1);
    await back();
    expect(dialogs()).toHaveLength(0);
    expect(section()).toBe("page");
    await back();
    expect(app.nav.page).toBe("home");
  });

  it("a new event: ready, the listing, the essentials, the start, and out; what was typed is there again each time", async () => {
    const start = depth();
    await press(screen.getByRole("button", { name: "Event" }));
    await press(button(/^Start from scratch/));
    const name = () => within(top()).getByRole("textbox", { name: "What is it called?" });
    fireEvent.change(name(), { target: { value: "Garden day" } });
    fireEvent.change(top().querySelector("input[type='date']")!, { target: { value: "2099-05-01" } });
    fireEvent.change(top().querySelector("input[type='time']")!, { target: { value: "09:00" } });
    fireEvent.change(within(top()).getByPlaceholderText("Where is it held?"), { target: { value: "The garden" } });
    await press(top().querySelector("[data-kind]"));
    await press(button("See your event"));
    await press(button("Put it on the map"));
    expect(heading()).toBe("Ready to go?");
    expect(depth()).toBe(start + 4);
    await back();
    expect(heading()).toBe("Garden day");
    await press(top().querySelector("[data-part='words']"));
    fireEvent.change(within(top()).getAllByRole("textbox")[0], { target: { value: "Bring gloves." } });
    await back();
    expect(document.querySelector("[data-mv2='studio-stage']")!.textContent).toContain("Bring gloves.");
    await back();
    expect(heading()).toBe("The essentials");
    expect(name()).toHaveProperty("value", "Garden day");
    await back();
    expect(heading()).toBe("A new event");
    await back();                                                       // it is no draft here, so it asks, as often as Back is pressed
    expect(heading()).toBe("This is not on the map yet");
    await back();
    expect(heading()).toBe("A new event");
    await press(button(/^Carry on where you were/));
    expect(name()).toHaveProperty("value", "Garden day");
    await press(button("See your event"));
    expect(document.querySelector("[data-mv2='studio-stage']")!.textContent).toContain("Bring gloves.");
    await back();
    await back();
    await back();
    await press(button("Leave without keeping it"));
    expect(dialogs()).toHaveLength(0);
    expect(section()).toBe("today");
    expect(depth()).toBe(start);                                        // no step is left behind
    await back();
    expect(app.nav.page).toBe("home");
  });

  it("the page editor asks before it gives changes up, and is still there after the question", async () => {
    const start = depth();
    await press(screen.getByRole("button", { name: "See and change your page" }));
    await press(top().querySelector("[data-part='words']"));
    fireEvent.change(within(top()).getAllByRole("textbox")[0], { target: { value: "Coffee and company." } });
    await back();
    for (let i = 0; i < 3; i += 1) {
      await back();
      expect(heading()).toBe("Your changes are not live yet");
      await back();
      expect(top().getAttribute("data-studio")).toBe("contributor");
      expect(top().textContent).toContain("Coffee and company.");
    }
    await back();
    await press(button("Leave them out"));
    expect(dialogs()).toHaveLength(0);
    await vi.waitFor(() => expect(depth()).toBe(start));                // two sheets closed: two steps back, one after the other
    expect(section()).toBe("today");
  });

  it("the application to become a Contributor goes back a step with everything filled in, and leaves only from the first", async () => {
    await go("apply");
    const name = () => document.querySelector<HTMLInputElement>("[data-screen='apply'] input")!;
    const step = () => /Step (\d) of/.exec(document.body.textContent!)![1];
    fireEvent.change(name(), { target: { value: "Example Bakery" } });
    fireEvent.change(document.querySelector("[placeholder='e.g. Eastside, Central District']")!, { target: { value: "Hatfield" } });
    const category = w.DATA.CONTRIBUTOR_TYPES[0].name;
    fireEvent.click([...document.querySelectorAll("[data-screen='apply'] button")].find((b) => b.textContent!.includes(category))!);
    await settle();
    await press([...document.querySelectorAll("button")].find((b) => b.textContent === "Continue")!);
    expect(step()).toBe("2");
    await back();
    expect(step()).toBe("1");
    expect(name().value).toBe("Example Bakery");
    await back();
    expect(section()).toBe("today");
  });

  it("the arrow of a page opened from the portal comes back to the portal", async () => {
    await tab("Page");
    await go("event", { id: "none" });
    act(() => { app.goBack(); });
    await settle();
    expect(section()).toBe("page");
  });
});
