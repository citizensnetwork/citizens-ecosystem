/**
 * Sealing Meta tokens and signing OAuth state (src/lib/social/crypto.ts, migration 210).
 * A sealed token must never open for another listing, with another key, or after any change; a signed value must
 * never verify after a change or past its expiry; and nothing must throw on rubbish input.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { nonce, openToken, sealToken, signPayload, socialTokenKey, verifySigned } from "@/lib/social/crypto";

const KEY = randomBytes(32);
const A = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const B = "b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22";
afterEach(() => vi.unstubAllEnvs());

describe("socialTokenKey", () => {
  it("is a 32-byte key from base64, else null", () => {
    vi.stubEnv("SOCIAL_TOKEN_KEY", KEY.toString("base64"));
    expect(socialTokenKey()?.equals(KEY)).toBe(true);
    vi.stubEnv("SOCIAL_TOKEN_KEY", randomBytes(16).toString("base64"));
    expect(socialTokenKey()).toBeNull();
    vi.stubEnv("SOCIAL_TOKEN_KEY", "");
    expect(socialTokenKey()).toBeNull();
  });
});

describe("sealToken / openToken", () => {
  it("round-trips, in the stored format, and never contains the token", () => {
    const sealed = sealToken("EAAB-page-token", A, KEY);
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain("EAAB");
    expect(openToken(sealed, A, KEY)).toBe("EAAB-page-token");
  });

  it("a fresh IV every time: the same token seals differently", () => {
    expect(sealToken("t", A, KEY)).not.toBe(sealToken("t", A, KEY));
  });

  it("does not open for another listing, with another key, or after a change", () => {
    const sealed = sealToken("EAAB-page-token", A, KEY);
    expect(openToken(sealed, B, KEY)).toBeNull();
    expect(openToken(sealed, A, randomBytes(32))).toBeNull();
    const body = sealed.slice(3);
    const flipped = body.slice(0, -2) + (body.at(-2) === "A" ? "B" : "A") + body.at(-1);
    expect(openToken("v1." + flipped, A, KEY)).toBeNull();
  });

  it("is null for rubbish, never a throw", () => {
    for (const v of [null, undefined, "", "v1.", "v2.abc", "plain-token", "v1.%%%", "v1.AAAA"]) expect(openToken(v, A, KEY)).toBeNull();
  });
});

describe("signPayload / verifySigned", () => {
  const NOW = 1_800_000_000_000;
  it("verifies its own payload until it expires", () => {
    const v = signPayload({ c: A, n: "x", exp: NOW + 60_000 }, KEY);
    expect(verifySigned(v, KEY, NOW)).toMatchObject({ c: A, n: "x" });
    expect(verifySigned(v, KEY, NOW + 60_000)).toBeNull();
  });

  it("refuses a changed payload, a changed signature, another key, or the wrong shape", () => {
    const v = signPayload({ c: A, exp: NOW + 60_000 }, KEY);
    const [body, mac] = v.split(".");
    const other = Buffer.from(JSON.stringify({ c: B, exp: NOW + 60_000 })).toString("base64url");
    expect(verifySigned(`${other}.${mac}`, KEY, NOW)).toBeNull();
    // Corrupt a middle base64url char (the last char can decode to the same 32 bytes — flaky on CI/main).
    const i = Math.floor(mac.length / 2);
    const flipped = mac.slice(0, i) + (mac[i] === "A" ? "B" : "A") + mac.slice(i + 1);
    expect(verifySigned(`${body}.${flipped}`, KEY, NOW)).toBeNull();
    expect(verifySigned(v, randomBytes(32), NOW)).toBeNull();
    for (const bad of [null, "", "abc", "a.b.c", ".x", "x".repeat(3000)]) expect(verifySigned(bad, KEY, NOW)).toBeNull();
  });

  it("the state key is not the token key: a token sealed with KEY does not pass as a signature", () => {
    expect(verifySigned(sealToken("t", A, KEY), KEY, NOW)).toBeNull();
  });

  it("nonce is URL-safe and random", () => {
    expect(nonce()).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(nonce()).not.toBe(nonce());
  });
});
