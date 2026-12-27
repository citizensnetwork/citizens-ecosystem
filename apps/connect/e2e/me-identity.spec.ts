import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";
import { clearOfCrown, crownOf } from "./support/crown";

// ════════════════════════════════════════════════════════════════════
//  Me: who you are here as, and the box you share from (founder, 2026-12-26). One person who runs one organisation, edits a second
//  and looks at a third. What is shared goes out under the chosen name and no other, a draft stays with the one it was written for,
//  and each role is only offered what the database lets it do.
// ════════════════════════════════════════════════════════════════════

const ANN = { id: "66666666-6666-4666-8666-666666666666", email: "ann@owner.example", fullName: "Ann Baker" };
const org = (n: string, full_name: string, contributor_slug: string, contributor_kind: string, category: string, bio: string) =>
  ({ id: `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`, full_name, contributor_slug, contributor_kind, category, bio, contributor_status: "approved", contributor_hidden: false, deleted_at: null, physical_address: "12 Burnett Street, Hatfield, Pretoria" });
const KETTLE = org("1", "Copper Kettle Coffee", "copper-kettle", "business", "food-hospitality", "Small-batch coffee from a trailer that goes where people gather.");
const HOPE = org("2", "Hope Kitchen", "hope-kitchen", "ministry", "churches-ministries", "A warm meal on Sundays.");
const CHOIR = org("3", "Jacaranda Choir", "jacaranda-choir", "ministry", "churches-ministries", "");
const PLACE = { id: "44444444-4444-4444-8444-444444444444", name: "Stillwater garden", address: "Brooklyn, Pretoria", latitude: -25.77, longitude: 28.23, status: "published", category: "parks", created_at: "2026-01-01T00:00:00Z" };
const EVENT = { id: "e0000000-0000-4000-8000-000000000001", title: "Coffee at the market", category: "food-hospitality", description: "", date: new Date(Date.now() + 3 * 86_400_000).toISOString(), location: "Hatfield", status: "published", visibility: "public", contributor_id: KETTLE.id, created_by: ANN.id, created_at: "2026-12-01T00:00:00Z" };

test.use({ bypassCSP: true, viewport: { width: 390, height: 844 } });

