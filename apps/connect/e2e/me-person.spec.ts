import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";

// ════════════════════════════════════════════════════════════════════
//  Me, as yourself: everything under the share box (founder, 2026-12-26). Each part shows only what is really there, each box that
//  is offered is kept by the database, and nothing that needs migration 230 is offered before it is live.
// ════════════════════════════════════════════════════════════════════

const ANN = { id: "66666666-6666-4666-8666-666666666666", email: "ann@owner.example", fullName: "Ann Baker" };
const HOPE = { id: "22222222-2222-4222-8222-222222222222", full_name: "Hope Kitchen", contributor_slug: "hope-kitchen", contributor_kind: "ministry", category: "churches-ministries", bio: "A warm meal on Sundays.", contributor_status: "approved", contributor_hidden: false, deleted_at: null, physical_address: "Hatfield, Pretoria" };
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const event = (n: number, title: string, category: string, date: string) => ({ id: `e000000${n}-0000-4000-8000-000000000001`, title, category, description: "", date, location: "Hatfield", status: "published", visibility: "public", contributor_id: HOPE.id, created_by: null, created_at: "2026-12-01T00:00:00Z", latitude: -25.75, longitude: 28.23 });
const EVENTS = [event(1, "Night of worship", "worship-prayer", day(2)), event(2, "Pack hampers", "outreach-missions", day(3)), event(3, "Old outreach", "outreach-missions", day(-9))];
const PLACE = { id: "44444444-4444-4444-8444-444444444444", name: "Stillwater garden", address: "Brooklyn, Pretoria", latitude: -25.77, longitude: 28.23, status: "published", category: "safe-spaces", created_at: "2026-01-01T00:00:00Z" };
const LERATO = { id: "77777777-7777-4777-8777-777777777777", display_name: "Lerato", avatar_url: null, handle: "lerato" };
const THABO = { id: "88888888-8888-4888-8888-888888888888", display_name: "Thabo", avatar_url: null, handle: null };

test.use({ bypassCSP: true, viewport: { width: 390, height: 844 } });

