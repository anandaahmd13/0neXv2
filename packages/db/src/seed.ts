import { hash } from "argon2";
import { createDatabase, packageVersions, packages, users } from "./index.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");

const { db, client } = createDatabase(databaseUrl);
const defaultPackages = [
  ["10m", "Starter", 10_000_000n, 49_000n],
  ["25m", "Builder", 25_000_000n, 109_000n],
  ["50m", "Scale", 50_000_000n, 199_000n],
  ["75m", "Pro", 75_000_000n, 279_000n],
  ["100m", "Max", 100_000_000n, 349_000n],
] as const;

for (const [sortOrder, [slug, name, tokenQuota, priceIdr]] of defaultPackages.entries()) {
  const [pkg] = await db.insert(packages).values({ slug, name, tokenQuota, priceIdr, sortOrder }).onConflictDoUpdate({
    target: packages.slug,
    set: { name, tokenQuota, priceIdr, sortOrder, isActive: true, updatedAt: new Date() },
  }).returning();
  if (pkg) {
    await db.insert(packageVersions).values({ packageId: pkg.id, version: pkg.version, name, tokenQuota, priceIdr }).onConflictDoNothing();
  }
}

if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
  const passwordHash = await hash(process.env.ADMIN_PASSWORD, { type: 2, memoryCost: 65_536, timeCost: 3 });
  await db.insert(users).values({ username: process.env.ADMIN_USERNAME.toLowerCase(), passwordHash, role: "admin", displayName: "Administrator" }).onConflictDoNothing();
}

await client.end();
