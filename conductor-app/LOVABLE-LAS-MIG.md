# Conductor: sammanslaget projekt (APP + HITTA + MOTOR)

Det här är APP-projektet (KlarPromt01) med HITTA (KlarPromt03) och den riktiga ultraljudsmotorn inbyggda.
Allt använder EN databas och kanalen `party:<KOD>`.

Sidor:
- `/` start, skapa rum
- `/center/<KOD>` mitten: QR, låt, Starta mikrofon, Kalibrera, Spela, Stopp
- `/speaker/<KOD>` högtalare: Bli högtalare, spelar låten synkat
- `/place?code=<KOD>` Hitta platsen: pip som blir snabbare, sedan GODKÄNT
- `/bubble?code=<KOD>` bubbelvy för projektorn

Viktiga filer, ändra inte logiken:
- `src/engine/*` ultraljudsmotorn (chirp, korskorrelation, tvåvägsavstånd)
- `src/lib/ranging.ts` mätprotokollet: measure_req, measure_go, measure_report, distance

Databas: kör `supabase/setup.sql` en gång om databasen är ny (skapar bucketen `songs`).
Testa alltid på den publicerade länken, inte i förhandsvisningen (mikrofonen kräver det).
