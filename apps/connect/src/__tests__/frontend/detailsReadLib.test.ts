/**
 * "Paste it once" (`src/frontend/app/details-read-lib.tsx`; founder, 2026-12-29), read with the very words migrations 227, 234 and 236
 * ship. The texts are the kinds of thing people keep: a flyer, a Facebook page, an old message, a footer.
 */
import { describe, it, expect } from "vitest";
import { loadFrontend } from "./support/loadFrontend";
import { TABLES } from "./support/tagBook";
import { HOLIDAYS, LINES } from "./support/lineBook";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const CCTags = loadFrontend("tags-lib.tsx").CCTags as Any;
const MapV2Time = loadFrontend("map-v2-time.tsx").MapV2Time;
const CCDetails = loadFrontend("listing-details.tsx").CCDetails;
const CCStudio = loadFrontend("studio-lib.tsx", { MapV2Time, EventExtras: loadFrontend("event-extras.tsx").EventExtras, CCTags, CCDetails }).CCStudio as Any;
const ListingLines = loadFrontend("listing-lines.tsx", { CCDetails, MapV2Time }).ListingLines;
const L = loadFrontend("details-lib.tsx", { CCStudio, CCDetails, MapV2Time, ListingLines, CCTags }).CCDetailsList as Any;
const R = loadFrontend("details-read-lib.tsx", { CCStudio, CCDetails, CCTags, CCDetailsList: L, ListingLines }).CCDetailsRead as Any;

const tags = CCTags.bookOf(TABLES.tag_groups, TABLES.tags, TABLES.tag_rules, TABLES.listing_hints);
const book = L.bookOf(LINES.listing_line_kinds, LINES.listing_line_choices, LINES.listing_rechecks, HOLIDAYS);
const know = ["Parking", "Step-free", "Kids welcome", "Wi-Fi", "Toilets", "Food there", "Power backup", "Quiet corner"].map((label) => ({ id: label.toLowerCase().replace(/\W/g, "_"), label }));
const accounts = ["instagram", "facebook", "youtube", "tiktok", "x", "linkedin", "whatsapp"].map((key) => ({ key, label: key }));
const known = (type: string, category: string) => ({ type, category, tags, know, book, accounts });
const read = (t: string, type = "place", category = "hospitality-cafes") => R.read(t, known(type, category)) as Any;

describe("opening hours", () => {
  it.each([
    ["Open Mon to Fri 7:00 to 15:00 and Saturdays 7:00 to 13:00.", "Mon-Fri 07:00-15:00, Sat 07:00-13:00"],
    ["Mon - Fri: 08h00 - 17h00\nSat: 08h00 - 13h00\nSun: closed", "Mon-Fri 08:00-17:00, Sat 08:00-13:00"],
    ["We are open weekdays 8 to 5", "Mon-Fri 08:00-17:00"],
    ["Tuesday to Sunday, 9am till 4.30pm", "Tue-Sun 09:00-16:30"],
    ["Daily 06:00\u201322:00", "Mon-Sun 06:00-22:00"],
    ["Mon, Wed & Fri 9am - 1pm", "Mon 09:00-13:00, Wed 09:00-13:00, Fri 09:00-13:00"],
    ["8:00-16:00 (Mon-Thu)", "Mon-Thu 08:00-16:00"],
    ["We never close: open 24/7", "Open 24 hours"],
  ])("%s", (text, hours) => {
    expect(read(text).hours).toBe(hours);
    expect((MapV2Time as Any).parseHours(hours)).not.toBeNull();
  });
  it("says nothing when there are none", () => {
    expect(read("Every month 8 to 10 people come on Monday").hours).toBeUndefined();
    expect(read("Hello there")).toEqual({});
  });
});

describe("how to be reached", () => {
  it("knows a number for calling from one for WhatsApp", () => {
    expect(read("Call or WhatsApp 012 555 0148")).toMatchObject({ phone: "012 555 0148", whatsapp: "012 555 0148" });
    expect(read("Tel: 012 555 0148, WhatsApp: 082 555 0199")).toMatchObject({ phone: "012 555 0148", whatsapp: "082 555 0199" });
    expect(read("082 555 0199 (WhatsApp only)")).toMatchObject({ whatsapp: "082 555 0199" });
    expect(read("082 555 0199 (WhatsApp only)").phone).toBeUndefined();
    expect(read("+27 12 555 0148")).toMatchObject({ phone: "+27 12 555 0148" });
    expect(read("https://wa.me/27825550199")).toMatchObject({ whatsapp: "+27825550199" });
  });
  it("sorts the web addresses", () => {
    const x = read("www.corneroven.co.za, facebook.com/corneroven, @corneroven on Instagram. Menu: corneroven.co.za/menu. Book a table at corneroven.co.za/bookings.");
    expect(x).toMatchObject({ website: "www.corneroven.co.za", booking: "corneroven.co.za/bookings", accounts: { facebook: "https://facebook.com/corneroven", instagram: "@corneroven" }, lines: { menu: { words: "https://corneroven.co.za/menu" } } });
  });
  it("gives an organisation its e-mail, and never takes an address for a website", () => {
    const x = read("Write to Hello@hopefm.co.za", "contributor", "media-broadcasting");
    expect(x.email).toBe("hello@hopefm.co.za");
    expect(x.website).toBeUndefined();
    expect(read("Write to hello@corneroven.co.za").email).toBeUndefined();
  });
  it("does not take the end of one sentence and the start of the next for a web address", () => {
    expect(read("Come to the kitchen.We bake daily.").website).toBeUndefined();
  });
});

