import argon2 from "argon2";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65_536,
    timeCost: 3,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token).digest("hex");
}

export interface GeneratedApiKey {
  secret: string;
  digest: string;
  prefix: string;
  lastFour: string;
}

export function generateApiKey(secret: string): GeneratedApiKey {
  const raw = randomBytes(32).toString("base64url");
  const plaintext = `sk-${raw}`;
  return {
    secret: plaintext,
    digest: hashOpaqueToken(plaintext, secret),
    prefix: plaintext.slice(0, 14),
    lastFour: plaintext.slice(-4),
  };
}

export function verifyOpaqueToken(token: string, expectedDigest: string, secret: string): boolean {
  const actual = Buffer.from(hashOpaqueToken(token, secret), "hex");
  const expected = Buffer.from(expectedDigest, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