type Row = Record<string, unknown>;
interface World { details: Row | null; saved: Row[]; follows: Row[]; left: Row[]; read: Row[]; profile: Row[]; services: Row[]; suggested: Row[]; refuse: boolean }
/** `live`: migration 230 is there. */
async function open(page: Page, { live = true, seat = false, dark = false, details = null as Row | null, path = "/me" } = {}): Promise<World> {
  const w: World = { details, saved: [], follows: [], left: [], read: [], profile: [], services: [], suggested: [], refuse: false };
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: ANN, profile: { role: "citizen", contributor_status: "not_applied" } });
  await page.route((url) => url.origin === FAKE_PROJECT && url.pathname === "/rest/v1/profiles" && (url.searchParams.get("select") ?? "").includes("discoverable"), (r: Route) =>
    r.fulfill({ json: { bio: "Teacher by day, guitar by night.", handle: "ann_b", discoverable: true, profile_video_url: null }, headers: FAKE_PROJECT_CORS }));
  await page.route("**/api/citizens/lerato", (r: Route) => r.fulfill({ json: { data: { id: LERATO.id, full_name: "Lerato K", avatar_url: null, bio: "Hello", handle: "lerato", discoverable: true, profile_video_url: null, moments: [], is_self: false, details: { home_area: "Sunnyside", website_url: "https://lerato.example", instagram_handle: null, whatsapp_number: null } } } }));
  if (dark) await page.addInitScript(() => localStorage.setItem("citizens-theme", "dark"));
  await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [PLACE] } }));
  await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: EVENTS } }));
  await page.route("**/api/v1/contributors**", (r: Route) => r.fulfill({ json: { data: [HOPE] } }));
  await page.route(/\/api\/contributor\/[\w-]+\/team$/, (r: Route) => r.fulfill({ json: { members: [], volunteers: [] } }));
  await page.route(/\/api\/conversations$/, (r: Route) => r.fulfill({ json: { conversations: [{ id: "c0000000-0000-4000-8000-000000000001", updated_at: day(0), status: "active", contributor_id: null, muted: false, other_user: { id: THABO.id, full_name: "Thabo M", avatar_url: null, is_contributor: false }, last_message: { body: "Are you bringing the guitar on Saturday?", created_at: day(0), sender_id: THABO.id }, unread_count: 2 }] } }));
  await page.route(/\/api\/notifications(\?.*)?$/, (r: Route) => {
    if (r.request().method() === "PATCH") { w.read.push(r.request().postDataJSON() as Row); return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ json: { data: [], notifications: [] } });
  });
  await page.route(/\/api\/follow$/, (r: Route) => { w.follows.push({ how: r.request().method(), ...(r.request().postDataJSON() as Row) }); return r.fulfill({ json: { success: true } }); });
  const rest = (name: string, answer: (r: Route) => unknown) => page.route((url) => url.origin === FAKE_PROJECT && url.pathname === `/rest/v1/${name}`, (r: Route) => (r.request().method() === "OPTIONS" ? r.fallback() : answer(r)));
  const give = (r: Route, json: unknown, status = 200) => r.fulfill({ status, json, headers: FAKE_PROJECT_CORS });
  const gone = (r: Route) => give(r, { code: "PGRST205", message: "not found", details: null, hint: null }, 404);
  await rest("person_details", (r) => {
    if (!live) return gone(r);
    if (r.request().method() === "POST") {
      if (w.refuse) return give(r, { code: "23514", message: "no", details: null, hint: null }, 400);
      const row = r.request().postDataJSON() as Row;
      w.saved.push(row);
      w.details = { ...w.details, ...row };
      return give(r, null, 201);
    }
    return give(r, w.details ? [w.details] : []);
  });
  await rest("rpc/list_my_friends", (r) => give(r, [THABO]));
  await rest("rpc/list_my_new_followers", (r) => (live ? give(r, [LERATO]) : gone(r)));
  await rest("rpc/leave_team", (r) => { w.left.push(r.request().postDataJSON() as Row); return give(r, true); });
  await rest("team_memberships", (r) => give(r, seat && new URL(r.request().url()).searchParams.get("role") !== "eq.owner" ? [{ contributor_id: HOPE.id, role: "editor" }] : []));
  await rest("contributors", (r) => give(r, [HOPE]));
  await rest("rsvps", (r) => give(r, [{ event_id: EVENTS[0].id, status: "attending" }]));
  await rest("follows", (r) => give(r, [{ followee_id: HOPE.id }, { followee_id: THABO.id }]));
  await page.route(/\/api\/suggestions$/, (r: Route) => { w.suggested.push(r.request().postDataJSON() as Row); return r.fulfill({ status: 201, json: { suggestion: { id: "1" } } }); });
  await rest("offered_services", (r) => (r.request().method() === "POST" ? (w.services.push(r.request().postDataJSON() as Row), give(r, null, 201)) : give(r, [{ id: "s1", provider_id: ANN.id, category_id: "music-live", headline: "Guitar and voice", details: null, area_id: null, status: "live", created_at: day(-1) }])));
  await page.goto(path);
  await expect(page.locator(path === "/me" ? ".me-page" : "[data-screen]").first()).toBeVisible({ timeout: 20_000 });
  return w;
}
const part = (page: Page, title: string) => page.locator(".me-part").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
/** The sheet that is open over Me. */
const over = (page: Page) => page.getByRole("dialog");
const shot = async (page: Page, name: string) => { if (process.env.E2E_SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` }); } };
/** The whole of a page that scrolls inside itself. */
const tall = async (page: Page, name: string) => {
  if (!process.env.E2E_SHOTS) return;
  const size = page.viewportSize()!;
  const height = await page.locator(".connect-scroll").evaluate((e) => e.scrollHeight + 120);
  await page.setViewportSize({ width: size.width, height });
  await shot(page, name);
  await page.setViewportSize(size);
};

for (const [name, width, dark] of [["phone", 390, false], ["phone-dark", 390, true], ["small", 340, false], ["wide", 1280, false], ["wide-dark", 1280, true]] as const) {
  test(`the whole page fits: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, { dark, details: { home_area: "Hatfield", website_url: "https://annbaker.example", instagram_handle: "ann.b", whatsapp_number: "+27821234567", message_from: "everyone", looking_for: ["serve", "quiet"] } });
    await expect(part(page, "What I’d like to find")).toBeVisible();
    await expect(page.locator("[data-coming]")).toHaveCount(1);
    expect(await page.locator(".connect-scroll").evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await tall(page, `me-${name}`);
  });
}

