export interface QuotaSnapshot {
  granted: bigint;
  consumed: bigint;
  reserved: bigint;
}

export class QuotaError extends Error {
  constructor(public readonly code: "insufficient_quota" | "invalid_reservation", message: string) {
    super(message);
    this.name = "QuotaError";
  }
}

export function remainingQuota(snapshot: QuotaSnapshot): bigint {
  return snapshot.granted - snapshot.consumed - snapshot.reserved;
}

export function reserveQuota(snapshot: QuotaSnapshot, amount: bigint): QuotaSnapshot {
  if (amount <= 0n) throw new QuotaError("invalid_reservation", "Reservation must be positive");
  if (remainingQuota(snapshot) < amount) throw new QuotaError("insufficient_quota", "Token quota is insufficient");
  return { ...snapshot, reserved: snapshot.reserved + amount };
}

export function finalizeQuota(snapshot: QuotaSnapshot, reserved: bigint, actual: bigint): QuotaSnapshot {
  if (reserved <= 0n || actual < 0n || snapshot.reserved < reserved || actual > reserved) {
    throw new QuotaError("invalid_reservation", "Usage cannot exceed its reservation");
  }
  return { ...snapshot, reserved: snapshot.reserved - reserved, consumed: snapshot.consumed + actual };
}

export function releaseQuota(snapshot: QuotaSnapshot, reserved: bigint): QuotaSnapshot {
  if (reserved <= 0n || snapshot.reserved < reserved) {
    throw new QuotaError("invalid_reservation", "Reservation cannot be released");
  }
  return { ...snapshot, reserved: snapshot.reserved - reserved };
}
