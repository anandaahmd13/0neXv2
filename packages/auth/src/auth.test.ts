import { describe, expect, it } from "vitest";
import { generateApiKey, hashOpaqueToken, normalizeUsername, verifyOpaqueToken } from "./index.js";

const secret = "a".repeat(32);

describe("auth primitives", () => {
  it("normalizes usernames", () => expect(normalizeUsername("  Dev_User ")).toBe("dev_user"));

  it("creates nonrecoverable API-key digests", () => {
    const key = generateApiKey(secret);
    expect(key.secret).toMatch(/^sk-[A-Za-z0-9_-]{43}$/);
    expect(key.prefix).toBe(key.secret.slice(0, 14));
    expect(key.lastFour).toBe(key.secret.slice(-4));
    expect(key.digest).toBe(hashOpaqueToken(key.secret, secret));
    expect(verifyOpaqueToken(key.secret, key.digest, secret)).toBe(true);
    expect(verifyOpaqueToken(`${key.secret}x`, key.digest, secret)).toBe(false);
  });
});
