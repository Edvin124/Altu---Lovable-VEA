import { createServerFn } from "@tanstack/react-start";

// Serverns klocka är den gemensamma referensen för alla telefoner.
// Den lever på servern, så den dör inte om mitten-telefonen låser skärmen.
export const serverNow = createServerFn({ method: "POST" }).handler(async () => ({ t: Date.now() }));
