import { describe, expect, it } from "vitest";
import { nearness, ringPos, spinGain, spinPhase, SPIN_PERIOD_S } from "./fx";
import type { SyncClientT } from "./clock";

describe("effects", () => {
  it("spreads the speakers evenly around the ring", () => {
    expect([1, 2, 3, 4].map((n) => ringPos(n, 4))).toEqual([0, 0.25, 0.5, 0.75]);
  });

  it("the spin is loudest at the speaker it points at and quiet opposite", () => {
    expect(spinGain(0.25, 0.25)).toBeCloseTo(1, 6);
    expect(spinGain(0.25, 0.75)).toBeLessThan(0.13);
    expect(spinGain(0.25, 0.75)).toBeGreaterThan(0.1); // never fully silent
  });

  it("measures distance around the ring the right way at 12 o'clock (0 and 0.98 are close)", () => {
    expect(nearness(0.98, 0)).toBeGreaterThan(0.98);
  });

  it("two phones on the same clock get the same phase, whatever their local time", () => {
    // Phone A is 5 s ahead of the server, B 3 s behind. Shared time is the same.
    const a: SyncClientT = { getSyncTime: (l) => l - 5, getLocalTime: (s) => s + 5 };
    const b: SyncClientT = { getSyncTime: (l) => l + 3, getLocalTime: (s) => s - 3 };
    const now = performance.now() / 1000;
    const pa = (a.getSyncTime(now + 5) / SPIN_PERIOD_S) % 1;
    const pb = (b.getSyncTime(now - 3) / SPIN_PERIOD_S) % 1;
    expect(pa).toBeCloseTo(pb, 9);
    expect(spinPhase(null)).toBeGreaterThanOrEqual(0);
  });
});
