import { describe, expect, it } from "vitest";
import { cleanName, NAME_MAX, randomName } from "./names";

describe("names", () => {
  it("picks a name from a prefix and a suffix", () => {
    expect(randomName(() => 0)).toBe("DJ Slipper");
    expect(randomName(() => 0.999)).toBe("Neon Gnome");
  });
  it("every random name fits in NAME_MAX", () => {
    for (let i = 0; i < 1000; i++) expect(randomName().length).toBeLessThanOrEqual(NAME_MAX);
  });
  it("cleans a typed name and picks a random one if it is empty", () => {
    expect(cleanName("  Ali   H  ")).toBe("Ali H");
    expect(cleanName("x".repeat(40))).toHaveLength(NAME_MAX);
    expect(cleanName("   ").length).toBeGreaterThan(3);
  });
});
