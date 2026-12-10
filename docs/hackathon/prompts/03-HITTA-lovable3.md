# Spår 3: HITTA (Lovable-konto 3)

> Produkt: **Conductor** (se `Beskrivning`). I promptarna är *center* = The Conductor (telefonen i mitten) och *speaker* = en telefon i The Orchestra.

Läs `00-gemensamt-kontrakt.md` först. Kopiera hela kodblocket nedan som första prompt i Lovable.

```
Build "Hitta platsen": the placement mode of a party app where phones become speakers around a center phone. It works like Apple's Find My sound: while you carry a speaker phone around, it beeps faster the closer you are to the right spot, and at the right spot it says GODKÄNT and you put it down.

ROUTES
- /place : the speaker phone's placement screen.
- /bubble : the center phone's overview (projector-friendly).

/place
- A "Starta" button (creates AudioContext; needed for sound on iOS; also request Screen Wake Lock).
- Input: a live distance value in meters (distanceM) and a target (targetM, default 2.0 m). For now, provide a dev slider 0–5 m for distanceM so the UX can be built and tested without the real engine. Put the distance source behind src/placement/distanceSource.ts with a function subscribe(cb) so a real source can replace the slider later.
- Error e = |distanceM - targetM|.
- Beeping (Web Audio, generated tone 1200 Hz, 60 ms, no audio files): interval goes from 1200 ms when e ≥ 2 m down to 90 ms when e < 0.15 m (smooth curve). When e < 0.10 m for 1.5 seconds continuously: play a distinct two-tone "ding", vibrate if supported, and switch to the GODKÄNT screen.
- Screen while searching: one huge number (current distance, "2,34 m"), an arrow word "NÄRMARE" or "LÄNGRE BORT", and a big ring that tightens around a dot as e shrinks.
- GODKÄNT screen: full-screen accent color #C6FF3D, black text "GODKÄNT – lägg telefonen här", a button "Flytta igen".
- Also send placement {phoneId, distanceM, targetM, ok} on Supabase Realtime broadcast channel "party:<CODE>" (code from ?code= in URL) at most 5 times per second.

/bubble
- Listens on the same channel. Shows one big central circle (the bubble) and each speaker as a dot on a ring at its reported distance (angle: evenly spaced in join order). Dot is #C6FF3D when ok, #FF4D2E when not, with its distance in small mono text. Top line: "4 av 6 högtalare på plats".

DESIGN (strict): background #07070A, text #F2F2F2, accent #C6FF3D, warning #FF4D2E. Fonts "Space Grotesk" (headings) and "JetBrains Mono" (numbers). Radius 0 except circles. No gradients, no shadows, no cards, no emojis, no toasts. Motion is tight and physical: the ring snaps, the GODKÄNT screen hits instantly.

Done when: dragging the dev slider toward 2.0 m makes the beeping speed up smoothly, holding it at 2.0 m triggers GODKÄNT, and /bubble shows the dot turn green.
```