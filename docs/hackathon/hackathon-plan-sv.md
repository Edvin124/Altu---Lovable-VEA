> **Arkiv.** Det här är vår arbetsplan från hackathondagen (2 december 2026), sparad som den var. Projektets README finns i [roten av repot](../../README.md).

# Altu – Lovable – VEA: Conductor

**Every phone is an instrument. Every room is a concert hall.**
CAIS x Altu "Off-label" hackathon, 2 december 2026. Produktbeskrivning: [`product-vision-sv.md`](product-vision-sv.md).

## Vad vi bygger just nu

En telefon är **The Conductor** och ligger där lyssnarna är. Alla andra telefoner blir **The Orchestra** och spelar samma låt. Ultraljud (17,5 till 20 kHz, ohörbart) mäter fördröjning och avstånd, så att ljudet från alla telefoner når lyssnaren exakt samtidigt. När du placerar en telefon piper den som Apples "Hitta": snabbare ju närmare rätt plats, tills den säger GODKÄNT.

## Vem gör vad

| Lovable-konto | Spår | Prompt | Klart när |
|---|---|---|---|
| 1 | **APP** | [`prompts/01-APP-lovable1.md`](prompts/01-APP-lovable1.md) | 3 telefoner spelar samma låt synkat från The Conductor |
| 2 | **MOTOR** | [`prompts/02-MOTOR-ALLT-I-ETT.md`](prompts/02-MOTOR-ALLT-I-ETT.md) (en enda prompt) | Två telefoner mäter avstånd inom ±20 cm |
| 3 | **HITTA** | [`prompts/03-HITTA-lovable3.md`](prompts/03-HITTA-lovable3.md) | Pipet snabbas upp mot målet, GODKÄNT visas |
| Claude | **Motor + integration** | [`engine/`](../../engine/) | Ljudmotorn klar och testad (se nedan). Slår ihop spåren kl ~16:30 |

Gemensamma regler (meddelanden, mappar, design): [`prompts/00-gemensamt-kontrakt.md`](prompts/00-gemensamt-kontrakt.md).

## Tidsplan

| Tid | Mål |
|---|---|
| Nu | Alla tre: koppla Lovable-projektet till GitHub, klistra in sin prompt |
| 15:00 | **Kontroll MOTOR:** stämmer avståndet inom ±20 cm på riktiga telefoner? Annars hörbart klick i stället för ultraljud |
| 16:30 | Claude slår ihop MOTOR och HITTA i APP |
| 17:30 | Feature freeze, polish |
| 18:30 | Repetera demon, spela in backupvideo |

## Ljudmotorn (`engine/`)

- `chirp.ts`: ultraljudssvep 17,5 till 20 kHz med Hann-fönster
- `correlate.ts`: hittar svepen i en inspelning (korskorrelation med [fft.js](https://www.npmjs.com/package/fft.js)), tar framkanten så att eko inte lurar
- `distance.ts`: tvåvägsmätning (BeepBeep-metoden): klockfel och dolda fördröjningar tar ut varandra. Plus fördröjningar för synk.
- `audio.ts`: spela svep, mikrofon utan filter, ringbuffert via AudioWorklet

Test (simulerade telefoner med olika klockor, brus och eko): `cd engine && npm install && node test/sim.test.ts`. Resultat: ungefär 1,5 cm fel mellan 0,5 och 3,5 m. `audio.ts` är inte testad på riktiga telefoner än.

## Öppen källkod vi bygger på

- [@ircam/sync](https://www.npmjs.com/package/@ircam/sync): klocksynk mellan enheter (BSD-3)
- [fft.js](https://www.npmjs.com/package/fft.js): FFT i ljudmotorn (MIT)
- [Beatsync](https://github.com/freeman-jiang/beatsync): referens för synkad uppspelning i webbläsaren (MIT). Skillnaden: Beatsync låter dig dra enheter på en virtuell karta, Conductor **mäter** var de faktiskt står.

## Regler för repot

- Testa alltid via den publicerade Lovable-länken på riktiga telefoner, inte i förhandsvisningen (den blockerar mikrofonen).
- Ändra inte `prompts/00-gemensamt-kontrakt.md` utan att säga till alla tre. Där står namnen som gör att delarna går att slå ihop.