describe("the rest", () => {
  it("a caf\u00e9's old message fills most of its list", () => {
    const x = read("Corner Oven, 12 Church Street, Arcadia. Parking at the back, free WiFi, kids welcome, and tables on the stoep. We bake sourdough and cakes to order. We started in 2011 with an oven out of a school kitchen.");
    expect(x).toMatchObject({ address: "12 Church Street, Arcadia", know: ["parking", "kids_welcome", "wi_fi"], lines: { seating: { picks: ["Stoep"] } }, story: { history: "We started in 2011 with an oven out of a school kitchen." } });
    expect(x.offers).toEqual(["Cakes to order", "Sourdough"]);
    expect(x.tags).toContain("coffee-food");
    expect(x.tags).not.toContain("church");
  });
  it("a church's service times are times, not opening hours", () => {
    const x = read("Family service, Sundays at 09:00. Evening service Sunday 18:00. Youth on Fridays 7pm. English and Afrikaans. Nursery and teens.", "place", "churches-ministries");
    expect(x.hours).toBeUndefined();
    expect(x.lines.services.times).toEqual([{ n: "Family service", d: [6], t: "09:00", e: "" }, { n: "Evening service", d: [6], t: "18:00", e: "" }, { n: "Youth", d: [4], t: "19:00", e: "" }]);
    expect(x.lines.languages.picks).toEqual(["English", "Afrikaans"]);
    expect(x.lines.kids.picks).toEqual(["Nursery", "Teens"]);
  });
  it("a radio station's frequency, stream and shows", () => {
    const x = read("Hope FM. 98.2 FM in Pretoria, listen live at hopefm.co.za/stream or hopefm.co.za. Saturday Breakfast, Saturdays at 07:00.", "contributor", "media-broadcasting");
    expect(x.lines).toMatchObject({ tune: { words: "98.2 FM in Pretoria" }, live: { words: "https://hopefm.co.za/stream" }, shows: { times: [{ n: "Saturday Breakfast", d: [5], t: "07:00", e: "" }] } });
    expect(x.website).toBe("hopefm.co.za");
  });
  it("a show has its days and its end", () => {
    const x = read("Morning Drive, weekdays 6 to 9am. The Midday Mix, Monday to Friday 12:00 to 14:00. Night Shift, Fridays and Saturdays 22:00 to 02:00. Sunday Songs, every Sunday 9am.", "contributor", "media-broadcasting");
    expect(x.lines.shows.times).toEqual([
      { n: "Morning Drive", d: [0, 1, 2, 3, 4], t: "06:00", e: "09:00" }, { n: "Midday Mix", d: [0, 1, 2, 3, 4], t: "12:00", e: "14:00" },
      { n: "Night Shift", d: [4, 5], t: "22:00", e: "02:00" }, { n: "Sunday Songs", d: [6], t: "09:00", e: "" }]);
  });
  it("when something is on is not when the door is open, and the other way round", () => {
    const x = read("Church office hours: Monday to Friday 8:00 to 16:00. Prayer evening, Wednesdays 18:00 to 19:30.", "place", "churches-ministries");
    expect(x.hours).toBe("Mon-Fri 08:00-16:00");
    expect(x.lines.services.times).toEqual([{ n: "Prayer evening", d: [2], t: "18:00", e: "19:30" }]);
  });
  it("asks nothing of a kind that has no such line", () => {
    expect(read("98.2 FM in Pretoria").lines).toBeUndefined();
  });
});

describe("putting it in", () => {
  const draft = (form: Any) => ({ form: { ...CCStudio.formOf("place", { id: "new" }), category: "hospitality-cafes", ...form }, story: { history: "" }, offers: [], services: null, buttons: null, lines: {}, closed: [], skip: ["book"], right: [] });
  it("adds to lists, keeps a pinned address, and says which lines changed", () => {
    const was = draft({ address: "1 Old Road", lat: -25, lng: 28, details: { cost: "", costWords: "", booking: "", know: ["toilets"] }, socials: { instagram: "@mine" } });
    const { draft: now, lines } = R.put(read("9 New Street. Parking. Open weekdays 8 to 5. @other on Instagram. Book at oven.co.za/book"), was, "place", { tags: 8 });
    expect(now.form).toMatchObject({ address: "1 Old Road", openHours: "Mon-Fri 08:00-17:00", socials: { instagram: "@mine" }, details: { know: ["toilets", "parking"], booking: "oven.co.za/book" } });
    expect(lines.sort()).toEqual(["book", "hours", "know"]);
    expect(now.skip).toEqual([]);
    expect(was.form.openHours).toBe("");
  });
  it("changes nothing when it is all there already", () => {
    const was = draft({ openHours: "Mon-Fri 08:00-17:00" });
    expect(R.put(read("Open weekdays 8 to 5"), was, "place", { tags: 8 }).lines).toEqual([]);
  });
});