type Row = Record<string, unknown>;
async function open(page: Page, seats: { org: Row; role: string }[] = [{ org: KETTLE, role: "owner" }, { org: HOPE, role: "editor" }, { org: CHOIR, role: "viewer" }], dark = false) {
  const wrote: { table: string; row: Row }[] = [];
  const updates: { path: string; as: string | undefined; body: Row }[] = [];
  let notes: Row[] = [];
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: ANN, profile: { role: "citizen", contributor_status: "not_applied" } });
  if (dark) await page.addInitScript(() => localStorage.setItem("citizens-theme", "dark"));
  await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [PLACE] } }));
  await page.route(/\/api\/contributor\/[\w-]+\/team$/, (r: Route) => r.fulfill({ json: { members: [
    { id: "m1", member_id: ANN.id, role: "owner", status: "active", member: { full_name: ANN.fullName, avatar_url: null } },
    { id: "m2", member_id: "x", role: "editor", status: "pending", member: { full_name: "Jess Botha", avatar_url: null } }], volunteers: [] } }));
  await page.route(/\/api\/events\/[^/]+\/updates$/, (r: Route) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: { updates: [] } });
    const body = r.request().postDataJSON() as Row;
    updates.push({ path: new URL(r.request().url()).pathname, as: r.request().headers()["x-contributor-id"], body });
    return r.fulfill({ json: { update: { id: "u1", body: body.body, created_at: new Date().toISOString() }, told: 4 } });
  });
  const table = (name: string, answer: (r: Route, url: URL) => unknown) => page.route((url) => url.origin === FAKE_PROJECT && url.pathname === `/rest/v1/${name}`, (r: Route) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fallback();
    if (req.method() === "POST") {
      const row = req.postDataJSON() as Row;
      wrote.push({ table: name, row });
      const saved = { id: `${wrote.length}`.padStart(8, "0") + "-0000-4000-8000-000000000000", created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86_400_000).toISOString(), status: name === "place_posts" ? "pending" : "published", visibility: "public", ...row };
      if (name === "moments") notes = [saved, ...notes];
      return r.fulfill({ status: 201, json: saved, headers: FAKE_PROJECT_CORS });
    }
    if (req.method() === "DELETE" && name === "moments") notes = notes.filter((n) => n.id !== (new URL(req.url()).searchParams.get("id") ?? "").replace("eq.", ""));
    return r.fulfill({ json: answer(r, new URL(req.url())), headers: FAKE_PROJECT_CORS });
  });
  const mine = (url: URL, key: string) => (url.searchParams.get(key) ?? "").replace("eq.", "");
  await table("team_memberships", () => seats.map((s) => ({ contributor_id: s.org.id, role: s.role })));
  await table("contributors", () => seats.map((s) => s.org));
  await table("events", (_r, url) => (mine(url, "contributor_id") === KETTLE.id ? [EVENT] : []));
  await table("news_posts", () => []);
  await table("place_posts", (_r, url) => (mine(url, "place.contributor_id") === KETTLE.id && mine(url, "status") === "pending" ? [{ id: "f0000000-0000-4000-8000-000000000001", body: "Lovely morning here", image_url: null, image_alt: null, status: "pending", created_at: new Date().toISOString(), author: { full_name: "Jess Botha" }, place: { id: PLACE.id, name: PLACE.name, contributor_id: KETTLE.id } }] : []));
  await table("moments", (_r, url) => notes.filter((n) => (mine(url, "contributor_id") ? n.contributor_id === mine(url, "contributor_id") : n.author_id === mine(url, "author_id"))));
  await page.goto("/me");
  await expect(page.locator(".me-page")).toContainText("Ann Baker", { timeout: 20_000 });
  return { wrote, updates };
}
const as = (page: Page, id: string) => page.locator(`[data-as='${id}']`);
const box = (page: Page) => page.locator("[data-share-as]");
const words = (page: Page) => box(page).locator("textarea");
/** One line until it is pressed (founder's drawing, 2026-12-26). */
const openBox = async (page: Page) => { await words(page).focus(); await expect(box(page)).toHaveAttribute("data-open", ""); };
const kindNow = (page: Page) => box(page).getAttribute("data-kind-now");
const turn = (page: Page, way: "on" | "back" = "on") => box(page).locator(`[data-turn='${way}']`).click();
/** Every way to share, by going once round with the arrow. */
async function kinds(page: Page) {
  await openBox(page);
  const all = [await kindNow(page)];
  for (let i = 0; i < 8; i++) {
    await turn(page);
    const k = await kindNow(page);
    if (k === all[0]) return all;
    all.push(k);
  }
  return all;
}
async function choose(page: Page, kind: string) {
  await openBox(page);
  for (let i = 0; i < 4 && (await kindNow(page)) !== kind; i++) await turn(page);
  await expect(box(page)).toHaveAttribute("data-kind-now", kind);
}
const send = (page: Page) => box(page).locator("button[type='submit']");

