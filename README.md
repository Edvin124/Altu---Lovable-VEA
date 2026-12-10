# Conductor

**Every phone is an instrument. Every room is a concert hall.**

Conductor turns the phones already in a room into one synchronized wireless speaker system. It runs in the browser, so there is no app to install. Phones measure their distance to the listener with inaudible ultrasound, so the sound from every phone reaches the listener at the same moment.

🥈 **2nd place** at the CAIS × Altu "Off-label" hackathon with Lovable (2 December 2026). We built it in one day as a team of three.

**Live demo:** [conductor-midnight-banner.lovable.app](https://conductor-midnight-banner.lovable.app) (open it on two or more phones)

<p align="center">
  <img src="docs/images/start.png" width="260" alt="Start screen: every phone in the room becomes a speaker">
  &nbsp;&nbsp;
  <img src="docs/images/center-upload.png" width="260" alt="Center phone showing a QR code for other phones to join">
</p>

## How it works

1. **Start a party.** One phone, the *conductor*, goes where the listeners are and opens the microphone.
2. **Scan the QR code.** Other phones join the room in the browser and become speakers. No accounts.
3. **Measure the distances.** Each speaker phone and the center phone take turns emitting a short ultrasonic chirp (17.5 to 20 kHz, inaudible to most adults). From the two recordings, Conductor works out how far away each speaker is.
4. **Play in sync.** Every phone starts the song at the same moment on a shared clock. Phones closer to the listener wait a little longer, so all the sound arrives together.

## The technical problem

Playing the same song on several phones is easy. Getting it to arrive *at the same time* is the hard part:

- **Every phone has its own clock**, and the clocks can be hundreds of milliseconds apart.
- **Every phone has its own hidden audio latency**, between asking the OS to play a sound and the speaker actually moving, and between the microphone hearing something and the app getting the samples.
- **Sound is slow.** It travels about 34 cm per millisecond, so a phone 3 m away is about 9 ms late compared with one next to the listener.

### Ultrasonic two-way ranging

We used the *BeepBeep* two-way ranging method. Both phones record continuously and each one chirps once. Each phone then measures, **in its own recording only**, the time between its own chirp and the other phone's chirp:

```
(aOther_A − aSelf_A) − (aSelf_B − aOther_B) = 2 · distance / speed of sound
```

Because each phone compares two timestamps from its own audio clock, clock offsets and hidden playback/recording latencies cancel out. What remains is the round-trip flight time of the sound.

To find the chirps in a noisy recording, [`correlate.ts`](engine/src/engine/correlate.ts) uses an FFT-based matched filter (cross-correlation with a Hann-windowed linear chirp). It takes the **leading edge** of the correlation peak rather than its maximum, because a reflection off a wall can be louder than the direct sound but always arrives later.

In a simulation with two phones that have different clocks, different hidden latencies, background noise and an echo **louder than the direct sound**, the engine measures distances from 0.5 to 3.5 m to within about **1.5 cm** ([`engine/test/sim.test.ts`](engine/test/sim.test.ts)).

### Synchronized playback

- **Shared clock:** speakers sync to the center phone with [@ircam/sync](https://www.npmjs.com/package/@ircam/sync). The center sends `play` with a start time three seconds ahead, and each phone converts it to its own `AudioContext` time.
- **Keeping music out of the way:** the song is played through a 16 kHz low-pass filter, so it never covers the ultrasound band used for measuring.
- **Distance compensation:** each speaker gets a delay of `(farthest distance − own distance) / speed of sound`, so the farthest phone starts first.
- **Drift correction:** phone audio clocks drift during a song. Every 40 ms each speaker compares where it is with where it should be and nudges `playbackRate` by up to ±2%, which corrects drift without audible jumps.
- **Room messages:** all phones in a party share one Supabase Realtime channel (`party:<CODE>`) for presence and messages. The center phone runs the measurement queue, so two measurements never overlap.

### Placement mode

The `/place` view guides a phone to a target distance with a beep that gets faster as you get closer, like Apple's Find My, and shows **GODKÄNT** ("approved") once the phone has stayed within ±10 cm for 1.5 seconds.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Each phone (browser)"]
    UI["React UI<br/>TanStack Start"] --> Engine["Ultrasound engine<br/>chirp · correlate · distance"]
    UI --> Audio["Web Audio API<br/>AudioWorklet ring buffer"]
    Engine --> Audio
  end
  Browser <-->|"party:&lt;CODE&gt;<br/>presence + broadcast"| RT[("Supabase<br/>Realtime")]
  Browser -->|upload / signed URL| ST[("Supabase<br/>Storage")]
```

| Route | Who opens it | What it does |
|---|---|---|
| `/` | Host | Create a party and get a four-letter code |
| `/center/<CODE>` | Center phone | QR code, song upload, microphone, calibration, play/stop |
| `/speaker/<CODE>` | Every other phone | Join as a speaker, get measured, play in sync |
| `/place?code=<CODE>` | Speaker phone | Beep-guided placement at a target distance |
| `/bubble?code=<CODE>` | Projector | Radar view of all speakers, their distances and which are in place |

## Tech stack

TypeScript · React 19 · TanStack Start/Router · Tailwind CSS · Web Audio API (AudioWorklet) · Supabase (Realtime, Storage) · [fft.js](https://www.npmjs.com/package/fft.js) · [@ircam/sync](https://www.npmjs.com/package/@ircam/sync) · Vitest · built and hosted with [Lovable](https://lovable.dev)

## Repository layout

```
conductor-app/   The full web app (routes, UI, Supabase integration)
  src/engine/    Ultrasound engine used by the app
  src/lib/       Ranging protocol and party channel
  src/placement/ Beep-guided placement mode
engine/          Standalone copy of the engine with a Node simulation test
docs/hackathon/  Pitch deck, product vision, team plan and the Lovable prompts we used
```

## Running it

```sh
# Engine simulation test (Node 22.18+ runs the TypeScript directly)
cd engine
npm install
npm test

# Web app
cd conductor-app
npm install
npm run dev     # local dev server
npm test        # unit tests (Vitest)
```

The app expects a Supabase project. Its URL and publishable key go in `conductor-app/.env`. Run [`supabase/setup.sql`](conductor-app/supabase/setup.sql) once to create the `songs` storage bucket.

> Browsers only give microphone access on HTTPS, and mobile browsers need a tap before they play audio. Test on real phones through a deployed URL, not an embedded preview.

## How we worked

We split the work into three parallel tracks, each built in its own Lovable project: the **app** (party, QR code, synced playback), the **engine** (ultrasonic ranging) and **placement** (the Find My-style beeps). We wrote a shared contract first, with message names, channel names and folder layout, so the three pieces could be merged in the afternoon without conflicts. The prompts and the contract are in [`docs/hackathon/prompts/`](docs/hackathon/prompts/).

## Limitations and next steps

- Ranging works in simulation. On real phones the accuracy depends on how well each phone's speaker and microphone handle frequencies near 20 kHz, and it varies between models.
- Every speaker currently plays the same mono signal. The next step is real surround: give each phone a channel (front left, rear right and so on) based on where it stands.
- Rooms are tested with about five phones. Bigger parties would need a smarter measurement queue than one phone at a time.

## Team

| | Role |
|---|---|
| **Edvin Hedström** ([@Edvin124](https://github.com/Edvin124)) | Product idea, UI and visual design, pitch |
| **Valter Lundström** ([@ItsValter007](https://github.com/ItsValter007)) | Product description, placement track |
| **Ali Hareth** ([@Ali-Hareth](https://github.com/Ali-Hareth)) | Ultrasound engine, merging the tracks, database setup |

## Acknowledgements

- [@ircam/sync](https://www.npmjs.com/package/@ircam/sync) for clock synchronization (BSD-3-Clause)
- [fft.js](https://www.npmjs.com/package/fft.js) for the FFT (MIT)
- [Beatsync](https://github.com/freeman-jiang/beatsync) as a reference for synced browser playback (MIT). In Beatsync you drag devices on a virtual map. Conductor measures where they actually are.
- The BeepBeep two-way ranging method: Peng et al., *BeepBeep: A High Accuracy Acoustic Ranging System Using COTS Mobile Devices*, SenSys 2007.
