# Track 2: ENGINE (Lovable account 2)

> Translated from Swedish; the UI labels in the original prompt were Swedish. Product: **Conductor** (see [`product-vision.md`](../product-vision.md)). In the prompts, *center* = The Conductor (the phone in the middle) and *speaker* = a phone in The Orchestra.

Read [`00-shared-contract.md`](00-shared-contract.md) first. Copy the whole code block below as your first prompt in Lovable.

Paste this first. When Claude delivers the `src/engine/` code, paste it in with the prompt further down. (In the end we used the single prompt [`02-engine-all-in-one.md`](02-engine-all-in-one.md) instead.)

```
Build a measurement lab page at /lab for ultrasonic acoustic ranging between two phones in the browser. Plain, functional, but follow the design rules below. No landing page.

THE IDEA (two-way ranging, "BeepBeep" method)
- Two phones, A and B. Both record their microphone continuously.
- A plays a short ultrasonic chirp, then about 300 ms later B plays one.
- Each phone finds, in its OWN recording, the arrival time of its own chirp (aSelf) and of the other phone's chirp (aOther).
- Distance in meters = 343 / 2 * ((aOtherA - aSelfA) - (aSelfB - aOtherB)) / 1000, with times in ms. Clock offsets and device latencies cancel out, so no clock sync is needed.

PAGE
- Room code input + "Join" (Supabase Realtime broadcast channel "party:<CODE>", presence for the two phones; first to join is A, second is B).
- A "Start microphone" button: creates AudioContext at 48000 Hz, getUserMedia with echoCancellation:false, noiseSuppression:false, autoGainControl:false, and records into a rolling 2-second buffer using an AudioWorklet.
- A "Measure" button on A: A broadcasts chirp_request, plays its chirp; B plays its chirp 300 ms after receiving the request. After 1 s both analyse their buffers and broadcast chirp_report {phoneId, aSelfMs, aOtherMs}. Both screens show the computed distance huge (e.g. "1.42 m"), plus the raw numbers and a confidence value.
- A "Measure continuously" toggle that repeats every 700 ms and shows a live chart of the last 30 distances (simple SVG line, no chart library needed).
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

Step 2: when /lab is built, paste the whole of [`02b-engine-paste-code.md`](02b-engine-paste-code.md) as the next prompt.
