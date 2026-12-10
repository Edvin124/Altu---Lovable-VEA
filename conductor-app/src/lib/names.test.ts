import { describe, expect, it } from "vitest";
import { cleanName, NAME_MAX, randomName } from "./names";

describe("namn", () => {
  it("slumpar ett namn med förled och efterled", () => {
    expect(randomName(() => 0)).toBe("DJ Tofflan");
    expect(randomName(() => 0.999)).toBe("Neon Tomten");
  });
  it("skriver ihop Bas-namn", () => {
    const i = 12 / 14 + 0.001; // "Bas"
    expect(randomName(() => i)).toMatch(/^Bas[a-zåäö]+$/);
  });
  it("städar eget namn och ger ett slumpat om det är tomt", () => {
    expect(cleanName("  Ali   H  ")).toBe("Ali H");
    expect(cleanName("x".repeat(40))).toHaveLength(NAME_MAX);
    expect(cleanName("   ").length).toBeGreaterThan(3);
  });
});
