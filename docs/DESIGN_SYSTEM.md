# Citizens design system (working guide)

> **What this is.** The short, practical guide the Builder follows for any UI or visual issue, together with that issue's `## Design spec` comment.
> **What it is not.** It is not the measured reference. Token values, contrast ratios, the drift index and the canon decision live in [`docs/design/DESIGN.md`](design/DESIGN.md). Where the two differ, `DESIGN.md` and the code win, and this guide gets fixed.
> **Canon.** Map v2's tokens in [`apps/connect/src/frontend/assets/map-v2.css`](../apps/connect/src/frontend/assets/map-v2.css) (sections 1 to 3). Vision's `:root` and `[data-theme='dark']` use this set (the Noir control sets `dark`). Wear keeps its own token block until the Wear part of #209. **Gold (founder, 2026-10-31):** the crown logo's colour is the one gold. Connect has it everywhere (the older look's `gold`, `gold-light`, `--gold-deep` and `gold-dark` are its roles: [`DESIGN.md`](design/DESIGN.md), section 3); Vision and Wear move in their own pull requests.

## 1. Tokens (use the names, never the values)

Component CSS reads `var(--…)` only. Raw colours and px values live in the token blocks; 0 and 1 px borders are the only exception (`mapV2Tokens.test.ts` enforces this). You can propose a new token only in an issue spec, by name, and only when nothing below fits.

