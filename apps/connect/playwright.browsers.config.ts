import { defineConfig, devices } from "@playwright/test";
import root from "./playwright.config";

// Keep the independent engine smoke independent of Chromium CDP, touch
// emulation, WebGL fixtures and the existing root and prefix gates.
export default defineConfig(root, {
  testMatch: "contributor-intake-landing.spec.ts",
  projects: [
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
