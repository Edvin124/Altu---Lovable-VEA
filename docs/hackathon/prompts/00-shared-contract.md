# Shared by all three tracks

> Translated from Swedish. Product: **Conductor** (see [`product-vision.md`](../product-vision.md)). In the prompts, *center* = The Conductor (the phone in the middle) and *speaker* = a phone in The Orchestra.

## Split

| Account | Track | Builds | Done when |
|---|---|---|---|
| Lovable 1 | **APP** | The app itself: party, roles, QR, realtime, song upload, scheduled playback, design | 3 phones play the same song, started from the center, with manual delay sliders |
| Lovable 2 | **ENGINE** | Test page for ultrasonic ranging with Claude's engine code | Two phones show a measured distance that is correct within ±20 cm |
| Lovable 3 | **FIND** | Placement mode: beep rate, APPROVED screen, bubble view | The beep gets faster as a slider "distance" approaches the target, APPROVED is shown |

**Integration (Claude does it):** connect all three projects to GitHub (Lovable → GitHub → Connect). At about 16:30 Claude moves the ENGINE and FIND code into the APP repo, and Lovable 1 syncs it in automatically.

**Shared contract (the same in all three, do not change):**
- Realtime channel: `party:<CODE>` (4 letters)
- Messages: `join {phoneId, role}`, `ping {phoneId, t0}`, `pong {phoneId, t0, tHost}`, `chirp_request {phoneId, slot}`, `chirp_report {phoneId, aSelfMs, aOtherMs}`, `delays {map: {phoneId: ms}}`, `play {songUrl, startAtHost}`, `placement {phoneId, distanceM, targetM, ok}`
- Ultrasound: sweep 17,500 → 20,000 Hz, 40 ms, sample rate 48,000 Hz
- Folders: engine code in `src/engine/`, placement code in `src/placement/`

**Design (the same in all three):** background #07070A, text #F2F2F2, one single accent #C6FF3D, warning #FF4D2E. Fonts: "Space Grotesk" (headings), "JetBrains Mono" (numbers and labels). Corner radius 0, except circles. No gradients, shadows, cards, emojis or toasts.

## Order for the team
1. All three connect their project to GitHub right away and send the repo links to Claude.
2. Paste in your prompt.
3. Test on real phones through the published link (not the preview).
4. At 15:00: ENGINE check. Is the distance within ±20 cm? If not, use an audible click instead of ultrasound.
5. At 16:30: Claude merges everything into the APP.