| Group             | Tokens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces          | `--surface-0` (app), `--surface-1` (sheet, card), `--surface-2` (raised, placeholder), `--logo-bg` (white in both looks)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Text              | `--text-1`, `--text-2`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Gold              | `--accent` (fill, the crown logo's `#f2bd22`) with `--accent-contrast` (its label, near-black), `--accent-ink` (gold text, rings, icons: `#836100` in the light look, the crown gold in dark). Never plain gold text on white (1.74:1), never a white label on a gold fill                                                                                                                                                                                                                                                                                                                                            |
| Status            | `--ok`, `--warn` (waiting), `--error`, `--closed`, `--info`, `--plum` (a team, the Connect team's tools), `--live`: always with words, never colour alone. A soft fill is a tint of the same token                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Lines, focus, dim | `--divider`, `--focus-ring`, `--focus-w`, `--focus-offset`, `--scrim`, `--viewer-bg`, `--viewer-fg`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Spacing (4-pt)    | `--space-1` 4 · `--space-2` 8 · `--space-3` 12 · `--space-4` 16 · `--space-5` 20 · `--space-6` 24 · `--space-7` 32 · `--space-8` 48                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Radii             | `--radius-sm` 8 · `--radius-md` 12 · `--radius-lg` 20 (`--sheet-radius`) · `--radius-full`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Type              | `--fs-1/--lh-1` 12/16 · `--fs-2/--lh-2` 14/20 · `--fs-3/--lh-3` 18/24 · `--fw-regular`, `--fw-semibold` · `--font-display`, `--font-body`                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Elevation         | `--elev-1` (controls), `--elev-2` (sheets, dialogs)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Z-index           | `--z-under` -1 (a layer under its own box's content, such as the fade bar's band) · `--z-pin` 10 · `--z-controls` 20 · `--z-sheet` 120 · `--z-viewer` 300 (dialogs, viewer) · `--z-toast` 400                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Motion            | `--dur-fast` 120 · `--dur-base` 200 · `--dur-slow` 320 ms · `--ease-enter`, `--ease-exit`. JS twins: `MapV2.motion`, `MapV2.dur()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Sizes             | `--hit` 44 px (minimum target), `--avatar-peek`, `--avatar-half`, `--sheet-*`, `--pin-*`, `--hrow-card-w`, `--hrow-peek`, `--disabled-opacity`                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Category groups   | `--cat-worship`, `--cat-serve`, `--cat-culture`, `--cat-learn`, `--cat-audiences`, `--cat-business`: one muted colour per group (#210), light and dark; read through `[data-cat]` as `--cat-c`                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Glass and nav     | `--glass-bg`, `--glass-blur` (frosted controls over the map), `--nav-dim`, `--accent-soft` (the selected nav item), `--select-w` (gold ring and selection outline), `--nav-btn` 56 px, `--nav-zone`, `--explore-card-w` 280 px (the Discover page's cards)                                                                                                                                                                                                                                                                                                                                                            |
| Map-first sizes   | v4, founder 2026-10-30: `--explore-row-card-w` 236 px and `--explore-cover-ratio` 5 / 2 (the home panel's cards), `--explore-grab-h` 24 px, `--explore-head-h` 36 px, `--explore-body-min`, `--ctrl-btn` 36 px (the map's zoom and locate buttons), `--icon-sm`, `--sheet-half-h` 40dvh                                                                                                                                                                                                                                                                                                                               |
| Glass look        | December 2026 (founder, 2026-11-26 to 2026-12-21): `--theme-base` (cream `#f7f6f1` light, charcoal `#1b1c18` dark: the map's fade colour), `--theme-line` (frosted rim), `--float-bg` and `--float-blur` 22 px (a frosted panel over the map), `--float-solid` (a card on that panel, the search field), `--float-line`, `--float-glint` (the top highlight line), `--float-shadow`, `--glass-card` and `--glass-card-blur` 18 px (a preview or row card), `--radius-card` 24 px (a card, panel or preview), `--radius-inner` 16 px (a plate inside a card), `--wash` 18 % (a category colour run into a chosen card) |
| Phone foot        | `--xp-dock-h` 64 px (the nav), `--phone-fade-blur` 18 px (the fade bar and the foot fade under it), `--fade-bar-solid` 96 % and `--fade-bar-mid` 80 % (how much of `--theme-base` the fade bar holds at its foot and halfway up), `--fade-bar-mask` 62 % (drawn solid up to there, then feathered), `--xp-apps-h` 36 px (the app hero's tab row), `--xp-strip` 164 px and `--xp-strip-phone` 152 px plus the safe-area inset (the lowered Explore strip)                                                                                                                                                              |

Light is `:root` and dark is `[data-theme='dark']`. Dark is set from the phone's own setting by `app/map-v2-lib.jsx`.

**Every screen follows the look (founder, 2026-12-23).** No section may keep a light surface in the dark look.

- **Tailwind classes** (`bg-card`, `text-foreground`, `border-border`, `bg-ok/10` and the rest) read these same tokens: `apps/connect/tailwind.config.cjs`. Never write a raw colour in a class (`bg-white`, `text-[#…]`, `bg-amber-100`) or an inline style.
- **Controls** come from `window.UI` (`app/ui.jsx`), drawn as in the portal: `Button` (a 44 px pill; one flat gold for the main act), `Field`, `Input`, `Toggle`, `Segmented`, `CategoryGrid`, `Overlay` with `CloseButton`. Do not draw your own.
- **A category's colour** as words or an icon goes through `UI.catInk(hex)`, as a soft fill through `UI.tint(hex)`: the data's colours were picked for a light page.
- **Before map-v2.css has loaded** (boot, splash, sign in) the `--boot-*` tokens in `base.css` carry the look.
- **Guards:** `themeResponsive.test.ts` fails on a raw colour; `e2e/theme-responsive.spec.ts` opens the screens in both looks and fails on a light surface in the dark, or on words too faint to read. Add a new screen to it.

## 2. Layout and spacing

- **Spacing:** use only the `--space-*` scale. Inside a card, gap `--space-2` and padding `--space-3`. Between sections, `--space-5`. Page side padding is `--space-4`.
- **Type:** at most three sizes (`--fs-1` to `--fs-3`) and two weights per screen. Titles use `--fs-3` semibold, body `--fs-2`, meta `--fs-1` in `--text-2`.
- **Radii:** only 8, 12, 16 (`--radius-inner`), 20, 24 (`--radius-card`) or full.
- **Icons:** one family (`window.Icon`, `app/icons.jsx`), stroke 2.
- **Copy:** every Map v2 string goes in `app/map-v2-strings.jsx`. Write South African English in sentence case, 12 words or fewer per label.

## 3. Cards

There is one anatomy everywhere (#222): **media → category chip → title → meta → excerpt → actions**. A slot is left out when its data is missing, never shown empty.

- **Box:** `--surface-1`, 1px `--divider`, `--radius-md`, padding `--space-3`.
- **Title:** clamped to 2 lines. **Excerpt:** clamped to 3 lines.
- **Category:** an 8 px dot in the category's `hex` (decorative) plus its **label** in `--fs-1` / `--text-2`. The label carries the meaning, so no category colour has to pass contrast. Use the category icon only in an avatar disc or on a pin. With no category, show the `kind` label.
- **Variants:**

  | Variant         | Media and meta                                                     |
  | --------------- | ------------------------------------------------------------------ |
  | `text` (news)   | optional 16:9 image; "posted ago"                                  |
  | `image`         | 16:9 `cover`                                                       |
  | `video`         | 16:9 poster + 44 px play disc on `--scrim`; never autoplay         |
  | `audio` / radio | 56 px artwork + "Listen"; "Live" in words with `--live`            |
  | `event`         | 56 px date block on `--surface-2`; starts-in, place, hosts         |
  | `listing`       | 56 px logo on `--logo-bg`; category, open state in words, distance |

- **Whole-card tap:** when there is one destination, make the card a `<button>` or `<a>` named by the title plus meta. Hover `--surface-2`, pressed `scale(0.97)`, shared focus ring. Inner actions sit in an action row outside it.
- **Images:** keep the aspect ratio in the box (`aspect-ratio`) so nothing shifts. If an image fails, drop it or show a neutral tile. Never show a broken-image icon.

### Sideways rows

A list that grows with the Contributor's activity (News, Nearby) is **one row of cards that scrolls sideways**, never a stack that makes the sheet endless. `app/map-v2-row.jsx` (`MapV2Row.Row`) lays out whatever cards it is given; it does not know the variants.

- **Size rule:** every card has the **same width**, `min(--hrow-card-w, row width − --hrow-peek)`, and the row is as tall as its tallest card. Portrait cards (text, image, video) keep their media on top; landscape cards (listing, event, audio) keep it on the left. One card alone fills the width. The next card always peeks at the edge, so no arrow is needed to say "more".
- **Cap and See all:** at most 10 cards are drawn (the newest). With more, a header shows "Newest 10 of N" and **See all N**, which opens the same cards as the plain vertical list in place (`aria-expanded`, **Show fewer** returns). No dialog, route or history entry. A list that can never exceed the cap (Nearby holds 8) has no See all.
- **Snap:** `scroll-snap-type: x mandatory`, cards snap to their start, `scroll-padding-inline` is the sheet gutter. The row bleeds to the sheet's edge so a card slides under the screen edge.
- **Keyboard and screen reader:** the wrapper is a `role="region"` with a name; cards stay real buttons in their order, Tab walks them and the browser scrolls the focused one into view. There is no roving tabindex and no trap.
- **Arrows:** Previous and Next appear only on a fine pointer and only while the row overflows. They use `aria-disabled` at the ends (never `disabled`, so focus is not lost) and move a whole number of cards. They glide unless `prefers-reduced-motion: reduce` (decided in the script; the stylesheet never sets `scroll-behavior`).
- **Touch:** a scroller ends the `touch-action` chain, so the row and everything in it use `--mv2-ta-row`, which is the sheet's `--mv2-ta` plus `pan-x`. A vertical swipe is still the sheet's or the page's. Also `overscroll-behavior-x: contain`. Check any change with real touch (`e2e/support/touch.ts`), not a mouse.

### Category colour (#210)

Every category belongs to exactly one **group**, and each group has one muted colour token. Gold is never a category colour: it stays the brand and the selection colour. The mapping lives in `app/map-v2-explore.jsx` (`GROUP_OF`; a unit test checks that every event category, place category and Contributor type is in it).

| Group       | Pill               | Light     | Dark      | Holds                                                                                          |
| ----------- | ------------------ | --------- | --------- | ---------------------------------------------------------------------------------------------- |
| `worship`   | Churches & worship | `#6e5a8f` | `#b3a2d6` | worship and prayer, church services, conferences, churches and ministries                      |
| `serve`     | Serve & care       | `#3f7a6a` | `#86c2b0` | outreach, community upliftment, care and recovery, health, safe spaces, retreat, clinic, rehab |
| `culture`   | Culture & fun      | `#a65a3c` | `#e0a084` | markets, sport and recreation, arts, social gatherings, media                                  |
| `learn`     | Learn & grow       | `#46699a` | `#93b3e0` | education and equipping, marriage and family, training                                         |
| `audiences` | Audiences          | `#9a4f72` | `#dc9cbb` | men, women, youth, kids, members only                                                          |
| `business`  | Business           | `#66713a` | `#b5c27f` | Christian businesses, hospitality and cafés, retail                                            |

- Each is at least 4.4:1 on the card, the raised surface and the app background in light, and at least 6.8:1 in dark (`scripts/map-v2/contrast.mjs`). It is still decoration: the category **name** carries the meaning.
- On a card the colour is a dot, a 1 px outline on the category chip and a `--select-w` top edge. Pass `cat` (the group) to `MapV2Card`. On a pill it is a dot.

### The Explore panel (#210; version 4, founder 2026-10-30)

The map home's bottom panel (`app/map-v2-explore.jsx`): a handle, then "Explore" and "See all", then the shared sideways row (above) of cards (`--explore-row-card-w`, a flatter picture, tighter padding: about a fifth less of the screen than the first version): cover photo (or a neutral tile with the category icon), category chip, name, and distance in km. Nearest first, at most 20. The home screen has **no pill row over the map**: the categories live in this panel.

- **Categories:** "Explore" is a switch (a chevron turns over; `aria-expanded`). It swaps the cards for a list of compact rows, two across, scrolled vertically inside the same box (so the panel is exactly as tall for either): All, the six groups with their dots, Events, Ideas; a check marks what is on (never colour alone). A pick filters the cards and the pins and goes back to the cards; Ideas is a switch beside them and leaves the list open. What the panel is filtered to is named beside the title. Escape goes back.
- **A pin tap** scrolls the row to that listing's card and outlines it in gold (`--accent-ink`, `--select-w`); a gold badge over its picture says "Tap again to open" (it takes no space, so the row never resizes) and the card carries aria-current. If the listing was further than the row's 20, it is added at the end, so no other card moves. Nothing opens.
- **A card tap chooses it**: the same outline and badge, the **row stays exactly where it is** (no scroll, no reshuffle: the ranking is held while a listing is chosen), and the map eases to its pin, kept clear of the search bar and the panel, and never left zoomed out past 14.
- **The second tap on the chosen card** opens the listing pull-up (below). It never moves the map, and closing it returns to the very same panel and map. The panel hides while the listing is open (it stays mounted, so focus returns to the card). **Only one bottom area ever shows.**
- **The handle** (tap, or a short swipe down or up) lowers the panel to its title strip and raises it again. A pin tap raises it.
- **The map's zoom, un-zoom and locate buttons** (`--ctrl-btn`, 36 px) are hidden on a phone while the panel is up and come back when it is lowered; the Map nav (the clean map) and a laptop (room and a mouse) always show them. Only those two groups hide: the "Online in this area" globe is a feature and stays. The credit and the MapTiler logo are never hidden.
- The panel reports its height as `--explore-h`, so the logo, the credit and the "frame the data" padding stay clear of it.
- **See all** opens the Discover page (below). The card itself is `MapV2Explore.cardFor`, shared by both: never copy it.

### The app hero and the fade bar (founder, 2026-12-21; stage 1 built 2026-12-22; stages 2 and 3 built 2026-12-23)

The Explore strip opens with one tab per app of the Citizens Economy (`app-tabs`, `role="tablist"`): **Connect**, **Wear**, then the Coming apps **Learn**, **Impact** and **Move**.

- **Connect** is the map itself. Its tab shows the Where to… tiles and rows exactly as before, with no filter.
- **Any other app** is a focus of its own (`{ kind: 'app', id }`, like a Where to… tile). The map keeps only the Connect listings that app is about, matched through a Where to… tile (Wear: the Shop tile, `retail-shopping` and `christian-businesses`). The panel shows them as cards, nearest first, and the row's last card (`app-end`, `--pp-square`, an `--accent` fill with its `--accent-contrast` label) opens the full app at `https://219.co.za/citizens/<app>` in a new tab. With nothing nearby, the panel says so and still shows that card.
- An app's pins are Connect's own listings. No new kind of Connect listing is made for an app (founder lock, 2026-12-07).
- **A window into Wear.** After Connect's shops, Wear's row shows Wear's brands and its community's concepts as Wear shows them: a square picture in a light frame (`wear-tile`, `--pp-square`, `--surface-0`, a `--xp-tile-line` border) with the name under it. A brand shows its latest photo; with none, its first letter stands in. A tile made by one of Wear's seed accounts carries a Demo label (`app-demo`). Every tile opens Wear. Only what Wear shares without a sign-in is read (the brand list, each brand's page and the concepts), once per page, the first time the tab opens, through Connect's own `GET /api/wear-window`, which reads Wear on the server (Wear's API sends no CORS headers, so a browser read worked only on 219.co.za; founder, 2026-12-23: "I don't see Wear images integrated"). Wear's feed needs a sign-in, so it stays in Wear.
- **A Coming app** (Learn, Impact, Move) is not built yet. Its tab carries a quiet "Coming" label (`app-soon`). Its focus works like Wear's, from Connect's own listings: Learn is the Learn tile, Impact is the Serve and Ideas tiles, Move is the Run tile. Its last card has no link: it asks "I would use this" (a button, `data-want`), and once answered it reads "Thanks, you are counted" and is disabled.
- **Counting interest.** A tab chosen counts once per visit (`sessionStorage`), and "I would use this" counts once per device (`localStorage`). The tab already chosen never counts. The app sends only the app and the kind (`tab` or `want`) to `POST /api/app-interest`, which rate-limits each address and writes `public.app_interest` (migration 224) with the service role. No person, device or address is kept. A failed count is ignored and never blocks the tab. The founder reads the totals with `select app, kind, count(*) from public.app_interest group by app, kind;`.
- The tabs are the Where to… tabs' frosted plates (`--xp-tile`, `--xp-tile-on` when chosen), one `--xp-apps-h` row high, with a `--hit` tap area. The row took the place of the old "Where Christians…" lead, so the strip grew by 12 px. Five tabs outgrow a phone, so the row scrolls sideways. It is a full `--hit` tall, so no tab's tap area is clipped, and negative margins keep it to one `--xp-apps-h` row.
- Words: `MapV2Strings.explore.apps` (`label`, `coming`, `want`, `wanted`, `demo`, and per app `name`, `empty`, `endTitle`, `endLine`, `endButton`). Code: `APPS`, `appMatches`, `appUrl`, `noteApp`, `loadWearWindow` in `app/map-v2-explore.jsx`; the map's filter in `app/home.jsx`.

**The fade bar (phone).** The nav (Me, Map, Do, Explore) is a full-width band of `--theme-base` glass, blurred by `--phone-fade-blur`. It is `--fade-bar-solid` at the foot, `--fade-bar-mid` halfway up and clear at the top, where a mask (`--fade-bar-mask`) feathers it into the map. It replaced the floating pill (`--glass-bg`, `--radius-full`) on phones. It keeps the pill's height (`--xp-dock-h`) and rides exactly where the pill rode: at rest above the foot, above the strip's top edge, hidden in a focus and under the pin carousel. Under the resting nav, the foot fade (`phone-pull`) continues the band to the screen's edge. Wide screens keep the pill.

### A listing in the pull-up, and photos in pins (founder, 2026-12-23)

- **Colour behind a listing.** Behind a listing opened in the pull-up (`sheet-splash`), the listing's own cover photo is blurred and brightened into a wash of its colours (`--sheet-splash-blur`, `--sheet-splash-sat`, `--sheet-splash-bright`: 1.45 light, 1 dark). It runs the full width of the pull-up, from the top of the listing down to the "Connecting the Kingdom" rule, fading in at its top and out over its last fifth. Above the listing's photo it carries on into the raised carousel's top bar: the sheet hands its photo and colour to the carousel (`--peek-glow`, `--peek-glow-c`), whose own layer (`--pp-glow-h` tall) fades in over the bar, so there is no line where the listing starts; the app measures the rule's place again whenever the listing changes size. A veil of `--theme-base` sits over it (`--sheet-splash-veil`: 40% light, 66% dark), so the words keep their contrast in both looks. With no photo, it takes the category's colour (`--cat-c`, gold when there is none). It is decorative: hidden from screen readers, never takes a tap, and uses a filter on the photo, not a `backdrop-filter`, so it is not redrawn while the map pans. The photo's pixels are never read.
- **Foot card rows.** Every card row at the screen's foot (a Where to… or app focus) sits `--card-foot` (8 px: the 2 px hairline + 6 px) above the screen's edge, and the pin carousel 5 px higher still (`--pp-foot`, 13 px). The chosen card keeps its full size while its neighbours shrink (pin carousel 0.88, a focus row 0.94 once a card is chosen), so it reads a little larger without growing past the row.
- **Where a chosen pin lands.** Every way of choosing a pin (a pin tap, a card, a filter, Where to…, an app tab) brings it to the middle of the screen, or, when the resting panel covers the middle, to the middle of what is left between the top bar and the panel (`centreOffset` in `app/map.jsx`). The panel is measured at rest (the home's `--explore-h`), never mid-slide, so a pin chosen from the raised panel lands where it will be seen once the panel lowers.
- **Photos in pins.** A pin's picture fills its whole disc, over the coloured ring (`inset: 0`, `object-fit: cover`, no padding), when it is a photo; the corner badge keeps the category's colour. A photo is a person's picture, or a listing's own cover photo (an event's picture). A Contributor's logo stays whole (`contain`, padded). Code: `isPhoto` in `app/map-v2-pins.jsx`.
- **A tap on empty map.** With anything open (the pin carousel, search, a chosen pin, the Explore pull-up), a tap on empty map folds everything back to the crown alone, as before. With nothing open, the next tap, whenever it comes, opens the Explore pull-up at its Where to… strip (founder, 2026-12-23: "2nd untimed map tap opens the explore pull-up"). It waits 320 ms (`BARE_OPEN_WAIT` in `app/home.jsx`) so a double tap only zooms the map. A wide screen already rests on its strip, so there the tap only folds.

### The Contributor portal (founder, 2026-12-23)

`/dashboard` looks like the Contributor's own full profile, with the tools inside it (`app/portal.jsx`; the rules it reads by, tested without a page, are in `app/portal-lib.jsx`).

- **One hero for every page:** `window.PageHero` (`app/page-hero.jsx`) draws the background layers, the round picture (or a plate: a place's category icon, an event's day), the name, one line, who runs it, the buttons and the switcher from the data it is given. The Contributor's, the place's and the event's full pages, the portal and the map's pull-up (`size: 'pull'`) all use it. A page that wants this top passes its own sections; it does not draw a second hero.
- **Five sections:** Today, Page, Social, People, Numbers. Each has its own background and tint, set by `data-atmosphere` and the `--pt-*` tokens, and fades from one to the next like the profile's. The switcher follows section 5 (Tabs).
- **Addresses:** `/dashboard/<section>` for a section, and `/dashboard/<tool>` for a pull-up that opens on it. The list is `DASHBOARD_TABS` in `app/routes.jsx`; where each one lands is `DESTINATIONS` in `portal-lib.jsx`. Every old address of the dashboard still lands on its tool.
- **Pull-ups:** a tool opens as a pull-up over its section, in one stack: ✕, Escape and Back close the top one and return to what is under it, with its scroll kept. Focus stays in, the page behind is `inert`, and focus goes back to the row that opened it.
- **Events, past ones too:** a row opens the event's own pull-up with its numbers, Edit, Post an update, and Cancel or Restore. The Calendar (Today) marks the days that have something, walks back to any month, and offers "Add an event on this day" for today and later.
- **Honest numbers:** a number that is not counted says "Not counted yet", never 0, and nothing is estimated.

### What a listing shows (founder, 2026-12-23)

The portal's Preferences pull-up edits what a page and each kind's map pull-up show: sections, buttons (two at most on a pull-up) and social rows (two at most). **Places start with everything, events with only the gallery.** The choices, their order, the defaults and the limits are rows of `display_groups` and `display_options` (migration 225); a Contributor's own choice is a row of `contributor_display`, and no row means the defaults. Pages read them with `CCPortal.shows`, `pick` and `buttons`, never with a list of their own. When the choice cannot be read, a listing shows everything it has and its first two buttons.

### The listing pull-up (founder, 2026-12-23)

What a pin's card, an Explore card and a listing's "by" line open on the map home: `ListingPullUp.PullUp` (`app/pull-up.jsx`), inside the raised pin carousel. One design for a Contributor, a place and an event.

- **Two heights:** it rests `--pp-rest` tall (66% of the screen), so a third of the map stays in view, and opens to the full height with a pull up, a tap or Enter on the handle, or the wheel. A pull down goes back one step: open to resting, resting to the cards. A change of height is not a history entry. While it rests, a vertical swipe moves the panel and a row keeps its sideways one (`--pp-ta`, `--pp-ta-row`).
- **Top to bottom:** the photo in the clear (`--pull-air`), the hero (plate or logo, name, category and distance, who runs it), four equal buttons, two lines of words, the facts, then the rows. The name and "See full page" both open the full page. Report stays at the foot.
- **Four buttons** (`app/listing-actions.jsx`, used by the full pages too): Connect, the two the Contributor chose, and More. More holds every other button the listing has, so nothing is lost; a button with nothing behind it is not listed. While the choice loads, two empty places hold the row still.
- **Facts**, only what is known: a place's hours and address; an event's time, place and counts; a Contributor's next event and place.
- **Rows** the Contributor chose, in one order: photos, events, posts, then at most two connected accounts. An empty row is not drawn. A photo opens full screen.
- **A Contributor from a listing:** the "by" line opens them in the same pull-up, and Back, Escape or a pull down returns to that listing. This is one level (one `useBackGuard` entry); opening something from there starts again at the cards.

### The place and event pages (founder, 2026-12-23)

`app/listing-pages.jsx`, on the shared hero with a sticky switcher (section 5) and a background photo of its own for each part. **Place:** Visit, What's on, Socials. **Event:** Details, Who's going, Photos. A part with nothing in it is not drawn, and with one part there is no switcher. Co-hosts are rows under "Hosted by"; the note about who sees that you are considering, and friends to nudge, are under Who's going.

### Catch us here (founder, 2026-12-23)

A Contributor who is out (a food truck, a market stall) switches it on in the portal with a spot, a pin and a finishing time (`app/pop-ups.jsx`, rules in `app/pop-ups-lib.jsx`). While it runs:

- **The pin** is their own round picture at the spot, in a turning `--live` ring that one small stall icon interrupts. Under `prefers-reduced-motion` the ring stands still. Its name for a screen reader ends in "here now".
- **The same ring and one live line** ("Here now until 14:00") show on their page, in the portal, in the map pull-up with Directions, and on a "Here now" card in Explore.
- **It ends** at its time, when they switch it off, or when enough people report "Not here any more" (the counts are in the migration). Nothing polls a person's location: the spot is the one they set.

### The Discover page (#210)

"See all" and the nav's Explore open it at `/explore` under Map v2 (`app/map-v2-discover.jsx`). The old map (`?map=v1`) shows Kingdom Exploration at that address, and `/discover` stays Kingdom Exploration everywhere (the sidebar's item).

- **Layout:** a sticky bar on the solid app background, never a blur (title, account button, the pills without Ideas), then sideways rows of the Explore card: **Near you** (closest first, at most 20), **Popular** (at most 20, with a one-line hint saying what it means), then one row per group with listings, in the groups' order, titled with the group name and its dot. Group rows hold every listing of the group, closest first; the row's own "See all N" opens past 20. An empty row is left out.
- **Pills:** All shows every row; a group keeps Near you, Popular and that group's row, each filtered to the group; Events keeps events in every row. A new pill starts at the top.
- **Popular honours the small** (VISION.md): one point per thing going on, never per amount (an event in the next 30 days, news in the last 30 days, an event live now), one card per host, and equal scores in fair turns drawn afresh each day from the listing id. No counts are shown or used.
- **Distance:** from the person (the map's position, or one silent read when the browser already allows it; the page never asks), else the map centre, else the city centre, and the words say which.
- **A card tap** opens the listing's full page at once (event, place or Contributor profile; founder 2026-10-30). The pill and every scroll position are kept on the page's own history entry (`history.state.mv2discover`) and written just before leaving, so Back restores them.
- **Touch:** outside the sheet a row keeps the browser's own touch handling (the sheet's `--mv2-ta-row` rule does not reach it), so a vertical swipe that starts on a card scrolls the page and a sideways one scrolls only that row, which snaps. The pills take `pan-x pan-y` here.

### The map sheet at half and peek, and a Place's or an Event's body (#210; version 4)

The clean map's pin opens the three-state sheet. Founder 2026-10-30: **half is a little lower (`--sheet-half-h` 40dvh, was 46)** and every listing shows the same composition there, so no card shows more or less than another: one line each for the name and the subtitle, **one row of action pills that scrolls sideways**, no bio and no sort bar, then the tab bar (a Contributor) or the facts (a Place, an Event) at the same height. Full shows everything. **Peek is the header strip and nothing else**: the content is hidden once the sheet has slid down (the peek is taller than its header on a phone with a home indicator, and the first row of actions used to show below the name).

A Place and an Event follow the Contributor's rules (`ListingBody`): the same pills (Directions, then Follow for a Place or Connect for an Event, Save or Consider, Share, Website, Call, Message the organiser), the description as the bio, the facts as a plain list (address, hours or date, counts, followers from 100), the organiser and accepted co-hosts as links, socials, and (an upcoming event, signed in) the Convince note. No white box and no second Follow button. Convince keeps a light surface (`--card-bg`) because its text is drawn for one.

## 4. Overlays, dialogs and sheets

The pattern is #216's news reader. `MapV2QR.Dialog` and `MapV2Gallery.Viewer` are being brought up to it in #223.

- **No stacked sheets on the map.** The map sheet is the only bottom sheet there (the Contributor portal has its own stack, see "The Contributor portal"). Anything opened from it or from the pull-up is a **centred dialog**, portalled into `document.body` (a fixed box inside the sheet would follow the sheet's transform).
- **Layer:** `z-index: var(--z-viewer)`. Backdrop `--scrim` (optionally blurred), card `--surface-1`, `--sheet-radius`, `--elev-2`.
- **Semantics:** `role="dialog"`, `aria-modal="true"`, `aria-labelledby` pointing at its title.
- **Focus:** on open, move focus in (to the title, or to the first control in a form). On close, return it to the element that opened the dialog, if that element `isConnected`. **Trap focus** with `inert` on `#root` plus a Tab wrap as fallback.
- **Close:** ✕ (44 px, with `aria-label`), Escape (a capture-phase listener with `stopPropagation`, so the sheet doesn't close too), Back (`useBackGuard(true, onClose)`; guards unwind newest first), and a backdrop tap (`e.target === e.currentTarget`).
- **Scroll lock:** set `overflow: hidden` on `<html>` while open and restore it on close. Scroll inside the card with `overscroll-behavior: contain`.
- **Pointer:** put `onPointerDown: e => e.stopPropagation()` on the dialog root. React portals bubble events to the sheet, which would otherwise start a drag.
- **URL:** change the address only when a route for the content already exists in `app/routes.jsx`.
- **Motion:** enter with opacity plus a `translateY(--space-3)` over `--dur-base` and `--ease-enter`. Exit is immediate.

## 5. Tabs

The pattern is #217 on the map sheet.

- **Semantics:** `role="tablist"` with `aria-label`; `role="tab"` with `aria-selected`, `aria-controls` and roving `tabIndex`; Arrow keys, Home and End; and `role="tabpanel"` with `aria-labelledby` and `tabIndex=0`.
- **Look:** the bar is `--hit` tall with a 1px `--divider` underline. The selected tab is `--text-1` with an `--accent-ink` underline.
- **The tabbed block:** the bar and panel sit in one wrapper that ends with a 1px `--divider` hairline and `--space-5` of space. Content below it never changes on a tab switch. There is no wrapper when there are no tabs.
- **Sticky:** the bar is sticky only inside its wrapper (`top: 0`, `--surface-1` background), so it leaves with the block. A tab switch while stuck snaps the block back to the top, instantly.
- **Swipe (map sheet, #210):** on touch, a sideways swipe on the block moves one tab; a sideways row inside the panel keeps its own swipe. At least 48 px, and 1.5 times more sideways than vertical; no wrap; the new panel slides in from that side over `--dur-base`.

## 6. Accessibility and mobile (standing rules for every UI PR)

- **Targets:** at least 44 × 44 px (`--hit`). Inline text links are the only exception (WCAG 2.5.8).
- **Focus:** every control shows a visible `:focus-visible` ring (`--focus-w` solid `--focus-ring`, `--focus-offset`).
- **Contrast:** text at least 4.5:1, icons, rings and borders that matter at least 3:1, in both looks. Use only the pairs that `docs/audit/contrast.md` already measures, or add the new pair to the contrast test.
- **Never colour alone:** status, category and selection always have words, a shape or a position too.
- **Reduced motion:** build motion from the `--dur-*` tokens, which collapse to 0 under `prefers-reduced-motion`. Nothing loops except the skeleton shimmer.
- **Mobile first:** use safe areas (`env(safe-area-inset-*)`) on anything fixed. Allow pinch zoom on reading surfaces. Inputs are at least 16 px so iOS doesn't zoom on focus.
- **States:** every spec covers default, hover, focus-visible, pressed, loading (a skeleton in the final box), empty, error (`role="alert"` plus a way to retry), long text and no image, as relevant.
- **Proof in the PR:** screenshots at **375, 768 and 1280 px**, in **light and dark**, attached to the PR so they show on GitHub (not linked behind a login). Plus the e2e checks the spec lists.
- **Public repo:** fixture data only. No personal names, emails or private links in code, tests, screenshots or PR text.

## 7. When to ask the Designer

1. Any UI or visual issue needs `design-ready` (a `## Design spec` comment from the Designer) before it is built.
2. The Builder builds from **this guide plus the issue's spec** and does not need a design review for work that matches them.
3. Ask for a Designer review only when the build **deviates** from the spec or this guide. That includes a new token, a new component pattern, a changed layout, or a state the spec didn't cover. To ask, comment on the PR with what differs and why.
4. Questions of brand (which gold, fonts, the logo), category lists and policy belong to the product owner, not this guide.

## 8. Navigation and pills (#210)

- **Folding nav (phone):** one round frosted button (`--nav-btn`, `--glass-bg`, a `--select-w` ring of `--accent`), bottom centre, showing the current place's icon and a small dot when anything is unread (also in its name). A tap opens a frosted bar: **Home** (the map with the Explore panel), **Explore** (the Discover page; Kingdom Exploration on the old map), **Map** (the same map, clean: no pills, no row), **Profile** (the account menu, which also lists Projects, Messages and Alerts with counts). Every item is at least `--nav-btn` square; the current one sits on `--accent-soft` with `aria-current="page"`. The map dims behind it (`--nav-dim`). It folds back after 5 s untouched, on a tap outside, Escape or Back, and on any new screen. Wide screens keep the sidebar; the old map (`?map=v1`) keeps its bar. `app/map-v2-nav.jsx`.
- **Category pills (the Discover page only):** one sideways row (`role="group"`, `aria-pressed` on each): All, Churches & worship, Events, Business, Serve & care, Culture & fun, Learn & grow, Audiences. At least `--hit` tall (the Discover page keeps them at their size). The selected pill is an `--accent` fill with its `--accent-contrast` label; the rest are `--surface-1` with a 1 px `--divider`. **On the map home the same choices are the Explore panel's category list** (see "The Explore panel"); a choice filters the cards and dims the other pins (Ideas toggles the idea pins).
- **Home controls:** search and the account button are round and frosted (`--glass-bg`), with an `--accent-ink` ring when focused or chosen.
