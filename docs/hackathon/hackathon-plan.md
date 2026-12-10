> **Archive.** This is our working plan from the hackathon day (2 December 2026), translated from Swedish. The plan changed during the day. The project README is at the [root of the repo](../../README.md).

# Conductor: plan for the day

**Every phone is an instrument. Every room is a concert hall.**
CAIS × Altu "Off-label" hackathon, 2 December 2026. Product vision: [`product-vision.md`](product-vision.md).

## What we are building right now

One phone is **The Conductor** and lies where the listeners are. All other phones become **The Orchestra** and play the same song. Ultrasound (17.5 to 20 kHz, inaudible) measures delay and distance, so the sound from every phone reaches the listener at exactly the same time. When you place a phone, it beeps like Apple's Find My: faster the closer it is to the right spot, until it says APPROVED.

## Who does what

| Lovable account | Track | Prompt | Done when |
|---|---|---|---|
| 1 | **APP** | [`prompts/01-app.md`](prompts/01-app.md) | 3 phones play the same song in sync, started from The Conductor |
| 2 | **ENGINE** | [`prompts/02-engine-all-in-one.md`](prompts/02-engine-all-in-one.md) (a single prompt) | Two phones measure distance within ±20 cm |
| 3 | **FIND** | [`prompts/03-find-placement.md`](prompts/03-find-placement.md) | The beep speeds up toward the target and APPROVED is shown |
| Claude | **Engine + integration** | [`engine/`](../../engine/) | Sound engine done and tested (see below). Merges the tracks at about 16:30 |

Shared rules (messages, folders, design): [`prompts/00-shared-contract.md`](prompts/00-shared-contract.md).

## Schedule

| Time | Goal |
|---|---|
| Now | All three: connect the Lovable project to GitHub and paste in your prompt |
| 15:00 | **ENGINE check:** is the distance within ±20 cm on real phones? If not, use an audible click instead of ultrasound |
| 16:30 | Claude merges ENGINE and FIND into APP |
| 17:30 | Feature freeze, polish |
| 18:30 | Rehearse the demo, record a backup video |

## The sound engine (`engine/`)

- `chirp.ts`: ultrasonic sweep from 17.5 to 20 kHz with a Hann window
- `correlate.ts`: finds the sweeps in a recording (cross-correlation with [fft.js](https://www.npmjs.com/package/fft.js)) and takes the leading edge so echoes do not fool it
- `distance.ts`: two-way ranging (the BeepBeep method), where clock offsets and hidden latencies cancel out. Plus delays for sync.
- `audio.ts`: play sweeps, microphone without filters, ring buffer via AudioWorklet

Test (simulated phones with different clocks, noise and echo): `cd engine && npm install && node test/sim.test.ts`. Result: about 1.5 cm error between 0.5 and 3.5 m. `audio.ts` has not been tested on real phones yet.

## Open source we build on

- [@ircam/sync](https://www.npmjs.com/package/@ircam/sync): clock sync between devices (BSD-3)
- [fft.js](https://www.npmjs.com/package/fft.js): FFT in the sound engine (MIT)
- [Beatsync](https://github.com/freeman-jiang/beatsync): reference for synchronized playback in the browser (MIT). The difference: Beatsync lets you drag devices on a virtual map, Conductor **measures** where they actually are.

## Rules for the repo

- Always test through the published Lovable link on real phones, not in the preview (it blocks the microphone).
- Do not change `prompts/00-shared-contract.md` without telling all three of us. It holds the names that make the parts fit together.