test("each part shows what is really there, in the approved order", async ({ page }) => {
  await open(page);
  await expect(page.locator("[data-follower]")).toBeVisible();
  await expect(page.locator(".me-person h2")).toHaveText(["Waiting for you", "Coming up", "Your people", "Offering services?", "What I’d like to find", "The quiet corner"]);
  await expect(part(page, "Waiting for you")).toContainText("Are you bringing the guitar on Saturday?");
  await expect(page.locator("[data-coming]")).toContainText("Night of worship");
  await expect(page.locator("[data-me='people'] [data-person]")).toHaveText([/Thabo.*Friend/, /Hope Kitchen.*You follow/, "Everyone"]);
  await expect(page.locator("[data-me='bio']")).toHaveText("“Teacher by day, guitar by night.”");
  // About me stands on its own above the share box, with no words of explanation (founder, 2026-12-26)
  await expect(part(page, "About me").locator("p")).toHaveCount(1);
  const about = (await part(page, "About me").boundingBox())!;
  const share = (await page.locator(".me-share").boundingBox())!;
  expect(about.y + about.height).toBeLessThanOrEqual(share.y);
  await expect(page.locator("[data-me='can-help']")).toContainText("Guitar and voice");
  await page.locator("[data-waiting='chat'] button").click();
  await expect(page).toHaveURL(/\/messages\/c0000000/);
});

test("following somebody back makes them a friend", async ({ page }) => {
  const w = await open(page);
  await page.locator("[data-follower]").getByRole("button", { name: "Follow back", exact: true }).click();
  await expect(page.locator("[data-follower]")).toHaveCount(0);
  await expect(page.locator(`[data-person='${LERATO.id}']`)).toContainText("Friend");
  await expect.poll(() => w.follows).toEqual([{ how: "POST", followee_id: LERATO.id }]);
});

test("what you look for is kept, and brings up what is really listed", async ({ page }) => {
  const w = await open(page);
  await part(page, "What I’d like to find").getByRole("button", { name: "+ Choose" }).click();
  await over(page).locator("[data-reason='serve']").click();
  await expect(over(page).locator("[data-reason='serve']")).toHaveAttribute("aria-pressed", "true");
  await over(page).locator("[data-reason='quiet']").click();
  await expect.poll(() => w.saved.map((s) => s.looking_for)).toEqual([["serve"], ["serve", "quiet"]]);
  await over(page).getByRole("button", { name: "Done" }).click();
  await expect(page.locator("[data-found] b")).toHaveText(["Pack hampers", "Stillwater garden"]);   // never an event that is over
  w.refuse = true;
  await part(page, "What I’d like to find").getByRole("button", { name: "+ Choose" }).click();
  await over(page).locator("[data-reason='learn']").click();
  await expect(page.getByText("That was not saved. Try again.")).toBeVisible();
  await expect(over(page).locator("[data-reason='learn']")).toHaveAttribute("aria-pressed", "false");
});

test("the boxes behind Change are kept, tidied, and refused when they cannot be right", async ({ page }) => {
  const w = await open(page);
  await part(page, "About me").getByRole("button", { name: "Change" }).click();
  const form = page.locator("[data-about]");
  await form.getByLabel("Home area").fill("Hatfield");
  await form.getByLabel("Website").fill("annbaker.example");
  await form.getByLabel("Instagram").fill("https://instagram.com/ann.b/");
  await form.getByLabel("WhatsApp").fill("call me");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form.getByRole("alert")).toHaveText("That WhatsApp number does not look right.");
  expect(w.saved).toEqual([]);
  await form.getByLabel("WhatsApp").fill("082 123 4567");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form).toHaveCount(0);
  expect(w.saved[0]).toMatchObject({ profile_id: ANN.id, home_area: "Hatfield", website_url: "https://annbaker.example", instagram_handle: "ann.b", whatsapp_number: "+27821234567" });
  await expect(page.locator("[data-me='links'] a")).toHaveText(["annbaker.example", "@ann.b", "+27821234567"]);
  await expect(page.locator("[data-me='links'] a").last()).toHaveAttribute("href", "https://wa.me/27821234567");
  await expect(page.locator(".me-hero")).toContainText("Hatfield");
});

