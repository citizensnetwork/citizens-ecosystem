import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createWorld } from "@engine/config/world";
import { citizensConfiguration, citizensEntitlements } from "@engine/config/citizens";
import { APP_SLUGS, COMING_SOON, PATH_ROOT, SITE_ORIGIN } from "@citizens/ecosystem";
import { copyrightLine } from "../../../../scripts/copyright";
import words from "../../../../config/search-words.json";
import { browserJs } from "./browserJs";

/**
 * The standalone frontend (`src/frontend/app/*.tsx`) is plain
 * `React.createElement` inside IIFEs that publish onto `window`, with no build
 * step and therefore no import graph a test can hook into. Tests that pin down
 * its pure logic evaluate a file directly against a stub `window` instead.
 */
const APP_DIR = join(process.cwd(), "src/frontend/app");

/**
 * The world the app's screens read their words from (`window.WORLD`, set by
 * src/frontend/engine-world.js before any screen loads): the Citizens one.
 */
export const citizensWorld = createWorld(citizensConfiguration, citizensEntitlements);

/** The Citizens apps, as the same file sets them (`window.CITIZENS`). */
const app = (slug: string, soon: boolean) => ({ slug, href: `${SITE_ORIGIN}${PATH_ROOT}/${slug}`, soon });
export const citizensApps = { here: "connect", copyright: copyrightLine(words), apps: [...APP_SLUGS.map((s) => app(s, false)), ...COMING_SOON.map((a) => app(a.slug, true))] };

/** Evaluate one frontend IIFE against a stub `window` and return that window. */
export function loadFrontend(file: string, win: Record<string, unknown> = {}, doc?: Document) {
  if (!("WORLD" in win)) win.WORLD = citizensWorld;
  if (!("CITIZENS" in win)) win.CITIZENS = citizensApps;
  const src = readFileSync(join(APP_DIR, file), "utf8");
  // Enough of React for a module body that only DESTRUCTURES hooks at load
  // time; nothing here renders.
  const React = {
    createElement: () => null,
    useRef: () => ({ current: null }),
    useEffect: () => {},
    useState: () => [undefined, () => {}],
    useCallback: (f: unknown) => f,
    Fragment: "Fragment",
  };
  new Function("window", "React", "document", browserJs(src))(win, React, doc);
  return win as Record<string, unknown>;
}

/** The real `DATA.isMine` (is this id mine, or an organisation I own?), for a test that evaluates one screen against a stub `window`. */
export const isMine = () => (loadFrontend("data.tsx").DATA as { isMine: (app: unknown, id: unknown) => boolean }).isMine;