test("Me opens as the person, whatever they run, and a note is theirs", async ({ page }) => {
  const world = await open(page);
  await expect(page.locator("[data-as]")).toHaveCount(4);
  await expect(as(page, "me")).toHaveAttribute("aria-pressed", "true");
  await expect(as(page, HOPE.id)).toContainText("On the team");
  // the switch, then About me, then the box to share from (founder, 2026-12-26)
  expect(await page.locator(".me-as, .me-about, .me-share").evaluateAll((l) => l.map((e) => e.classList[0]))).toEqual(["me-as", "me-about", "me-share"]);
  // one line with the question in it, and the camera; nothing else until it is pressed (founder, 2026-12-26)
  await expect(words(page)).toHaveAttribute("placeholder", "What\u2019s happening, Ann?");
  await expect(box(page).getByRole("button")).toHaveCount(1);
  await expect(box(page).getByRole("button", { name: "Add a photo" })).toBeVisible();
  await expect(send(page)).toHaveCount(0);
  expect(await kinds(page)).toEqual(["note", "gather", "event", "place"]);
  await expect(send(page)).toHaveText("Share note");
  // with no words yet it does not send, and a press goes to what is missing
  await expect(send(page)).toHaveAttribute("aria-disabled", "true");
  await send(page).dispatchEvent("click");
  await expect(words(page)).toBeFocused();
  expect(world.wrote).toEqual([]);
  // the example is their own words, and grey while there are none (founder, 2026-12-26)
  await expect(page.locator(".me-example b")).toHaveText("Ann");   // the initials in the picture are not part of the name
  await expect(page.locator(".me-example i")).toHaveCount(1);
  await expect(page.locator(".me-hero-plate[data-up]")).toHaveCount(0);
  await words(page).fill("First rain of the summer");
  await expect(page.locator(".me-example small")).toHaveText("First rain of the summer");
  await expect(page.locator(".me-example i")).toHaveCount(0);
  await send(page).click();
  await expect(page.locator(".me-hero-plate[data-up]")).toHaveCount(1);   // the gold ring, for as long as the note is up
  await expect(page.locator("[data-note]")).toContainText("First rain of the summer");
  expect(world.wrote).toEqual([{ table: "moments", row: { author_id: ANN.id, body: "First rain of the summer", image_url: null } }]);
  await expect(words(page)).toHaveValue("");
  await expect(box(page)).not.toHaveAttribute("data-open");       // one line again
});

test("one press speaks for the organisation, under its name only", async ({ page }) => {
  const world = await open(page);
  await words(page).fill("Only for my friends");
  await as(page, KETTLE.id).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(KETTLE.full_name);
  // what it says about itself stands where About me stood (founder, 2026-12-26)
  await expect(page.locator(".me-about")).toContainText("About us");
  await expect(page.locator(".me-about")).not.toContainText("About me");
  await expect(page.locator(".me-as > p")).toHaveText("You’re speaking for Copper Kettle Coffee");
  await expect(words(page)).toHaveValue("");                 // what she wrote as herself stays hers
  await expect.poll(() => kinds(page)).toEqual(["moment", "post", "update", "event"]);
  await words(page).fill("The kettle is on");
  await expect(send(page)).toHaveText("Share moment");
  await send(page).click();
  await expect(page.locator("[data-note]")).toContainText("The kettle is on");
  expect(world.wrote).toEqual([{ table: "moments", row: { contributor_id: KETTLE.id, body: "The kettle is on", image_url: null } }]);

  await choose(page, "update");
  await expect(page.locator(".me-example b").last()).toHaveText(EVENT.title);
  await words(page).fill("We moved to the shade");
  await send(page).click();
  await expect.poll(() => world.updates).toEqual([{ path: `/api/events/${EVENT.id}/updates`, as: KETTLE.id, body: { body: "We moved to the shade" } }]);

  await as(page, "me").click();
  await expect(words(page)).toHaveValue("Only for my friends");
  await expect(page.locator("[data-note]")).toHaveCount(0);   // the organisation's Moment is not hers
});

test("'or post as yourself' takes the words along, and nothing goes out on the way", async ({ page }) => {
  const world = await open(page);
  await as(page, KETTLE.id).click();
  await words(page).fill("I love this place");
  await page.locator("[data-share='self']").click();
  await expect(as(page, "me")).toHaveAttribute("aria-pressed", "true");
  await expect(words(page)).toHaveValue("I love this place");
  await as(page, KETTLE.id).click();
  await expect(words(page)).toHaveValue("");
  expect(world.wrote).toEqual([]);
});

