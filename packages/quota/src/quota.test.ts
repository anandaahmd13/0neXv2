import { describe, expect, it } from "vitest";
import { finalizeQuota, remainingQuota, reserveQuota } from "./index.js";

describe("quota accounting", () => {
  it("reserves and refunds unused capacity", () => {
    const initial = { granted: 1_000n, consumed: 100n, reserved: 0n };
    const reserved = reserveQuota(initial, 500n);
    expect(remainingQuota(reserved)).toBe(400n);
    const final = finalizeQuota(reserved, 500n, 320n);
    expect(final).toEqual({ granted: 1_000n, consumed: 420n, reserved: 0n });
  });

  it("never permits over-reservation", () => {
    expect(() => reserveQuota({ granted: 10n, consumed: 8n, reserved: 1n }, 2n)).toThrow("insufficient");
  });
});
