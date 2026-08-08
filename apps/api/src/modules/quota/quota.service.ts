import { eq } from "drizzle-orm";
import { quotaAccounts, quotaLedger, usageReservations, type Database } from "@gateway/db";

export class QuotaService {
  constructor(private readonly db: Database) {}

  async reserve(keyId: string, tokens: bigint, requestHash?: string, idempotencyKey?: string) {
    return this.db.transaction(async (tx) => {
      const [account] = await tx.select().from(quotaAccounts).where(eq(quotaAccounts.keyId, keyId)).for("update");
      if (!account) throw new Error("quota_account_not_found");
      const remaining = account.granted - account.consumed - account.reserved;
      if (tokens <= 0n || remaining < tokens) throw new Error("insufficient_quota");
      const [reservation] = await tx.insert(usageReservations).values({ keyId, reservedTokens: tokens, requestHash, idempotencyKey }).returning();
      if (!reservation) throw new Error("reservation_failed");
      await tx.update(quotaAccounts).set({ reserved: account.reserved + tokens, version: account.version + 1, updatedAt: new Date() }).where(eq(quotaAccounts.keyId, keyId));
      await tx.insert(quotaLedger).values({ keyId, reservationId: reservation.id, type: "reserve", amount: -tokens, balanceAfter: remaining - tokens });
      return reservation;
    });
  }

  async finalize(reservationId: string, inputTokens: bigint, outputTokens: bigint, providerRequestId?: string) {
    return this.db.transaction(async (tx) => {
      const [reservation] = await tx.select().from(usageReservations).where(eq(usageReservations.id, reservationId)).for("update");
      if (!reservation || reservation.status !== "reserved") throw new Error("invalid_reservation");
      const actual = inputTokens + outputTokens;
      if (actual > reservation.reservedTokens) throw new Error("usage_exceeds_reservation");
      const [account] = await tx.select().from(quotaAccounts).where(eq(quotaAccounts.keyId, reservation.keyId)).for("update");
      if (!account) throw new Error("quota_account_not_found");
      const consumed = account.consumed + actual;
      const reserved = account.reserved - reservation.reservedTokens;
      await tx.update(quotaAccounts).set({ consumed, reserved, version: account.version + 1, updatedAt: new Date() }).where(eq(quotaAccounts.keyId, reservation.keyId));
      await tx.update(usageReservations).set({ status: "finalized", inputTokens, outputTokens, providerRequestId, finalizedAt: new Date() }).where(eq(usageReservations.id, reservation.id));
      await tx.insert(quotaLedger).values({ keyId: reservation.keyId, reservationId, type: "finalize", amount: -actual, balanceAfter: account.granted - consumed - reserved });
      return { charged: actual, refunded: reservation.reservedTokens - actual };
    });
  }

  async release(reservationId: string, reason: string) {
    return this.db.transaction(async (tx) => {
      const [reservation] = await tx.select().from(usageReservations).where(eq(usageReservations.id, reservationId)).for("update");
      if (!reservation || reservation.status !== "reserved") return;
      const [account] = await tx.select().from(quotaAccounts).where(eq(quotaAccounts.keyId, reservation.keyId)).for("update");
      if (!account) return;
      const reserved = account.reserved - reservation.reservedTokens;
      await tx.update(quotaAccounts).set({ reserved, version: account.version + 1, updatedAt: new Date() }).where(eq(quotaAccounts.keyId, reservation.keyId));
      await tx.update(usageReservations).set({ status: "released", finalizedAt: new Date() }).where(eq(usageReservations.id, reservation.id));
      await tx.insert(quotaLedger).values({ keyId: reservation.keyId, reservationId, type: "release", amount: reservation.reservedTokens, balanceAfter: account.granted - account.consumed - reserved, reason });
    });
  }
}
