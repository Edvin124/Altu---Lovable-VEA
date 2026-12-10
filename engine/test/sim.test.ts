// Simulates two phones with different clocks, hidden latencies, noise and echo.
import { createChirp } from "../src/engine/chirp.ts";
import { findArrivals } from "../src/engine/correlate.ts";
import { twoWayDistanceM, alignDelaysMs } from "../src/engine/distance.ts";

const SR = 48000, C = 343;
const chirp = createChirp(SR);
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

function addAt(buf: Float32Array, tSec: number, amp: number) {
  const s = Math.round(tSec * SR);
  for (let i = 0; i < chirp.length && s + i < buf.length; i++) if (s + i >= 0) buf[s + i] += chirp[i] * amp;
}
function room(len: number, noise: number) {
  const b = new Float32Array(len);
  for (let i = 0; i < len; i++) b[i] = rnd() * noise;
  return b;
}

function simulate(d: number, noise: number) {
  const lamA = 0.023, lamB = 0.061;      // hidden speaker latency per phone
  const offB = 0.1234;                    // B's clock is behind A's
  const tA = 0.1 + lamA, tB = 0.4 + lamB; // actual send times on A's timeline
  const fl = d / C, self = 0.05 / C;      // flight time, 5 cm between own speaker and mic
  const recA = room(SR, noise), recB = room(SR, noise);
  addAt(recA, tA + self, 1); addAt(recA, tB + fl, 0.3); addAt(recA, tB + fl + 0.004, 0.4); // echo louder than the direct sound
  addAt(recB, tA + fl - offB, 0.3); addAt(recB, tA + fl - offB + 0.004, 0.4); addAt(recB, tB + self - offB, 1);
  const [aSelfA, aOtherA] = findArrivals(recA, chirp, SR).map((p) => p.timeMs);
  const [aOtherB, aSelfB] = findArrivals(recB, chirp, SR).map((p) => p.timeMs);
  return twoWayDistanceM(aSelfA, aOtherA, aSelfB, aOtherB);
}

let fail = 0;
for (const d of [0.5, 1, 2, 3.5]) for (const noise of [0.02, 0.1]) {
  const m = simulate(d, noise);
  const ok = Math.abs(m - d) < 0.2;
  if (!ok) fail++;
  console.log(`${ok ? "OK  " : "FAIL"} actual ${d} m, noise ${noise} -> measured ${m.toFixed(3)} m`);
}
const delays = alignDelaysMs({ a: 100, b: 112.5, c: 104 });
const dOk = delays.a === 12.5 && delays.b === 0 && delays.c === 8.5;
console.log(dOk ? "OK  alignDelaysMs" : "FAIL alignDelaysMs " + JSON.stringify(delays));
if (!dOk) fail++;
process.exit(fail ? 1 : 0);
