# CONDUCTOR – Turn any room into an orchestra

> The product vision we wrote at the start of the hackathon, translated from Swedish. It describes the full product we were aiming for. What we actually built in one day is described in the [README](../../README.md).

## Core idea

Conductor is a smart, distributed surround system that turns ordinary mobile phones into one shared wireless speaker system. Instead of buying expensive speakers and audio equipment, it uses the hardware people already have.

One phone acts as the leader, **The Conductor**, while the other connected phones together form **The Orchestra**.

The system analyzes the room, recommends speaker positions, guides each device to its best position and synchronizes playback to create an immersive sound experience for music, film and other media.

## Problem

Traditional surround systems are often expensive, stationary and complicated to install. At the same time, people already have several devices with built-in speakers that are rarely used together.

Conductor aims to make surround sound more accessible, portable and simple by combining existing hardware with smart software.

## User experience

### 1. Create an orchestra

The user opens Conductor on their phone and creates a new sound session. This phone becomes the conductor and controls the whole system.

A digital voice welcomes the user and guides them through the setup.

*"Welcome to Conductor. Let's build your orchestra."*

### 2. Scan and analyze the room

The conductor uses the phone's camera to photograph or scan the room.

The user marks where the listeners will be, for example on a sofa, and where a TV or screen is placed, if there is one.

Using AI, the system analyzes the room's visual structure, furniture, estimated dimensions and possible speaker positions.

The system then creates a top-down visual representation of the room.

### 3. Connect the orchestra

The conductor generates a unique QR code that other users scan with their phones.

The phones join the sound session directly in the browser, without downloading an app or creating an account.

The conductor can see in real time which devices are connected and their current status.

The system adapts the speaker positions and audio channels to the number of available devices.

*"Your orchestra is assembling."*

### 4. Smart positioning

Each connected phone is assigned a recommended position in the room to create the best possible sound from the information available.

The positions can be, for example:

- Front Left
- Front Right
- Center
- Rear Left
- Rear Right
- Surround Left
- Surround Right

Each phone gets an intuitive positioning interface inspired by Apple's Find My.

In the full product vision, the interface shows direction, distance and visual guidance to the phone's recommended position.

When the phone reaches the right position, the interface changes from neutral or red to green, with a clear confirmation.

At the same time, the conductor sees how all devices are positioned on a shared room map.

*"All instruments are in position."*

### 5. Calibration

When all phones are placed, the system runs an audio calibration.

The phones play individual test sounds to identify each audio channel and check that every device works.

Over time, the system should be able to compensate for differences in volume, playback delay, speaker quality and distance to the listening position.

*"Let's tune your orchestra."*

### 6. Playback

The conductor chooses what to play, for example music, a film or an audio file.

The system distributes the audio to the connected phones based on their position and assigned audio channel.

All devices work together to create a synchronized, spatial sound experience.

The conductor controls:

- Play and pause.
- Volume.
- Audio source.
- Individual speakers.
- Balance and audio channels.
- Sound mode.

Before playback starts, the conductor announces:

*"Your orchestra is ready. Let the music begin."*

## Sound modes

**Cinema Mode:** Immersive sound for film, with different audio channels distributed to the phones.

**Music Mode:** A shared music experience with synchronized sound from several devices.

**Party Mode:** Several phones create a shared sound experience over a larger area.

**Spatial Demo:** A demonstration where the sound moves between the phones around the listener, for example an airplane, a thunderstorm or a passing car.

## The conductor's personality

The conductor should not just be a control panel, but a digital conductor who leads the whole experience.

Through voice messages, animations and visual feedback, the system should feel smart, alive and exclusive.

The user should feel that they are building and conducting their own orchestra, rather than configuring a technical network.

## Design and identity

The product should have a modern, minimalist and exclusive interface inspired by Apple's user experiences and professional audio systems.

The design should include:

- Dark, elegant backgrounds.
- Smooth animations and transitions.
- Interactive room maps.
- Animated sound waves.
- Clear visual status indicators.
- Green confirmations when devices are correctly placed.
- An intuitive control panel for the conductor.

The product should feel like a finished premium product, not like a traditional web application.

## Sustainability and social value

Conductor is built on the principle of using existing resources instead of always making new products.

By giving old and unused phones a new use, the concept could help with:

- More reuse of electronics.
- Less demand for additional audio equipment.
- Longer use of existing devices.
- More affordable sound experiences.

The vision is to create more value from the hardware people already own.

## Purpose of the hackathon

The purpose is to show that Lovable can be used for much more than building websites and traditional applications.

By connecting several physical devices, we create a new functional hardware system using software.

We are not building another music app. We are building a smart speaker system without making a single new physical component.

## Tagline

**Every phone is an instrument. Every room is a concert hall.**

## Vision

Don't buy more hardware. Orchestrate what you already own.
