# How search finds Connect

Google, Bing and AI search read a page's own HTML. Connect draws its screens in the browser, so since 30 December 2026 the words are in the page before the script runs.

| What | Where |
| --- | --- |
| Every word search reads: titles, descriptions, headings, About, category names, the town and the limits | `config/search-words.json` |
| The map, Explore, Do, Let's, Kingdom Projects | written at build time (`scripts/build-frontend.js`, `scripts/search-head.js`) |
| `/c/<name>`, `/p/<id>`, `/e/<id>` | `src/app/api/page`: the app's page with the listing's name, words, links and data block in it, the same for everybody |
| `/browse`, `/browse/<kind>`, `/browse/<kind>/<category>`, `/about` | `src/app/api/browse`: plain pages, no script needed |
| `/sitemap.xml` | `src/app/api/sitemap`; named by the front door's `robots.txt` (`apps/hub/config/hub-config.js`) |

A shared link (WhatsApp, Facebook, X, Slack) is drawn from the same page: the name, the first of their words, and the picture of the look chosen in the page editor (`contributors.page_plain`, `place_looks`). There is no separate answer for link readers.

## The rules

- A demo listing (`src/lib/demoOwner.ts`), an event that is over, a listing with fewer than `ownWords` characters of its own, and one with no organisation behind it open for people and carry `noindex`.
- An organisation kept for trying Connect out is named by id in `testOrganisations` (`config/search-words.json`): it works in the app, and search never hears of it, its places, events or services. Take the id out when it becomes real.
- `/browse` shows the real listings themselves (`browse.shown` of each kind) and fills as they join. `/about` says only what works today; what is planned is called planned. Its longer story is on the front door's pages (`apps/hub/src/lib/content.ts`), and it links there instead of repeating them.
- A category list is offered to search from `openToSearch.category` real listings. Below that it opens, carries `noindex`, and nothing links to it.
- Titles use the words people type ("Christian events in Pretoria"). The Kingdom phrases are the tagline and the voice of About.
- No phone number, e-mail address or person's name is read from a listing for these pages. The one number on them is our own business number, `contact.whatsapp` in the config, shown on About. A service offered by a person, not an organisation, is left out.
- Never repeat or hide words to rank. Google's spam policies name keyword stuffing, lists of towns, doorway pages and hidden text.
- The words behind the boot screen use the phone's own font. In a web font they fetched 27 KB before the scripts and put the guest button about 140 ms later on slow 4G (`cold-entry.spec.ts` keeps it within 3 s).
- No `llms.txt`: Google says it does not use one.

## Still open

- Buttons, not links, lead from one listing to another inside the app. The links in the served page cover search; real links in the app would also give people "open in a new tab".
- Many photos in the app have an empty `alt`.
- Events and places have ids in their address, Contributors have names.
- A list for each town, once listings stand in more than one.
