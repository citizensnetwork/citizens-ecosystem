/**
 * The world this app shows: its words, its categories and its switches, from the tenant
 * configuration contract (`@engine/config`, engine step E3). Engine step E7 wires the screens
 * to it, so a screen asks the world for a word instead of holding one.
 *
 * Real ESM: the build bundles it into one hashed IIFE (`browserBundles` in
 * scripts/build-frontend.js), loaded before auth-client.js and the screens, which read
 * `window.WORLD` (`WORLD.t(key)`, `WORLD.term(key, form)`, `WORLD.configuration.categories`).
 *
 * This build carries the Citizens configuration, checked by @engine/config's own tests
 * (`citizens-parity.test.ts`). `createWorld` comes from the validation-free entry, so the
 * browser never downloads the schema library.
 */
import { createWorld } from '@engine/config/world';
import { citizensConfiguration, citizensEntitlements } from '@engine/config/citizens';
import { APP_SLUGS, COMING_SOON, PATH_ROOT, SITE_ORIGIN } from '@citizens/ecosystem';
import { copyright, owner, timeZone } from '../../config/search-words.json';
import { copyrightLine } from '../../scripts/copyright';

window.WORLD = Object.freeze(createWorld(citizensConfiguration, citizensEntitlements));

/**
 * The Citizens apps and their addresses, from the one place that knows them (@citizens/ecosystem), and which one this is.
 * `copyright`: the line under the sign-in screen and Settings (config/search-words.json). `soon`: planned, not built; its address is a "coming soon" page on the front door. Read by app/crown-block.tsx.
 */
const at = (slug, soon) => Object.freeze({ slug, href: SITE_ORIGIN + PATH_ROOT + '/' + slug, soon });
window.CITIZENS = Object.freeze({
  here: 'connect',
  copyright: copyrightLine({ copyright, owner, timeZone }),
  apps: Object.freeze(APP_SLUGS.map((slug) => at(slug, false)).concat(COMING_SOON.map((app) => at(app.slug, true)))),
});
