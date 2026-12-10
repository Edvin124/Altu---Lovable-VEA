# Conductor

**Every phone is an instrument. Every room is a concert hall.**

Conductor turns the phones already in a room into one synchronized wireless speaker system. It runs in the browser, so there is no app to install. One phone listens from where people are, and inaudible ultrasound lines the others up so that the music from every phone reaches the listener at the same moment.

🥈 **2nd place** at [Off-label: Altu × Lovable × CAIS Hackathon](https://luma.com/j90n20nm), a one-day hackathon run by Chalmers AI Society at Chalmers University of Technology, Gothenburg, on 2 December 2026. The brief: *"Build in Lovable what Lovable was never meant to build."* We answered with hardware: a speaker system made of software. Built in one day by [Edvin Hedström](https://github.com/Edvin124), [Valter Lundström](https://github.com/ItsValter007) and [Ali Hareth](https://github.com/Ali-Hareth).

**Live demo:** [conductor-midnight-banner.lovable.app](https://conductor-midnight-banner.lovable.app) (open it on two or more phones)

> **Status: finished.** This is the hackathon project as we left it. The live demo and the screenshots show the version we presented, which has a Swedish interface. The code in this repo has been translated to English.

<p align="center">
  <img src="docs/images/start.png" width="250" alt="Start screen: every phone in the room becomes a speaker">
  &nbsp;
  <img src="docs/images/center-upload.png" width="250" alt="Center phone with a QR code and a song upload">
  &nbsp;
  <img src="docs/images/center-from-computer.png" width="250" alt="Center phone offering to stream a browser tab from a computer">
</p>

## How it works

1. **Start a party.** One phone, the *center*, goes where the listeners are. It gets a party name and a QR code.
2. **Scan the QR code.** Other phones join in the browser and become speakers. No accounts.
3. **Pick the music.** Upload a song, or open `/dj/<CODE>` on a computer and share a browser tab (Spotify Web Player, YouTube and so on).
4. **Press play.** Every phone plays on a shared clock, adjusted for its own hidden audio delay. One tap on *Sync* fine-tunes them with ultrasound measured at the listener.

## The technical problem

Playing the same song on several phones is easy. Getting it to arrive *at the same time* is the hard part:

- **Every phone has its own clock**, and the clocks can be hundreds of milliseconds apart.
- **Every phone has its own hidden audio latency** between "play now" and sound leaving the speaker: about 10 ms on an iPhone and over 100 ms on some Android phones.
- **Sound is slow.** It travels about 34 cm per millisecond, so a phone 3 m away is about 9 ms late compared with one next to the listener.

We solved this in three layers.

### 1. Shared clock ([`clock.ts`](conductor-app/src/lib/clock.ts))

Every device asks the server for the time, NTP-style: it sends `t0`, gets the server time back and receives it at `t1`. It runs bursts of 8 requests and keeps the one with the shortest round trip, because the error is at most half the round trip. It only switches to a new sample if that one is clearly sharper, so the clock never jumps by a few milliseconds in the middle of a song.

We first used the center phone as the clock server. That added about 100 ms per round trip through the realtime channel, and everything stopped when its screen locked. Moving the clock to the server fixed both problems.

Each phone then turns shared time into its own audio time with `AudioContext.getOutputTimestamp()`. That tells it which sample is coming out of the speaker *right now*, so the phone's own output latency is subtracted automatically.

### 2. Acoustic sync at the listener ([`ranging.ts`](conductor-app/src/lib/ranging.ts))

A shared clock still leaves small errors from clocks, latency and the distance through the air. So we measure the thing that matters, the way a sound engineer time-aligns a PA system:

1. The center tells a speaker: *chirp at shared time T*.
2. The speaker schedules the chirp **through the same path as the music** (shared clock to audio hardware).
3. The center hears the chirp and converts its arrival time to shared time. `lag = arrival − T`.

That lag contains everything at once: clock error, hidden latency and flight time. The latest speaker gets zero extra delay and all the others wait for it. The center microphone's own delay is the same for every speaker, so it cancels out.

The chirps are 60 ms linear sweeps from **19.5 to 21.5 kHz**. That is above what most adults can hear and still below the Nyquist limit at 44.1 kHz. To keep the music out of the measurement band, it is played through a 17.5 kHz low-pass filter.

### 3. The ultrasound engine ([`engine/`](engine/))

- **Matched filter:** [`correlate.ts`](engine/src/engine/correlate.ts) finds chirps in a noisy recording by FFT-based cross-correlation with a Hann-windowed sweep. It takes the **leading edge** of the correlation peak rather than its maximum, because a reflection off a wall can be louder than the direct sound but always arrives later.
- **Two-way ranging (BeepBeep):** two phones chirp once each, and each measures the gap between the two chirps **in its own recording**. Clock offsets and hidden latencies cancel, and what remains is the round-trip flight time: `(aOther_A − aSelf_A) − (aSelf_B − aOther_B) = 2d / c`.
- **Room scan:** the center chirps and listens for echoes, like sonar. It takes the median of three pings. From the nearest wall it suggests how far from the center to place the speakers.
- **Tested in simulation:** two phones with different clocks, different hidden latencies, noise and an echo **louder than the direct sound**. Distances from 0.5 to 3.5 m come out within about **1 mm** ([`engine/test/sim.test.ts`](engine/test/sim.test.ts)).

### Keeping phones in step

- **Drift correction:** audio clocks drift during a song. Every 40 ms each speaker compares where it is with where it should be and nudges `playbackRate` by up to ±2%, which corrects drift without audible jumps.
- **Streaming a tab** ([`stream.ts`](conductor-app/src/lib/stream.ts)): the computer captures tab audio and cuts it into 2 s chunks at 24 kHz with μ-law encoding. Each chunk carries the shared-clock time of its first sample, and every phone plays it at that time plus a fixed 3.2 s buffer, so network jitter does not matter. The chunks go over the Supabase channel rather than WebRTC, because school and conference Wi-Fi often blocks device-to-device traffic. The chunk size keeps the rate at about 0.5 messages per second per phone, which fits roughly 200 phones in Supabase's free tier.
- **Effects that scale for free** ([`fx.ts`](conductor-app/src/lib/fx.ts)): the light show and the "spinning" sound that moves around the room send nothing per frame. Every phone computes the same effect from the shared clock, so 100 phones cost as much as 2.

## Architecture

```mermaid
flowchart LR
  subgraph Phones["Phones and computer (browser)"]
    C["Center phone<br/>mic · sync · room scan"]
    S["Speaker phones<br/>play · chirp · lights"]
    D["Computer /dj<br/>tab audio capture"]
  end
  Phones <-->|"party:&lt;CODE&gt;<br/>presence + broadcast"| RT[("Supabase Realtime")]
  Phones -->|"serverNow()"| SV["TanStack Start<br/>server functions"]
  C -->|"signed upload URL"| SV
  SV --> ST[("Supabase Storage<br/>private songs bucket")]
```

| Route | Who opens it | What it does |
|---|---|---|
| `/` | Host | Create a party with a random party name, Kahoot-style |
| `/center/<CODE>` | Center phone | QR code, music source, microphone, room scan, sync, effects, play/stop |
| `/speaker/<CODE>` | Every other phone | Join as a speaker, play in sync, light show |
| `/dj/<CODE>` | A computer | Stream any browser tab to all speakers |

The app is also a PWA, so it can be added to the home screen.

## Tech stack

TypeScript · React 19 · TanStack Start/Router (server functions) · Tailwind CSS · Web Audio API (AudioWorklet, `getOutputTimestamp`) · Screen Capture API · Supabase (Realtime, Storage) · [fft.js](https://www.npmjs.com/package/fft.js) · Zod · Vitest · built and hosted with [Lovable](https://lovable.dev)

## Repository layout

```
conductor-app/   The web app with its full Lovable history (subtree of ItsValter007/conductor)
engine/          Standalone copy of the ultrasound engine with a Node simulation test
docs/hackathon/  Pitch deck, product vision, team plan and the Lovable prompts we used
```

## Running it

```sh
# Ultrasound engine simulation (Node 22.18+ runs the TypeScript directly)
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

We had one day, three people and three Lovable accounts. We wrote a **shared contract** first, with message names, the channel name and the folder layout. Then we built three tracks in parallel, each in its own Lovable project: the **app** (party, QR code, synced playback), the **engine** (ultrasonic ranging) and **placement** (a Find My-style beep that guides a phone to its spot). In the afternoon we merged them into one project, and in the evening we kept iterating on real phones.

What we learned on real phones changed the design:
- **Automatic ranging between phones went wrong more often than right in a room full of people.** We kept the engine, but the default sync became server clock plus each phone's own output latency, with acoustic sync as a one-tap fine-tune.
- **Beep-guided placement felt blind.** It only measured distance, not direction, and once sync was measured at the listener, exact placement no longer mattered. The room scan now just suggests how far out to put the phones.
- **The first chirp (17.5 to 20 kHz) was clearly audible.** We moved it to 19.5 to 21.5 kHz, made it longer and quieter, and low-passed the music so the band stays free.
- **iPhones switched to call audio** when a speaker phone had the microphone open. Speakers now play without the microphone.

The prompts and the contract are in [`docs/hackathon/prompts/`](docs/hackathon/prompts/), and the pitch deck is in [`docs/hackathon/`](docs/hackathon/).

## Team

| | |
|---|---|
| **[Edvin Hedström](https://github.com/Edvin124)** | Product idea, UI and visual design, the app track, pitch |
| **[Valter Lundström](https://github.com/ItsValter007)** | Product description, placement track, hosted the Lovable project |
| **[Ali Hareth](https://github.com/Ali-Hareth)** | Shared contract, ultrasound engine, merging the tracks, sync and streaming |

## If we kept going

- Real surround: give each phone a channel (front left, rear right and so on) based on where it stands, instead of the same mono signal everywhere.
- Connect the music services people already use, instead of sharing a tab.
- Find out how well ranging works across phone models. Speakers and microphones near 20 kHz vary a lot.

## Acknowledgements

- [fft.js](https://www.npmjs.com/package/fft.js) for the FFT (MIT)
- [@ircam/sync](https://www.npmjs.com/package/@ircam/sync), used for clock sync in the first version (BSD-3-Clause)
- [Beatsync](https://github.com/freeman-jiang/beatsync) as a reference for synced browser playback (MIT). In Beatsync you place devices on a virtual map. Conductor measures the room.
- The BeepBeep two-way ranging method: Peng et al., *BeepBeep: A High Accuracy Acoustic Ranging System Using COTS Mobile Devices*, SenSys 2007.