test("an editor posts for the organisation; a Moment and a post's photos are its owner's", async ({ page }) => {
  const world = await open(page);
  await as(page, HOPE.id).click();
  await expect(page.locator(".me-as > p")).toHaveText("You’re helping Hope Kitchen");
  expect(await kinds(page)).toEqual(["post", "event"]);
  await expect(box(page).getByRole("button", { name: "Add a photo" })).toHaveCount(0);
  await words(page).fill("Soup is ready on Sunday.");
  await expect(send(page)).toHaveAttribute("aria-disabled", "true");   // a post has a title
  await box(page).getByLabel("Title").fill("Sunday soup");
  await send(page).click();
  await expect.poll(() => world.wrote.map((w) => w.table)).toEqual(["news_posts"]);
  expect(world.wrote[0].row).toMatchObject({ contributor_id: HOPE.id, title: "Sunday soup", body: "Soup is ready on Sunday." });
});

test("a viewer is told they can look, and is offered no way to speak for it", async ({ page }) => {
  await open(page);
  await as(page, CHOIR.id).click();
  await expect(page.locator(".me-about")).toContainText("About us");
  await expect(page.locator(".me-about button")).toHaveCount(0);
  await expect(page.locator("[data-door='portal']")).toBeVisible();
  await expect(page.locator(".me-share")).toContainText("but not post for it");
  await expect(page.locator(".me-share textarea")).toHaveCount(0);
  await expect(page.locator(".me-org").getByText("New event")).toHaveCount(0);
  await page.locator("[data-share='self']").click();
  await openBox(page);
  await expect(send(page)).toHaveText("Share note");
});

test("a few words on a place wait for its owner", async ({ page }) => {
  const world = await open(page);
  await choose(page, "place");
  await words(page).fill("So quiet in the mornings");
  const find = box(page).getByLabel("Which place?");
  await find.fill("nowhere");
  await expect(page.locator(".me-example [role='status']")).toHaveText("No place here has that name.");
  await find.fill("still");
  await page.locator(`[data-place='${PLACE.id}']`).click();
  await expect(page.locator("#me-share-why")).toHaveText("Up once Stillwater garden says yes");
  await send(page).click();
  await expect.poll(() => world.wrote).toEqual([{ table: "place_posts", row: { place_id: PLACE.id, author_id: ANN.id, body: "So quiet in the mornings" } }]);
});

test("what the person plans is theirs, even with an organisation on screen a moment ago", async ({ page }) => {
  const world = await open(page);
  await as(page, KETTLE.id).click();
  await expect(page.locator(".me-org")).toContainText(EVENT.title);
  await as(page, "me").click();
  await choose(page, "event");
  await words(page).fill("Bring a blanket.");
  await send(page).click();
  const start = page.getByRole("dialog");
  await expect(start).toBeVisible();
  await expect(start.locator("[data-copy]")).toHaveCount(0);  // the organisation's events are not hers to copy from here
  // the whole form, the way she would fill it in
  await start.getByRole("button", { name: /^Start from scratch/ }).click();
  await page.getByRole("textbox", { name: "What is it called?" }).fill("Picnic");
  await page.locator("input[type='date']").fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
  await page.locator("input[type='time']").first().fill("10:00");
  await page.getByPlaceholder("Where is it held?").fill("The botanical garden");
  await page.getByRole("dialog").last().locator("[data-kind]").first().click();
  await page.getByRole("button", { name: "See your event" }).click();
  await expect(page.locator("[data-mv2='studio-stage']")).toContainText("Bring a blanket.");
  await expect(page.locator("[data-mv2='studio-stage']")).not.toContainText(KETTLE.full_name);
  await page.getByRole("button", { name: "Put it on the map", exact: true }).click();
  await expect(page.getByRole("dialog").last()).toContainText("It goes up under Ann Baker.");
  await page.getByRole("button", { name: "Put it on the map now" }).click();
  await expect.poll(() => world.wrote.filter((w) => w.table === "events").length).toBe(1);
  expect(world.wrote.find((w) => w.table === "events")!.row).toMatchObject({ title: "Picnic", description: "Bring a blanket.", contributor_id: null, created_by: ANN.id });
  // it is on her own calendar, and the organisation's events are not
  await page.goto("/me");
  await expect(page.locator(".me-page")).toContainText("Ann Baker");
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await expect(page.locator(".mc-cal")).not.toContainText(EVENT.title);
});

