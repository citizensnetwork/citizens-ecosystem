/**
 * Connected accounts, Phase 2 (migration 210): sealing access tokens and signing OAuth state.
 *
 * - A Meta access token is a key to someone's Page. It is stored only SEALED: AES-256-GCM with a key that lives only in
 *   Vercel (SOCIAL_TOKEN_KEY, 32 random bytes, base64), a fresh 12-byte IV per seal, and the Contributor's id as
 *   additional data, so a sealed token copied onto another listing's row does not open. Format: "v1." + base64url(iv|tag|ct).
 * - OAuth state and the short "start" ticket are signed (HMAC-SHA256) with a sub-key derived from the same secret
 *   (HKDF, info "cc-social-state"), so the two uses never share a key. They carry an expiry and are checked in constant time.
 *
 * Nothing here logs, and a failure to open or verify is just null: the caller says "connect again".
 */

import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** The server's token key (32 bytes), or null when SOCIAL_TOKEN_KEY is missing or the wrong size: Meta then stays "Coming soon". */
export function socialTokenKey(): Buffer | null {
  const raw = (process.env.SOCIAL_TOKEN_KEY ?? "").trim();
  if (!raw) return null;
  try {
    const key = Buffer.from(raw, "base64");
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

/** Seal a token for one Contributor's row. */
export function sealToken(plain: string, contributorId: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(contributorId, "utf8"));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64url")}`;
}

/** Open a sealed token, or null if it is malformed, was sealed for another Contributor, or the key changed. */
export function openToken(sealed: string | null | undefined, contributorId: string, key: Buffer): string | null {
  if (typeof sealed !== "string" || !sealed.startsWith(`${VERSION}.`)) return null;
  try {
    const buf = Buffer.from(sealed.slice(VERSION.length + 1), "base64url");
    if (buf.length <= IV_BYTES + TAG_BYTES) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, IV_BYTES));
    decipher.setAAD(Buffer.from(contributorId, "utf8"));
    decipher.setAuthTag(buf.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([decipher.update(buf.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

const stateKey = (key: Buffer) => Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), "cc-social-state", 32));

/** Sign a small JSON payload. `exp` (epoch ms) is required and checked by verifySigned. */
export function signPayload(payload: Record<string, unknown> & { exp: number }, key: Buffer): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = createHmac("sha256", stateKey(key)).update(body).digest("base64url");
  return `${body}.${mac}`;
}

/** The payload of a value signed by signPayload, or null if it was changed, is malformed, or has expired. */
export function verifySigned<T extends Record<string, unknown>>(value: string | null | undefined, key: Buffer, nowMs: number = Date.now()): (T & { exp: number }) | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  const dot = value.indexOf(".");
  if (dot <= 0 || dot !== value.lastIndexOf(".")) return null;
  const body = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1), "base64url");
  const want = createHmac("sha256", stateKey(key)).update(body).digest();
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & { exp: number };
    if (!payload || typeof payload !== "object" || typeof payload.exp !== "number" || payload.exp <= nowMs) return null;
    return payload;
  } catch {
    return null;
  }
}

/** A random, URL-safe nonce. */
export const nonce = (bytes = 18) => randomBytes(bytes).toString("base64url");
