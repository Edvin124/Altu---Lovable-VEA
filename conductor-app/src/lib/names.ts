// Fun party names, like in Kahoot. Prefix + suffix gives about 300 combinations,
// so two phones at the same party almost never get the same name.
const FIRST = ["DJ", "Captain", "Turbo", "Disco", "Mega", "Sir", "Lady", "Doctor", "Professor", "Little", "Big", "Secret", "Bass", "Neon"];
const LAST = [
  "Slipper", "Bear", "Subwoofer", "Bun", "Dishwasher", "Moose", "Salmon", "Mole", "Meatball",
  "Vacuum", "Penguin", "Cracker", "Hedgehog", "Moped", "Herring", "Viking", "Beaver", "Popcorn",
  "Pickle", "Shrimp", "Gnome",
];

export const NAME_MAX = 20;

export function randomName(rand: () => number = Math.random) {
  const a = FIRST[Math.floor(rand() * FIRST.length)]!;
  const b = LAST[Math.floor(rand() * LAST.length)]!;
  return `${a} ${b}`;
}

/** A name the user typed: trimmed, at most NAME_MAX characters. Empty becomes a random name. */
export function cleanName(input: string) {
  const s = input.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  return s || randomName();
}

const KEY = "conductor-name";
export function savedName() {
  try { return localStorage.getItem(KEY) || ""; } catch { return ""; }
}
export function saveName(name: string) {
  try { localStorage.setItem(KEY, name); } catch { /* private mode: nothing is saved */ }
}
