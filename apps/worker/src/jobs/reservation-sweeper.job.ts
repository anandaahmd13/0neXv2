import { and, eq, lt } from "drizzle-orm";
import { quotaAccounts, quotaLedger, usageReservations, type Database } from "@gateway/db";

export async function sweepReservations(db: Database, olderThanMinutes = 15) {
  const cutoff = new Date(Date.now() - olderThanMinutes * 60_000);
  const stuck = await db.select().from(usageReservations).where(and(eq(usageReservations.status, "reserved"), lt(usageReservations.createdAt, cutoff)));
  for (const reservation of stuck) {
    await db.transaction(async (tx) => {
      const [locked] = await tx.select().from(usageReservations).where(eq(usageReservations.id, reservation.id)).for("update");
      if (!locked || locked.status !== "reserved") return;
      const [account] = await tx.select().from(quotaAccounts).where(eq(quotaAccounts.keyId, locked.keyId)).for("update");
      if (!account) return;
      const consumed = account.consumed + locked.reservedTokens;
      const reserved = account.reserved - locked.reservedTokens;
      await tx.update(quotaAccounts).set({ consumed, reserved, version: account.version + 1, updatedAt: new Date() }).where(eq(quotaAccounts.keyId, locked.keyId));
      await tx.update(usageReservations).set({ status: "unknown_usage", inputTokens: locked.reservedTokens, outputTokens: 0n, finalizedAt: new Date() }).where(eq(usageReservations.id, locked.id));
      await tx.insert(quotaLedger).values({ keyId: locked.keyId, reservationId: locked.id, type: "finalize", amount: -locked.reservedTokens, balanceAfter: account.granted - consumed - reserved, reason: "unknown_usage_timeout" });
    });
  }
  return stuck.length;
}
