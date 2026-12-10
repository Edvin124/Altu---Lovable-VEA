import { describe, expect, it } from "vitest";
import { createChirp } from "@/engine";
import { delaysFromLags, findEchoesM } from "./ranging";

const SR = 48000;
const chirp = createChirp(SR);
function addAt(buf: Float32Array, tSec: number, amp: number) {
  const s = Math.round(tSec * SR);
  for (let i = 0; i < chirp.length && s + i < buf.length; i++) buf[s + i]! += chirp[i]! * amp;
}

describe("room scan", () => {
  it("finds walls at 1.5 m and 4 m from the echo", () => {
    const rec = new Float32Array(SR / 2);
    let seed = 3;
    for (let i = 0; i < rec.length; i++) rec[i] = (((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5) * 0.02;
    addAt(rec, 0.05, 1); // direct sound
    addAt(rec, 0.05 + (2 * 1.5) / 343, 0.35);
    addAt(rec, 0.05 + (2 * 4) / 343, 0.2);
    const e = findEchoesM(rec, chirp, SR);
    expect(e[0]).toBeCloseTo(1.5, 1);
    expect(e.some((d) => Math.abs(d - 4) < 0.1)).toBe(true);
  });
});

describe("acoustic sync", () => {
  it("the last one heard gets 0, the others wait for it", () => {
    expect(delaysFromLags({ a: 0.12, b: 0.05, c: 0.1 })).toEqual({ a: 0, b: 70, c: 20 });
  });
});