test("the organisation's corner: what is next, its team, and one door to the portal, which opens on the same one", async ({ page }) => {
  await open(page);
  await as(page, KETTLE.id).click();
  const corner = page.locator(".me-org");
  await expect(corner).toContainText(EVENT.title);
  await expect(corner).toContainText("Jess Botha");
  // the same order as her own page: the switch, a few words about it, the box, then what comes up, who is on it, the quiet corner
  expect(await page.locator(".me-as, .me-about, .me-share").evaluateAll((l) => l.map((e) => e.classList[0]))).toEqual(["me-as", "me-about", "me-share"]);
  await expect(page.locator(".me-about [data-me='bio']")).toHaveText(`\u201c${KETTLE.bio}\u201d`);
  await expect(corner.locator("h2")).toHaveText(["Waiting for Copper Kettle", "Coming up", "The team", "The quiet corner"]);
  await page.locator("[data-door='portal']").click();
  await expect(page.locator("[data-screen='dashboard']").getByRole("heading", { name: KETTLE.full_name }).first()).toBeVisible();
  await page.goBack();
  await expect(as(page, KETTLE.id)).toHaveAttribute("aria-pressed", "true");
});

test("a visitor's post waiting on an organisation's place is counted on Me, and opens where it can be answered", async ({ page }) => {
  await open(page);
  await as(page, KETTLE.id).click();
  await page.locator(".me-org").getByRole("button", { name: /^Posts from visitors/ }).click();
  await expect(page.locator("[data-screen='dashboard'] [data-waiting='posts']")).toContainText("Lovely morning here");
});

test("a photo straight from a phone's camera goes up with the words", async ({ page }) => {
  const world = await open(page);
  const sizes: number[] = [];
  await page.route("**/api/media/upload", (r: Route) => { sizes.push((r.request().postDataJSON() as { size: number }).size); return r.fulfill({ json: { bucket: "photos", path: "p/one.jpg", token: "t", publicUrl: "https://photos.example/one.jpg" } }); });
  await page.route(`${FAKE_PROJECT}/storage/**`, (r: Route) => r.fulfill({ json: { Key: "p/one.jpg" }, headers: FAKE_PROJECT_CORS }));
  await words(page).fill("Look at this sky");
  const bytes = await box(page).locator("input[type='file']").evaluate(async (input: HTMLInputElement) => {
    // noise is the hardest picture there is to make small
    const c = document.createElement("canvas");
    c.width = 3000;
    c.height = 4000;
    const pen = c.getContext("2d")!;
    const tile = pen.createImageData(500, 500);
    for (let i = 0; i < tile.data.length; i++) tile.data[i] = i % 4 === 3 ? 255 : Math.floor(Math.random() * 256);
    for (let x = 0; x < 3000; x += 500) for (let y = 0; y < 4000; y += 500) pen.putImageData(tile, x, y);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.95));
    const list = new DataTransfer();
    list.items.add(new File([blob], "IMG_1.jpeg", { type: "image/jpeg" }));
    input.files = list.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return blob.size;
  });
  expect(bytes).toBeGreaterThan(5 * 1024 * 1024);              // over what a photo may be, as it leaves the camera
  await expect(box(page).locator(".me-example > img")).toBeVisible();
  await expect(box(page).getByRole("button", { name: "Take the photo off" })).toBeVisible();
  await send(page).click();
  await expect.poll(() => world.wrote.length).toBe(1);
  expect(world.wrote[0]).toEqual({ table: "moments", row: { author_id: ANN.id, body: "Look at this sky", image_url: "https://photos.example/one.jpg" } });
  expect(sizes).toHaveLength(1);
  expect(sizes[0]).toBeLessThan(5 * 1024 * 1024);
});

test("a gathering opens as the Let's it was started from, with the words in it", async ({ page }) => {
  await open(page);
  await choose(page, "gather");
  await words(page).fill("Bring a mug.");
  await expect(send(page)).toHaveAttribute("aria-disabled", "true");   // which one is not chosen yet
  await box(page).locator("[data-starter]").first().click();
  await send(page).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).not.toContainText(KETTLE.full_name);
});

