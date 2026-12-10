import { createServerFn } from "@tanstack/react-start";

// The server's clock is the shared reference for every phone.
// It lives on the server, so it does not die when the center phone locks its screen.
export const serverNow = createServerFn({ method: "POST" }).handler(async () => ({ t: Date.now() }));
