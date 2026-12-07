import { defineConfig, devices } from "@playwright/test";
import root from "./playwright.config";

// Keep the independent engine smoke independent of Chromium CDP, touch
// emulation, WebGL fixtures and the existing root and prefix gates.
export default defineConfig(root, {
  testMatch: "contributor-intake-landing.spec.ts",
  projects: [
    {
      name: "firefox",
      use: {
        ...devices["Desktop Firefox"],
        // GitHub's Firefox has WebGL2 turned off. Match that here so Back onto the map
        // is tested on the same blank-canvas path, not only on a machine that can draw it.
        launchOptions: { firefoxUserPrefs: { "webgl.disabled": true } },
      },
    },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