test("settings say how they stand, and who may write is kept", async ({ page }) => {
  const w = await open(page);
  await page.locator("[data-space='settings']").click();
  await expect(over(page).getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(page.locator("[data-screen='profile']")).toHaveAttribute("inert", /./);   // what is behind it is out of reach
  await expect(page.locator("[data-group='notifications']")).toContainText("4 of 5 on");
  await tall(page, "settings");
  await page.locator("[data-group='privacy']").click();
  await page.getByRole("radio", { name: /^Friends/ }).click();
  await expect.poll(() => w.saved.map((s) => s.message_from)).toEqual(["friends"]);
  await tall(page, "settings-privacy");
  await page.goBack();                                  // the phone's own Back is one step, not the way out
  await expect(page.locator("[data-group='privacy']")).toContainText("2 of 2 on");
  await page.locator("[data-me='back']").click();
  await expect(over(page)).toHaveCount(0);
  await expect(page.locator(".me-person")).toBeVisible();
  // the gear on the picture opens the same sheet, and Escape closes it
  await page.locator("[data-me='gear']").click();
  await expect(page.locator("[data-group='notifications']")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(over(page)).toHaveCount(0);
});

test("the calendar, everyone and saved each open and come back", async ({ page }) => {
  await open(page);
  await part(page, "Coming up").getByRole("button", { name: "Calendar" }).click();
  await expect(page.locator(".mc-cal-month")).toHaveCount(12);
  await page.locator("[data-me='back']").click();
  await page.locator("[data-person='all']").click();
  await expect(page.locator("[data-people='friends']")).toContainText("Thabo");
  await expect(page.locator("[data-people='following']")).toContainText("Hope Kitchen");
  await tall(page, "people");
  await page.locator("[data-me='back']").click();
  await page.locator("[data-space='saved']").click();
  await expect(page.locator("[data-saved='empty']")).toHaveText("Nothing saved yet.");
});

test("Suggest something is sent, once there is enough of it", async ({ page }) => {
  const w = await open(page);
  await page.locator("[data-space='suggest']").click();
  const box = over(page).getByRole("textbox", { name: "Suggest something" });
  await box.fill("Swings");
  await over(page).getByRole("button", { name: "Send it" }).click();
  await expect(over(page).getByRole("alert")).toHaveText("Tell us a little more");
  expect(w.suggested).toEqual([]);
  await box.fill("A list of parks with swings");
  await over(page).getByRole("button", { name: "Send it" }).click();
  await expect(over(page)).toHaveCount(0);
  await expect(page.getByText("Thanks. We have it.")).toBeVisible();
  expect(w.suggested).toEqual([{ title: "A list of parks with swings", body: "A list of parks with swings", page_url: expect.stringMatching(/\/me#suggestion$/) }]);
});

test("a service is typed in, and says itself where it fits", async ({ page }) => {
  const w = await open(page);
  await page.locator("[data-me='can-help'] [data-add]").click();
  await over(page).getByRole("button", { name: "+ Add a service" }).click();
  const form = over(page).locator("[data-svc='form']");
  await form.getByLabel("What do you offer?").fill("Sound engineer for small gatherings");
  await expect(form.locator("[data-niche][aria-pressed='true']")).toHaveCount(1);
  await expect(form.locator("select")).toHaveCount(0);
  await form.locator("[data-niche='sound-engineer']").click();
  await form.getByRole("button", { name: "Save service" }).click();
  await expect.poll(() => w.services).toMatchObject([{ provider_id: ANN.id, category_id: "sound-engineer", headline: "Sound engineer for small gatherings" }]);
});

test("a service nothing is known about asks where it fits", async ({ page }) => {
  await open(page);
  await page.locator("[data-me='can-help'] [data-add]").click();
  await over(page).getByRole("button", { name: "+ Add a service" }).click();
  const form = over(page).locator("[data-svc='form']");
  await form.getByLabel("What do you offer?").fill("Zzyzx");
  await expect(form.getByText("Where does it fit best?")).toBeVisible();
  await expect(form.getByRole("combobox", { name: "Category" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Save service" })).toBeDisabled();
});

test("an editor can leave the team, asked once more", async ({ page }) => {
  const w = await open(page, { seat: true });
  await page.locator(`[data-as='${HOPE.id}']`).click();
  await page.locator("[data-door='leave']").click();
  await expect(page.locator("[data-ask='leave']")).toContainText("Leave Hope Kitchen?");
  await page.getByRole("button", { name: "Stay" }).click();
  expect(w.left).toEqual([]);
  await page.locator("[data-door='leave']").click();
  await page.locator("[data-ask='leave']").getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page.locator(".me-person")).toBeVisible();
  await expect(page.locator("[data-as]")).toHaveCount(0);
  expect(w.left).toEqual([{ p_contributor_id: HOPE.id }]);
});

test("before migration 230 nothing is offered that could not be kept", async ({ page }) => {
  await open(page, { live: false, seat: true });
  await expect(page.locator(".me-person h2")).toHaveText(["Waiting for you", "Coming up", "Your people", "Offering services?", "The quiet corner"]);
  await part(page, "About me").getByRole("button", { name: "Change" }).click();
  await expect(page.locator("[data-about]").getByLabel("Name", { exact: true })).toBeVisible();
  await expect(page.locator("[data-about]").getByLabel("WhatsApp")).toHaveCount(0);
  await page.locator("[data-me='back']").click();
  await page.locator("[data-space='settings']").click();
  await page.locator("[data-group='privacy']").click();
  await expect(page.locator("[data-setting='message-from']")).toHaveCount(0);
  await page.goBack();
  await page.goBack();
  await page.locator(`[data-as='${HOPE.id}']`).click();
  await expect(page.locator("[data-door='portal']")).toBeVisible();
  await expect(page.locator("[data-door='leave']")).toHaveCount(0);
});

// ── a picture put in place, and the @name (founder, 2026-12-27) ──

/** A real picture, wider or taller than its frame, as a phone would give it. */
const picture = async (page: Page, width: number, height: number) => ({ name: "pic.png", mimeType: "image/png", buffer: Buffer.from(await page.evaluate(([w, h]) => {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const pen = c.getContext("2d")!;
  pen.fillStyle = "#345"; pen.fillRect(0, 0, w, h); pen.fillStyle = "#fc3"; pen.fillRect(w / 2 - 40, h / 2 - 40, 80, 80);
  return c.toDataURL("image/png").split(",")[1];
}, [width, height]), "base64") });
const drag = async (page: Page, dx: number, dy: number, during?: () => Promise<void>) => {
  const b = (await page.locator(".me-place").boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + 60];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  if (during) await during();
  await page.mouse.up();
};
/** How far the picture's middle is from the frame's. */
const off = (page: Page) => page.evaluate(() => {
  const mid = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const [a, b] = [mid(".me-place-pic img"), mid(".me-place-hole")];
  return [Math.round(a[0] - b[0]), Math.round(a[1] - b[1])];
});

test("a new cover is put in place in Me's own frame, settles on the centre, and is sent only on Save", async ({ page }) => {
  await open(page);
  const sent: { type: string; size: number }[] = [];
  await page.route(/\/api\/cover$/, (r: Route) => { const body = r.request().postDataBuffer(); sent.push({ type: /Content-Type: (image\/\w+)/.exec(body?.toString("latin1") ?? "")?.[1] ?? "", size: body?.length ?? 0 }); return r.fulfill({ json: { cover_url: "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/event-images/e2e-cover.jpg", cover_photo_urls: [] } }); });
  const cover = (await page.locator(".me-hero > .cn-cover").boundingBox())!;
  await page.locator("[data-photo-pick='cover']").setInputFiles(await picture(page, 900, 1200));
  await expect(page.locator(".me-place-pic img")).toBeVisible();
  await expect(page.locator(".me-sheet-box")).toBeVisible();
  await page.waitForTimeout(500);                                         // the sheet has come up
  const frame = (await page.locator(".me-place").boundingBox())!;
  expect([Math.round(frame.width), Math.round(frame.height)]).toEqual([Math.round(cover.width), Math.round(cover.height)]);
  expect(await off(page)).toEqual([0, 0]);
  await drag(page, 0, 60);
  expect(await off(page)).toEqual([0, 60]);
  await shot(page, "place-cover");
  await drag(page, 0, -56, async () => { await expect(page.locator("[data-line='level']")).toBeVisible(); await shot(page, "place-cover-snap"); });
  expect(await off(page)).toEqual([0, 0]);                                // 4 px away is close enough
  // closer in it goes sideways too, and the arrow keys do the same
  await page.getByRole("slider", { name: "Zoom" }).fill("2");
  await drag(page, 50, 0);
  expect(await off(page)).toEqual([50, 0]);
  await page.locator(".me-place").press("ArrowLeft");
  expect(await off(page)).toEqual([38, 0]);
  await page.locator("[data-place='cancel']").click();
  await expect(page.locator(".me-place")).toHaveCount(0);
  expect(sent).toEqual([]);
  // the page behind never moved: a drag here is not Me's own swipe
  await expect(page).toHaveURL(/\/me$/);
  await page.locator("[data-photo-pick='cover']").setInputFiles(await picture(page, 900, 1200));
  await page.locator("[data-place='save']").click();
  await expect(page.locator(".me-place")).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0].type).toBe("image/jpeg");
  await expect(page.locator(".me-hero > .cn-cover img")).toHaveAttribute("src", /e2e-cover/);
});

test("the @name opens a small box that knows what is free", async ({ page }) => {
  const w = await open(page);
  const kept: Row[] = [];
  let mine = "ann_b";
  await page.route((url) => url.origin === FAKE_PROJECT && url.pathname === "/rest/v1/profiles", (r: Route) => {
    const url = new URL(r.request().url());
    if (r.request().method() === "PATCH") { const row = r.request().postDataJSON() as Row; kept.push(row); mine = String(row.handle); return r.fulfill({ status: 204, headers: FAKE_PROJECT_CORS }); }
    if (url.searchParams.get("select") === "handle") return r.fulfill({ json: (url.searchParams.get("handle") ?? "").includes("annbaker") ? [{ handle: "annbaker" }] : [], headers: FAKE_PROJECT_CORS });
    if ((url.searchParams.get("select") ?? "").includes("discoverable")) return r.fulfill({ json: { bio: "Teacher by day, guitar by night.", handle: mine, discoverable: true, profile_video_url: null }, headers: FAKE_PROJECT_CORS });
    return r.fallback();
  });
  await page.locator(".me-handle").click();
  await expect(page).toHaveURL(/\/me$/);                                   // it stays on Me
  const box = page.locator("[data-username]");
  await expect(box.locator("[data-says]")).toHaveText("This is yours");
  await box.getByRole("textbox").fill("annbaker");
  await expect(box.locator("[data-says]")).toHaveText("Somebody has that one");
  await expect(box.getByRole("button", { name: "Save" })).toBeDisabled();
  await shot(page, "username-taken");
  await box.locator("[data-ideas] button").first().click();
  await expect(box.locator("[data-says]")).toHaveText("It\u2019s free");
  await expect(box.locator("[data-old]")).toContainText("@ann_b");
  const next = await box.getByRole("textbox").inputValue();
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box).toHaveCount(0);
  expect(kept).toEqual([{ handle: next }]);
  await expect(page.locator(".me-handle")).toHaveText("@" + next);
  expect(w.saved).toEqual([]);
});

test("a press on somebody's picture asks for the Moment or the picture", async ({ page }) => {
  const photo = "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/event-images/e2e-face.png";
  await page.route(photo, async (r: Route) => r.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
  await page.route("**/api/citizens/thabo_m", (r: Route) => r.fulfill({ json: { data: { id: THABO.id, full_name: "Thabo M", avatar_url: photo, cover_url: null, bio: "", handle: "thabo_m", discoverable: true, profile_video_url: null, details: null, is_self: false, moments: [{ id: "a0000000-0000-4000-8000-000000000001", body: "Braai at six", image_url: null, created_at: day(0), expires_at: day(1) }] } } }));
  await open(page, { path: "/u/thabo_m" });
  await page.getByRole("button", { name: "Moment or picture of Thabo M" }).click();
  await expect(over(page).locator("[data-face-do]")).toHaveCount(2);
  await shot(page, "face-ask");
  await over(page).locator("[data-face-do='moment']").click();
  await expect(over(page)).toContainText("Braai at six");
  await over(page).getByRole("button", { name: "Back" }).click();
  await over(page).locator("[data-face-do='photo']").click();
  await expect(over(page).getByRole("img", { name: "The picture of Thabo M" })).toBeVisible();
  await page.keyboard.press("Escape");
  await over(page).getByRole("button", { name: "Close" }).click();
  await expect(over(page)).toHaveCount(0);
});

test("somebody's page shows what they gave, and can be followed", async ({ page }) => {
  const w = await open(page, { path: "/u/lerato" });
  const screen = page.locator("[data-citizen='lerato']");
  await expect(screen).toContainText("Sunnyside");
  await expect(screen.locator("[data-me='links'] a")).toHaveText(["lerato.example"]);
  await screen.getByRole("button", { name: "Follow" }).click();
  await expect(screen.getByRole("button", { name: "Following" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => w.follows).toEqual([{ how: "POST", followee_id: LERATO.id }]);
  await shot(page, "citizen");
});
