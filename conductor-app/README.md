# Conductor web app

The web app for [Conductor](../README.md): parties, QR join, shared clock, acoustic sync, room scan and synced playback across phones. Built with TanStack Start, React and Supabase, and generated and hosted with [Lovable](https://lovable.dev).

This folder is the full history of the Lovable project ([ItsValter007/conductor](https://github.com/ItsValter007/conductor)), merged in as a subtree.

```sh
npm install
npm run dev     # local dev server
npm test        # unit tests (Vitest)
npm run build   # production build
```

Set the Supabase URL and publishable key in `.env`, then run [`supabase/setup.sql`](supabase/setup.sql) once to create the `songs` storage bucket.

Where things are:

- `src/routes/` pages: `/`, `/center/$code`, `/speaker/$code`, `/dj/$code`
- `src/engine/` ultrasound engine (chirp, matched filter, two-way distance)
- `src/lib/clock.ts` shared clock against the server, and output-latency compensation
- `src/lib/ranging.ts` two-way ranging, acoustic sync and the ultrasonic room scan
- `src/lib/stream.ts` tab streaming from a computer (μ-law chunks over the party channel)
- `src/lib/fx.ts` light show and spinning sound, computed from the shared clock
- `src/lib/party.ts` Supabase Realtime channel `party:<CODE>`

Test on real phones through the deployed HTTPS URL. Embedded previews block the microphone.
