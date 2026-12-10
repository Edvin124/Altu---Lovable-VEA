# Gemensamt för alla tre spår

> Produkt: **Conductor** (se `Beskrivning`). I promptarna är *center* = The Conductor (telefonen i mitten) och *speaker* = en telefon i The Orchestra.

## Uppdelning| Konto | Spår | Bygger | Klart när |
|---|---|---|---|
| Lovable 1 | **APP** | Själva appen: fest, roller, QR, realtid, låtuppladdning, schemalagd uppspelning, design | 3 telefoner spelar samma låt, startad från mitten, med manuella fördröjningsreglage |
| Lovable 2 | **MOTOR** | Testsida för ultraljudsmätning med Claudes motorkod | Två telefoner visar uppmätt avstånd som stämmer inom ±20 cm |
| Lovable 3 | **HITTA** | Placeringsläget: pip-takt, GODKÄNT-skärm, bubbelvyn | Pipet blir snabbare när en reglage-"avstånd" närmar sig målet, GODKÄNT visas |

**Integration (Claude gör den):** koppla alla tre projekt till GitHub (Lovable → GitHub → Connect). Kl ca 16:30 flyttar Claude in MOTOR:s och HITTA:s kod i APP:ens repo, och Lovable 1 synkar in det automatiskt.

**Gemensamt kontrakt (samma i alla tre, ändra inte):**
- Realtidskanal: `party:<KOD>` (4 bokstäver)
- Meddelanden: `join {phoneId, role}`, `ping {phoneId, t0}`, `pong {phoneId, t0, tHost}`, `chirp_request {phoneId, slot}`, `chirp_report {phoneId, aSelfMs, aOtherMs}`, `delays {map: {phoneId: ms}}`, `play {songUrl, startAtHost}`, `placement {phoneId, distanceM, targetM, ok}`
- Ultraljud: svep 17 500 → 20 000 Hz, 40 ms, samplingsfrekvens 48 000 Hz
- Mappar: motorkod i `src/engine/`, placeringskod i `src/placement/`

**Design (samma i alla tre):** bakgrund #07070A, text #F2F2F2, en enda accent #C6FF3D, varning #FF4D2E. Typsnitt: "Space Grotesk" (rubriker), "JetBrains Mono" (siffror och etiketter). Hörnradie 0, utom cirklar. Inga gradienter, skuggor, kort, emojis eller toasts.

## Ordning för laget
1. Alla tre kopplar sitt projekt till GitHub direkt och skickar repo-länkarna till Claude.
2. Klistra in respektive prompt.
3. Testa på riktiga telefoner via den publicerade länken (inte förhandsvisningen).
4. Kl 15:00: kontroll av MOTOR. Stämmer avståndet inom ±20 cm? Annars hörbart klick i stället för ultraljud.
5. Kl 16:30: Claude slår ihop allt i APP:en.
