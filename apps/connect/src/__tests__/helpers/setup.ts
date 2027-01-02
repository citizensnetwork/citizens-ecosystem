import "@testing-library/jest-dom/vitest";

// The frontend screens read their words from window.WORLD and the apps from window.CITIZENS,
// which src/frontend/engine-world.js sets before any screen loads (engine step E7).
import { citizensApps, citizensWorld } from "../frontend/support/loadFrontend";

if (typeof window !== "undefined") {
  Object.assign(window, { WORLD: citizensWorld, CITIZENS: citizensApps });
}
