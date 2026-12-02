# Spår 2: MOTOR (Lovable-konto 2)

> Produkt: **Conductor** (se `Beskrivning`). I promptarna är *center* = The Conductor (telefonen i mitten) och *speaker* = en telefon i The Orchestra.

Läs `00-gemensamt-kontrakt.md` först. Kopiera hela kodblocket nedan som första prompt i Lovable.

Klistra in först. När Claude levererar `src/engine/`-koden: klistra in den med prompten längre ner.

```
Build a measurement lab page at /lab for ultrasonic acoustic ranging between two phones in the browser. Plain, functional, but follow the design rules below. No landing page.

THE IDEA (two-way ranging, "BeepBeep" method)
- Two phones, A and B. Both record their microphone continuously.
- A plays a short ultrasonic chirp, then about 300 ms later B plays one.
- Each phone finds, in its OWN recording, the arrival time of its own chirp (aSelf) and of the other phone's chirp (aOther).
- Distance in meters = 343 / 2 * ((aOtherA - aSelfA) - (aSelfB - aOtherB)) / 1000, with times in ms. Clock offsets and device latencies cancel out, so no clock sync is needed.

PAGE
- Room code input + "Gå med" (Supabase Realtime broadcast channel "party:<CODE>", presence for the two phones; first to join is A, second is B).
- A "Starta mikrofon" button: creates AudioContext at 48000 Hz, getUserMedia with echoCancellation:false, noiseSuppression:false, autoGainControl:false, and records into a rolling 2-second buffer using an AudioWorklet.
- A "Mät" button on A: A broadcasts chirp_request, plays its chirp; B plays its chirp 300 ms after receiving the request. After 1 s both analyse their buffers and broadcast chirp_report {phoneId, aSelfMs, aOtherMs}. Both screens show the computed distance huge (e.g. "1,42 m"), plus the raw numbers and a confidence value.
- A "Mät kontinuerligt" toggle that repeats every 700 ms and shows a live chart of the last 30 distances (simple SVG line, no chart library needed).
- Show the input level meter and any error on screen.

ENGINE
- Put all signal code in src/engine/: chirp generation (linear sweep 17500 → 20000 Hz, 40 ms, Hann window), recorder (AudioWorklet ring buffer), arrival detection (matched filter / cross-correlation via FFT using the npm package "fft.js", do not write your own FFT; return peak sample index and a confidence = peak / median), and twoWayDistanceM(). I will later replace these files with my own implementation that has the same function names:
  createChirp(sampleRate): Float32Array
  emitChirp(ctx, chirp, when): void
  startRecorder(ctx, stream): Recorder  (with getLast(ms): Float32Array and the context time of the last sample)
  findArrivals(recording, chirp, sampleRate, maxPeaks): {sample, timeMs, confidence}[]
  twoWayDistanceM(aSelfA, aOtherA, aSelfB, aOtherB): number

DESIGN: background #07070A, text #F2F2F2, accent #C6FF3D, warning #FF4D2E, fonts "Space Grotesk" and "JetBrains Mono", radius 0, no gradients/shadows/cards/emojis.

Done when: two phones 1 m apart show a distance between 0.8 and 1.2 m, and moving one phone to 2 m changes the reading accordingly.
```

Steg 2: när /lab är byggd, klistra in hela `02b-MOTOR-kod-klistra-in.md` som nästa prompt.
