import { test, expect } from "@playwright/test";

test("controlled failing synthetic assertion", () => {
  expect(1).toBe(2);
});
