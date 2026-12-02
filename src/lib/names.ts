// Roliga festnamn, som i Kahoot. Förled + efterled ger ca 300 kombinationer,
// så två telefoner på samma fest får nästan aldrig samma namn.
const FIRST = ["DJ", "Kapten", "Turbo", "Disco", "Mega", "Sir", "Lady", "Doktor", "Professor", "Lilla", "Stora", "Hemliga", "Bas", "Neon"];
const LAST = [
  "Tofflan", "Björnen", "Subwoofern", "Kanelbullen", "Diskmaskinen", "Älgen", "Laxen", "Mullvaden", "Köttbullen",
  "Dammsugaren", "Pingvinen", "Knäckebrödet", "Igelkotten", "Mopeden", "Sillen", "Vikingen", "Bävern", "Kalaspuffen",
  "Gurkan", "Räkan", "Tomten",
];

export const NAME_MAX = 20;

export function randomName(rand: () => number = Math.random) {
  const a = FIRST[Math.floor(rand() * FIRST.length)]!;
  const b = LAST[Math.floor(rand() * LAST.length)]!;
  return a === "Bas" ? `Bas${b.toLowerCase()}` : `${a} ${b}`; // "Basbjörnen", inte "Bas Björnen"
}

/** Det man skrivit själv: trimmat, högst NAME_MAX tecken. Tomt blir ett slumpat namn. */
export function cleanName(input: string) {
  const s = input.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  return s || randomName();
}

const KEY = "conductor-name";
export function savedName() {
  try { return localStorage.getItem(KEY) || ""; } catch { return ""; }
}
export function saveName(name: string) {
  try { localStorage.setItem(KEY, name); } catch { /* privat läge: inget sparas */ }
}
