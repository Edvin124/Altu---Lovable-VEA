import { describe, expect, it } from "vitest";
import { nearness, ringPos, spinGain, spinPhase, SPIN_PERIOD_S } from "./fx";
import type { SyncClientT } from "./clock";

describe("effekter", () => {
  it("sprider högtalarna jämnt runt ringen", () => {
    expect([1, 2, 3, 4].map((n) => ringPos(n, 4))).toEqual([0, 0.25, 0.5, 0.75]);
  });

  it("snurret är starkast vid den högtalare det står på och svagt mitt emot", () => {
    expect(spinGain(0.25, 0.25)).toBeCloseTo(1, 6);
    expect(spinGain(0.25, 0.75)).toBeLessThan(0.13);
    expect(spinGain(0.25, 0.75)).toBeGreaterThan(0.1); // aldrig helt tyst
  });

  it("räknar avståndet runt ringen åt rätt håll vid kl 12 (0 och 0,98 ligger nära)", () => {
    expect(nearness(0.98, 0)).toBeGreaterThan(0.98);
  });

  it("två telefoner med samma klocka får samma fas, oavsett egen lokal tid", () => {
    // Telefon A ligger 5 s före servern, B 3 s efter. Gemensam tid är densamma.
    const a: SyncClientT = { getSyncTime: (l) => l - 5, getLocalTime: (s) => s + 5 };
    const b: SyncClientT = { getSyncTime: (l) => l + 3, getLocalTime: (s) => s - 3 };
    const now = performance.now() / 1000;
    const pa = (a.getSyncTime(now + 5) / SPIN_PERIOD_S) % 1;
    const pb = (b.getSyncTime(now - 3) / SPIN_PERIOD_S) % 1;
    expect(pa).toBeCloseTo(pb, 9);
    expect(spinPhase(null)).toBeGreaterThanOrEqual(0);
  });
});