test("somebody who runs nothing sees no switch, only the box", async ({ page }) => {
  await open(page, []);
  await expect(page.locator(".me-as")).toHaveCount(0);
  await openBox(page);
  await expect(send(page)).toHaveText("Share note");
});

test("a swipe across the button brings the next way to share, and never presses it", async ({ page }) => {
  const world = await open(page);
  await openBox(page);
  await words(page).fill("Not yet");
  // by hand, from where the button really is: it may stand below the fold, and what is over it loads a moment later
  const swipe = async (from: number, to: number) => {
    await send(page).hover();
    const b = (await send(page).boundingBox())!;
    const y = b.y + b.height / 2;
    await page.mouse.move(b.x + from, y);
    await page.mouse.down();
    await page.mouse.move(b.x + (from + to) / 2, y, { steps: 3 });
    await page.mouse.move(b.x + to, y, { steps: 3 });
    await page.mouse.up();
  };
  await swipe(130, 40);
  await expect(box(page)).toHaveAttribute("data-kind-now", "gather");
  await page.waitForTimeout(300);
  await swipe(40, 130);
  await expect(box(page)).toHaveAttribute("data-kind-now", "note");
  await page.waitForTimeout(400);
  await expect(page).toHaveURL(/\/me$/);                             // the page's own swipe, back to the map, stays out of it
  await expect(words(page)).toHaveValue("Not yet");
  expect(world.wrote).toEqual([]);
});

