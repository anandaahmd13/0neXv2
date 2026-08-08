import { and, eq, gt, isNull } from "drizzle-orm";
import { apiKeys, keyLifecycleEvents, keyReactivationGrants, quotaAccounts, quotaLedger, type Database } from "@gateway/db";
import { generateApiKey } from "@gateway/auth";

const DAY_MS = 24 * 60 * 60 * 1_000;

export class KeyLifecycleError extends Error {
  constructor(public readonly code: "not_found" | "expired" | "revoked" | "reactivation_required") {
    super(code);
  }
}

export class KeyLifecycleService {
  constructor(private readonly db: Database, private readonly hashSecret: string) {}

  async issue(userId: string, label: string, quota: bigint, actorId: string) {
    const generated = generateApiKey(this.hashSecret);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + DAY_MS);

    const key = await this.db.transaction(async (tx) => {
      const [created] = await tx.insert(apiKeys).values({
        userId, label, digest: generated.digest, prefix: generated.prefix, lastFour: generated.lastFour,
        activatedAt: now, expiresAt,
      }).returning();
      if (!created) throw new Error("Failed to issue API key");
      await tx.insert(quotaAccounts).values({ keyId: created.id, granted: quota });
      await tx.insert(quotaLedger).values({ keyId: created.id, type: "grant", amount: quota, balanceAfter: quota, actorId, reason: "initial_package" });
      await tx.insert(keyLifecycleEvents).values({ keyId: created.id, actorId, event: "issued", metadata: { expiresAt: expiresAt.toISOString() } });
      return created;
    });

    return { key, secret: generated.secret };
  }

  async topUp(keyId: string, quota: bigint, actorId: string, now = new Date()) {
    return this.db.transaction(async (tx) => {
      const [key] = await tx.select().from(apiKeys).where(eq(apiKeys.id, keyId)).for("update");
      if (!key) throw new KeyLifecycleError("not_found");
      if (key.status === "revoked") throw new KeyLifecycleError("revoked");

      const active = key.status === "active" && key.expiresAt > now;
      let reactivated = false;
      if (!active) {
        const [grant] = await tx.select().from(keyReactivationGrants).where(and(
          eq(keyReactivationGrants.keyId, key.id),
          isNull(keyReactivationGrants.usedAt),
          gt(keyReactivationGrants.endsAt, now),
        )).for("update");
        if (!grant) throw new KeyLifecycleError("reactivation_required");
        const expiresAt = new Date(now.getTime() + DAY_MS);
        await tx.update(keyReactivationGrants).set({ usedAt: now }).where(eq(keyReactivationGrants.id, grant.id));
        await tx.update(apiKeys).set({ status: "active", activatedAt: now, expiresAt, updatedAt: now }).where(eq(apiKeys.id, key.id));
        reactivated = true;
      }

      const [account] = await tx.select().from(quotaAccounts).where(eq(quotaAccounts.keyId, key.id)).for("update");
      if (!account) throw new Error("Quota account missing");
      const granted = account.granted + quota;
      await tx.update(quotaAccounts).set({ granted, version: account.version + 1, updatedAt: now }).where(eq(quotaAccounts.keyId, key.id));
      await tx.insert(quotaLedger).values({ keyId: key.id, type: "topup", amount: quota, balanceAfter: granted - account.consumed - account.reserved, actorId, reason: reactivated ? "reactivation_topup" : "active_topup" });
      await tx.insert(keyLifecycleEvents).values({ keyId: key.id, actorId, event: reactivated ? "reactivated" : "topped_up", metadata: { quota: quota.toString() } });
      return { reactivated };
    });
  }

  async grantReactivation(keyId: string, adminId: string, durationMinutes: number, reason: string) {
    const now = new Date();
    const endsAt = new Date(now.getTime() + durationMinutes * 60_000);
    const [grant] = await this.db.insert(keyReactivationGrants).values({ keyId, grantedBy: adminId, startsAt: now, endsAt, reason }).returning();
    if (!grant) throw new Error("Failed to grant reactivation");
    await this.db.insert(keyLifecycleEvents).values({ keyId, actorId: adminId, event: "reactivation_window_granted", metadata: { endsAt: endsAt.toISOString(), reason } });
    return grant;
  }
}
