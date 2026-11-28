import { defineConfig, devices } from "@playwright/test";
import root from "./playwright.config";

export default defineConfig({
  ...root,
  globalTimeout: 180_000,
  projects: [
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1280, height: 900 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 900 } } },
  ],
});
