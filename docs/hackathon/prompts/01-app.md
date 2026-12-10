# Track 1: APP (Lovable account 1)

> Translated from Swedish; the UI labels in the original prompt were Swedish. Product: **Conductor** (see [`product-vision.md`](../product-vision.md)). In the prompts, *center* = The Conductor (the phone in the middle) and *speaker* = a phone in The Orchestra.

Read [`00-shared-contract.md`](00-shared-contract.md) first. Copy the whole code block below as your first prompt in Lovable.

```
Build "Conductor": a web app that turns many phones in a room into one synchronized speaker system around a "center" phone. People dance inside the bubble around the center. This is a realtime multi-device app, not a website: no landing page, no marketing sections, no footer.

ROLES AND ROUTES
- / : one big button "Create orchestra". Creates a 4-letter party code and goes to /center/:code
- /center/:code : the CENTER phone. It lies on the floor in the middle of the room. Shows: a huge QR code (qrcode.react) linking to /speaker/:code, the party code, a song upload (mp3/wav/m4a, upload to storage), a ring of dots (one per joined speaker phone, in a circle around a big central circle = the bubble), and buttons "Calibrate", "Play", "Stop".
- /speaker/:code : a SPEAKER phone. First screen: one full-screen button "Become a speaker". That tap must: create/resume the AudioContext, request microphone access (getUserMedia with echoCancellation:false, noiseSuppression:false, autoGainControl:false), and request a Screen Wake Lock. Then it shows its speaker number huge and a status line.

REALTIME (use Lovable Cloud / Supabase Realtime)
- Broadcast on channel "party:<CODE>", Presence for joined phones. Each phone has a random phoneId stored in sessionStorage.
- Message types (exact names): join {phoneId, role}, ping {phoneId, t0}, pong {phoneId, t0, tHost}, chirp_request {phoneId, slot}, chirp_report {phoneId, aSelfMs, aOtherMs}, delays {map}, play {songUrl, startAtHost}, placement {phoneId, distanceM, targetM, ok}.
- The center is the host and owns all state. Speakers only react and report.

CLOCK (use the open-source library @ircam/sync, BSD-3, do not write your own)
- The center runs SyncServer, each speaker runs SyncClient from @ircam/sync, with performance.now()/1000 as the local clock.
- Transport: wire the library's send/receive callbacks to the Supabase Broadcast messages ping {phoneId, t0} and pong {phoneId, t0, tHost} (add any extra fields the library needs).
- Use the library's getSyncTime()/getLocalTime() to convert between host time and local time. Show the estimated sync accuracy in ms in small mono text on each speaker.
- Reference for the overall approach (NTP-style sync for synchronized browser playback): the MIT-licensed project github.com/freeman-jiang/beatsync. Do not copy its server; we use Supabase.

PLAYBACK (most important)
- When a song is uploaded, every speaker downloads the full file and decodes it into an AudioBuffer BEFORE play is allowed. Show "Loading song… 63%" on each speaker and a ready dot on the center.
- "Play" broadcasts play {songUrl, startAtHost = hostNow + 3000}. Each speaker converts startAtHost to its own AudioContext time (use audioContext.getOutputTimestamp() to map performance.now() to context time) and calls source.start(when + delayMs/1000) where delayMs comes from the latest delays map (default 0).
- Put a low-pass filter at 16 kHz on the music so the 17.5–20 kHz band stays free for measurement chirps.
- For now, the center shows a manual slider per speaker (-100 to +100 ms) that updates the delays map live. Changing a delay during playback must not restart the song: re-schedule smoothly (small playbackRate nudge of max ±2% until caught up).

ENGINE PLACEHOLDER
- Create src/engine/index.ts exporting placeholder functions that return mock values: emitChirp(ctx, when), startRecorder(ctx, stream), measureArrival(recording, sampleRate), twoWayDistanceM(aSelfA, aOtherA, aSelfB, aOtherB). Real code will replace this folder later. Keep all engine calls behind this module.

DESIGN (strict, no default Lovable look)
- Background #07070A, text #F2F2F2, ONE accent #C6FF3D, warning #FF4D2E.
- Fonts: "Space Grotesk" for headings, "JetBrains Mono" for numbers, codes and labels.
- Border radius 0 everywhere except circles. No gradients, no shadows, no cards, no emojis, no toasts, no icons in rounded squares.
- The center view is one big circle (the bubble) that breathes slowly when idle and pulses on the beat while music plays (analyse the beat with an AnalyserNode on the center if it plays too; otherwise pulse on a 120 BPM timer). Speaker dots sit on a ring around it, numbered.
- Copy short, no marketing words.

Done when: three phones join via QR, a song is uploaded, all three download it, "Play" makes all three start together, and moving a speaker's delay slider audibly shifts that phone without restarting the song.
```