test("what is up now opens with everything that can be done with it", async ({ page }) => {
  const world = await open(page);
  await as(page, KETTLE.id).click();
  await expect(words(page)).toHaveAttribute("placeholder", /Copper Kettle/);
  await words(page).fill("Cinnamon buns till ten");
  await send(page).click();
  await page.locator("[data-note]").click();
  const sheet = page.getByRole("dialog", { name: "Your moment" });
  await expect(sheet).toContainText("Cinnamon buns till ten");
  await expect(sheet.locator("[data-note-do]")).toHaveText([/^See it on your page/, /^Share/, /^Keep it as a post/, "Take it down"]);      // no place of its own, so no map
  await sheet.locator("[data-note-do='keep']").click();
  await expect.poll(() => world.wrote.map((w) => w.table)).toEqual(["moments", "news_posts"]);
  expect(world.wrote[1].row).toMatchObject({ contributor_id: KETTLE.id, title: "Cinnamon buns till ten", body: "Cinnamon buns till ten" });
  await expect(sheet.locator("[data-note-do='keep']")).toHaveCount(0);   // it is one now
  await sheet.locator("[data-note-do='down']").click();
  await sheet.getByRole("button", { name: "Keep it", exact: true }).click();
  await sheet.locator("[data-note-do='down']").click();
  await sheet.getByRole("button", { name: "Yes, take it down" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-note]")).toHaveCount(0);
});

for (const dark of [false, true]) {
  test(`fits a phone and a wide screen, ${dark ? "dark" : "light"}`, async ({ page }, info) => {
    await open(page, undefined, dark);
    for (const [name, width] of [["phone", 390], ["small", 340], ["wide", 1280]] as const) {
      await page.setViewportSize({ width, height: 844 });
      for (const [who, id] of [["me", "me"], ["owner", KETTLE.id], ["editor", HOPE.id]] as const) {
        await as(page, id).click();
        await page.waitForTimeout(350);
        expect(await page.locator(".connect-scroll").evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
        await page.locator(".connect-scroll").evaluate((e) => { e.scrollTop = 0; });
        // on a phone the picture reaches the top and both sides, and the crown and Settings stand over it, on one line (founder, 2026-12-26 and 2026-12-27)
        if (width < 768) {
          const crown = (await page.locator(".cn-phone-crown").boundingBox())!;
          const gear = (await page.locator("[data-me='gear']").boundingBox())!;
          const picture = (await page.locator(".me-hero > :first-child").boundingBox())!;
          const scroller = (await page.locator(".connect-scroll").boundingBox())!;
          await expect(page.locator("img[src*='citizens-crown']").filter({ visible: true })).toHaveCount(1);
          expect([Math.round(picture.x), Math.round(picture.y), Math.round(picture.width)]).toEqual([0, 0, width]);
          expect(Math.round(crown.y)).toBe(Math.round(gear.y));
          expect(crown.y + crown.height).toBeLessThan(picture.y + picture.height);
          expect(scroller.y + scroller.height).toBeLessThanOrEqual(844 + 1);
        }
        await page.screenshot({ path: info.outputPath(`${name}-${who}.png`) });
        await page.locator(".connect-scroll").evaluate((e) => { e.scrollTop = 620; });
        await openBox(page);
        await page.waitForTimeout(400);
        expect(await page.locator(".connect-scroll").evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
        await page.screenshot({ path: info.outputPath(`${name}-${who}-2.png`) });
      }
    }
  });
}

for (const dark of [false, true]) {
  test(`signed in, the crown is the map's own on Me, for an organisation too, and on Explore and Do, ${dark ? "dark" : "light"} (founder, 2026-12-27)`, async ({ page }, info) => {
    await open(page, undefined, dark);
    const look = dark ? "dark" : "light";
    const seen = async (name: string) => { await page.waitForTimeout(450); await info.attach(`crown-${look}-${name}`, { body: await page.screenshot(), contentType: "image/png" }); return crownOf(page); };
    const mine = await seen("me");
    await clearOfCrown(page, "[data-me='gear']");
    await as(page, KETTLE.id).click();
    await expect(page.locator(".me-hero[data-org]")).toBeVisible();
    expect(await seen("organisation")).toEqual(mine);
    // a sheet over Me has the whole screen: the crown steps aside with the nav
    await page.locator("[data-me='gear']").click();
    await expect(page.locator(".me-sheet")).toBeVisible();
    await expect(page.locator(".cn-phone-crown")).toBeHidden();
    await page.locator("[data-me='back']").click();
    await expect(page.locator(".cn-phone-crown")).toBeVisible();
    for (const [path, ready] of [["/explore", "[data-screen='explore'] .ex-h1"], ["/do", "[data-mv2='do-words'] h1"], ["/", "[data-screen='discover']"]] as const) {
      await page.goto(path);
      await expect(page.locator(ready).first()).toBeVisible({ timeout: 20_000 });
      expect(await seen(path.slice(1) || "map"), path).toEqual(mine);
    }
  });
}

test("a press on their picture asks for the Moment or the picture, and only whoever may change a logo is offered it (founder, 2026-12-27)", async ({ page }) => {
  await open(page);
  await expect(page.locator(".me-avatar")).toHaveAccessibleName("Change your profile photo");
  await words(page).fill("First rain of the summer");
  await send(page).click();
  await expect(page.locator(".me-avatar")).toHaveAccessibleName("Your moment or picture");
  await page.locator(".me-avatar").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator("[data-face-do='moment']")).toContainText("First rain of the summer");
  await expect(sheet.locator("[data-face-do='photo']")).toBeVisible();
  await sheet.locator("[data-face-do='moment']").click();
  await expect(page.getByRole("dialog").locator("[data-note-do='down']")).toBeVisible();
  await page.locator("[data-me='back']").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // an organisation: its owner changes both, an editor the logo, a viewer nothing
  await as(page, KETTLE.id).click();
  await expect(page.locator(".me-hero > button.cn-cover")).toHaveAccessibleName("Add a cover photo");
  await expect(page.locator(".me-hero-face")).toHaveAccessibleName("Change the logo");
  await as(page, HOPE.id).click();
  await expect(page.locator(".me-hero-face")).toHaveAccessibleName("Change the logo");
  await expect(page.locator(".me-hero > button.cn-cover")).toHaveCount(0);
  await as(page, CHOIR.id).click();
  await expect(page.locator(".me-hero-face")).toHaveCount(0);
});
