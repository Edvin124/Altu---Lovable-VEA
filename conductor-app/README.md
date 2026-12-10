# Conductor web app

The web app for [Conductor](../README.md): parties, QR join, ultrasonic distance measurement and synced playback across phones. Built with TanStack Start, React and Supabase, and generated and hosted with [Lovable](https://lovable.dev).

```sh
npm install
npm run dev     # local dev server
npm test        # unit tests (Vitest)
npm run build   # production build
```

Set the Supabase URL and publishable key in `.env`, then run [`supabase/setup.sql`](supabase/setup.sql) once to create the `songs` storage bucket.

Where things are:

- `src/routes/` pages: `/`, `/center/$code`, `/speaker/$code`, `/place`, `/bubble`
- `src/engine/` ultrasound engine (chirp, matched filter, two-way distance)
- `src/lib/ranging.ts` measurement protocol between the center phone and a speaker
- `src/lib/party.ts` Supabase Realtime channel `party:<CODE>`
- `src/placement/` beep-guided placement mode

Test on real phones through the deployed HTTPS URL. Embedded previews block the microphone.
