/**
 * The ways into the Contributor portal, against the app's own store: a guest signs in first and then lands on it, nobody is shown
 * somebody else's portal, and the listing on Me opens it in one press. Founder, 2026-12-24: "Fix those first".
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
const ME = { id: "11111111-1111-4111-8111-111111111111", email: "owner@example.test" };

beforeAll(() => {
  Object.assign(w, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }), scrollTo() {} });
  for (const file of [...names("appFileOrder"), ...names("laterFiles"), ...names("do")]) {
    if (file === "app.tsx") continue;      // the page itself
    new Function("window", "React", "ReactDOM", "document", browserJs(readFileSync(join(root, file), "utf8")))(window, React, ReactDOM, document);
  }
});

const h = React.createElement;
let app: Any;
/** The shell's own rule for the sign-in screen, then the page. */
function Screens() {
  app = w.useApp();
  if (!app.authed && !app.guestMode) return h("p", null, "sign-in screen");
  const { page } = app.nav;
  return h("div", { "data-page": page }, page === "profile" ? h(w.ConnectMe.Page) : h("p", null, page));
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const words = () => w.MapV2Strings.door;
const doors = () => [...document.querySelectorAll<HTMLElement>("[data-door]")].map((d) => d.dataset.door);
const door = async (id: string) => { fireEvent.click(document.querySelector<HTMLElement>(`[data-door="${id}"]`)!); await settle(); };

/** session: who the project says is signed in, changed by `signIn`. */
let session: Any | null;
let changed: (event: string) => void;
const signIn = async (role: string, contributorStatus = "approved") => {
  session = { user: ME, name: "Naledi", role, contributorStatus };
  await act(async () => { changed("SIGNED_IN"); });
  await settle();
};
async function open(path = "/") {
  window.history.pushState(null, "", path);
  document.body.innerHTML = "<div id='root'></div>";
  await act(async () => { render(h(w.AppProvider, null, h(Screens)), { container: document.getElementById("root")! }); });
  await settle();
}
const go = async (page: string, params?: Any) => { act(() => { app.go(page, params); }); await settle(); };
const back = async () => { window.history.back(); await settle(); };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  w.useKept.clear();
  session = null;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
  w.CC_AUTH = {
    loadSession: async () => session, onAuthChange: (cb: typeof changed) => { changed = cb; return { unsubscribe() {} }; },
    getAccessToken: async () => "token", clearPendingIntent() {}, signOut: async () => {}, supabase: null,
  };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete w.CC_AUTH; });

describe("a guest", () => {
  const asGuest = async () => { await open(); act(() => app.browseAsGuest()); await settle(); await go("profile"); };

  it("is asked to sign in, and lands on the portal once they have", async () => {
    await asGuest();
    await door("listing");
    await door("sign-in");
    expect(screen.getByText("sign-in screen")).toBeTruthy();
    await signIn("contributor");
    expect(app.nav.page).toBe("dashboard");
  });

  it("who turns out to have no listing is offered to become a Contributor, never somebody else's portal", async () => {
    await asGuest();
    await door("listing");
    await door("sign-in");
    await signIn("citizen", "not_applied");
    expect(app.nav.page).not.toBe("dashboard");
  });

  it("Back from that sign-in screen is the page they were on, still a guest", async () => {
    await asGuest();
    await door("listing");
    await door("sign-in");
    await back();
    expect(app.guestMode).toBe(true);
    expect(app.nav.page).toBe("profile");
  });

  it("can go back to Me from anywhere without being asked to sign in", async () => {
    await asGuest();
    await go("explore");
    await back();
    expect(app.nav.page).toBe("profile");
    expect(app.guestMode).toBe(true);
  });
});

describe("Me", () => {
  it("opens as the person; their listing, chosen at the top, has the one door to its portal, and is still chosen on the way back", async () => {
    await open();
    await signIn("contributor");
    await go("profile");
    expect(doors()).toEqual(["listing"]);
    expect(screen.getByText(words().start)).toBeTruthy();
    const choice = () => [...document.querySelectorAll<HTMLElement>("[data-as]")];
    expect(choice().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    fireEvent.click(choice()[1]);
    await settle();
    expect(doors()).toEqual(["portal"]);
    await door("portal");
    expect(app.nav.page).toBe("dashboard");
    await back();
    expect(app.nav.page).toBe("profile");
    expect(choice().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
  });

  it("an admin opens the admin panel from Me, with no screen in between", async () => {
    await open();
    await signIn("admin", "not_applied");
    await go("profile");
    expect(doors()).toEqual(["admin", "listing"]);
    await door("admin");
    expect(app.nav.page).toBe("admin");
  });

  it("a press that would open a portal they do not have sends them on, never a screen that waits for ever", async () => {
    await open();
    await signIn("citizen", "not_applied");
    await go("dashboard");
    expect(app.nav.page).not.toBe("dashboard");
    act(() => app.resetNav("dashboard"));                       // the way a confirmed listing is opened
    await settle();
    expect(app.nav.page).not.toBe("dashboard");
  });

  it("somebody signed in without a listing has one card: list one, or claim one", async () => {
    await open();
    await signIn("citizen", "not_applied");
    await go("profile");
    expect(doors()).toEqual(["listing"]);
    await door("listing");
    expect(doors()).toEqual(["listing", "apply", "claim"]);
    await door("claim");
    expect(document.querySelector("[data-door-choices]")).toBeTruthy();   // nothing found: said in a toast, and the choice stays
    await door("apply");
    expect(app.nav.page).toBe("apply");
  });

  it("somebody waiting for an admin goes straight to their application, and somebody turned down is told where the reason is", async () => {
    await open();
    await signIn("citizen", "pending");
    await go("profile");
    expect(screen.getByText(w.WORLD.t("screen.apply.pendingTitle"))).toBeTruthy();
    await door("listing");
    expect(app.nav.page).toBe("dashboard");
    await signIn("citizen", "rejected");
    await go("profile");
    expect(screen.getByText(words().rejectedWhy)).toBeTruthy();
    await door("listing");
    expect(screen.getByText(words().applyAgain)).toBeTruthy();
  });

  it("Settings offers no second way in", async () => {
    await open();
    await signIn("contributor");
    await go("profile");
    fireEvent.click(document.querySelector("[data-space='settings']")!);
    await settle();
    expect(document.querySelector("[data-settings]")).toBeTruthy();
    // Me is still behind the sheet, and out of reach until it is closed
    const sheet = document.querySelector<HTMLElement>("[role='dialog']")!;
    expect(sheet.querySelectorAll("[data-door]").length).toBe(0);
    expect(sheet.querySelector("[data-copyright]")!.textContent).toBe(w.CITIZENS.copyright);
    expect(within(sheet).queryByText(/^(Apply|Add an|Become)/)).toBeNull();
    expect(document.querySelector("[data-screen='profile']")!.hasAttribute("inert")).toBe(true);
  });
});
