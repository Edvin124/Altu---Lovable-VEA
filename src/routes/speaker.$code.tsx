import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPhoneId, openParty, presenceList, speakerNumbers, type PresenceMeta } from "@/lib/party";
import { chirpAt, type Voice } from "@/lib/ranging";
import { createChirp } from "@/engine";
import { createClock, perfToCtx, type Clock } from "@/lib/clock";
import { StreamPlayer, type Chunk } from "@/lib/stream";
import { Btn, Stage, Status } from "@/components/conductor/stage";
import { SoundField } from "@/components/conductor/field";
import { cleanName, NAME_MAX, randomName, saveName, savedName } from "@/lib/names";
import { LIGHT_PERIOD_S, lightPhase, nearness, ringPos, spinGain, spinPhase } from "@/lib/fx";

/** Ljusshowens färger, i paletten. Byts varannat varv, samtidigt på alla telefoner. */
const LIGHT_COLORS = ["#A7F6DD", "#3442A2", "#6588B3"];

export const Route = createFileRoute("/speaker/$code")({
  head: ({ params }) => ({
    meta: [
      { title: `Högtalare ${params.code} · Conductor` },
      { name: "description", content: "Den här telefonen blir en högtalare." },
      { property: "og:title", content: "Conductor" },
      { property: "og:description", content: "Den här telefonen blir en högtalare." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Speaker,
});

type Playback = {
  source: AudioBufferSourceNode;
  startCtx: number; // ctx-tid då låtens position 0 ska spelas utan fördröjning
  firstAt: number;
  pos: number | null;
  lastCtx: number;
  rate: number;
};

function Speaker() {
  const { code } = Route.useParams();
  const [started, setStarted] = useState(false);
  // Festnamnet: förifyllt med ett slumpat roligt namn (eller det man valde förra gången).
  const [name, setName] = useState("");
  useEffect(() => { setName(savedName() || randomName()); }, []);
  const [number, setNumber] = useState<number | null>(null);
  const [status, setStatus] = useState("Ansluter");
  const [syncMs, setSyncMs] = useState<number | null>(null);
  const [delay, setDelay] = useState(0);
  const [distance, setDistance] = useState<number | null>(null);
  const [targetM, setTargetM] = useState(2);
  const [total, setTotal] = useState(1);
  const [measuring, setMeasuring] = useState(false);
  // Ljudnivån läses av ljudfältet varje bildruta. En ref i stället för state: annars renderas
  // hela sidan om 60 gånger per sekund.
  const levelRef = useRef(0);
  const [live, setLive] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const outRef = useRef<AudioNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bufferRef = useRef<{ url: string; buffer: AudioBuffer } | null>(null);
  const delayRef = useRef(0);
  const playRef = useRef<Playback | null>(null);
  const voiceRef = useRef<Voice | null>(null);
  const clockRef = useRef<Clock | null>(null);
  const streamPlayerRef = useRef<StreamPlayer | null>(null);
  const lastChunkRef = useRef(0);
  // Effekterna läses varje bildruta, därför refs och inte state.
  const fxRef = useRef({ light: true, spin: false });
  const volRef = useRef<GainNode | null>(null);
  const lightRef = useRef<HTMLDivElement | null>(null);
  const numberRef = useRef<number | null>(null);
  const totalRef = useRef(1);

  const nameRef = useRef("");
  async function become() {
    const final = cleanName(name);
    setName(final);
    saveName(final);
    nameRef.current = final;
    // Högtalaren använder ALDRIG mikrofonen. På iPhone växlar en öppen mikrofon ljudet till
    // samtalsläge (hörluren, sämre kvalitet). "playback" = musikläge, full högtalare,
    // och det spelar även när ljudlöst-knappen är på.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx({ latencyHint: "playback" });
    await ctx.resume();
    ctxRef.current = ctx;
    // All musik går genom ett lågpassfilter: 17,5–20 kHz är reserverat för ultraljudsmätningen.
    // Två filter i rad = brantare: musiken når upp till ca 17 kHz, mätbandet (19,5 kHz+) lämnas tyst.
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 17500;
    const lp2 = ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.frequency.value = 17500;
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    lp.connect(lp2).connect(an).connect(ctx.destination);
    // Volymen först i kedjan: det snurrande ljudet skruvar den upp och ner.
    const vol = ctx.createGain();
    vol.connect(lp);
    volRef.current = vol;
    outRef.current = vol;
    analyserRef.current = an;
    setStarted(true);
    voiceRef.current = { ctx, chirp: createChirp(ctx.sampleRate) };
    const lock = async () => {
      try { await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<unknown> } }).wakeLock?.request("screen"); } catch { /* */ }
    };
    void lock();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void lock(); });
  }

  // Ringarna andas med det som faktiskt kommer ur högtalaren.
  useEffect(() => {
    if (!started) return;
    let raf = 0;
    const data = new Uint8Array(256);
    const loop = () => {
      const an = analyserRef.current;
      if (an) {
        an.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) { const v = (data[i]! - 128) / 128; sum += v * v; }
        levelRef.current = levelRef.current * 0.6 + Math.min(1, Math.sqrt(sum / data.length) * 4) * 0.4;
      }
      const isLive = !!playRef.current || performance.now() - lastChunkRef.current < 3500;
      setLive(isLive);

      // Effekter: alla telefoner räknar samma sak ur den gemensamma klockan, så de är i takt
      // utan att något skickas över nätet.
      const f = fxRef.current;
      const sync = clockRef.current?.get() ?? null;
      const pos = ringPos(numberRef.current ?? 1, totalRef.current);
      const vol = volRef.current;
      if (vol) {
        const g = f.spin && isLive ? spinGain(spinPhase(sync), pos) : 1;
        if (Math.abs(vol.gain.value - g) > 0.01) vol.gain.setTargetAtTime(g, vol.context.currentTime, 0.04);
      }
      const light = lightRef.current;
      if (light) {
        let o = 0;
        if (f.light && isLive) {
          o = f.spin
            ? nearness(spinPhase(sync), pos, 0.16) * 0.9
            : Math.max(levelRef.current * 0.75, nearness(lightPhase(sync), pos, 0.12) * 0.55);
        }
        light.style.opacity = o.toFixed(3);
        const lap = Math.floor((sync ? sync.getSyncTime(performance.now() / 1000) : 0) / LIGHT_PERIOD_S / 2) % 3;
        light.style.background = LIGHT_COLORS[lap]!;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [started]);

  useEffect(() => {
    if (!started) return;
    const ctx = ctxRef.current!;
    const out = outRef.current!;
    const phoneId = getPhoneId();
    const ch = openParty(code, phoneId);
    let meta: PresenceMeta = { phoneId, role: "speaker", joinedAt: Date.now(), ready: false, progress: 0, name: nameRef.current };
    const clock = createClock(ch, phoneId, setSyncMs);
    clockRef.current = clock;
    clock.attach();
    const player = new StreamPlayer(ctx, out, clock.get, () => delayRef.current);
    streamPlayerRef.current = player;
    player.muted = true; // tyst tills mitten trycker Spela
    let loadingUrl = "";
    let alive = true;

    const track = (patch: Partial<PresenceMeta>) => { meta = { ...meta, ...patch }; void ch.track(meta); };

    async function load(url: string) {
      if (bufferRef.current?.url === url || loadingUrl === url) return;
      loadingUrl = url;
      track({ ready: false, progress: 0 });
      setStatus("Laddar låten 0 %");
      try {
        const res = await fetch(url);
        const total = Number(res.headers.get("content-length") ?? 0);
        const reader = res.body!.getReader();
        const chunks: Uint8Array[] = [];
        let got = 0, lastPct = -1;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          got += value.length;
          const pct = total ? Math.floor((got / total) * 100) : 0;
          if (pct !== lastPct) { lastPct = pct; setStatus(`Laddar låten ${pct} %`); }
        }
        const all = new Uint8Array(got);
        let o = 0;
        for (const c of chunks) { all.set(c, o); o += c.length; }
        setStatus("Avkodar");
        const buffer = await ctx.decodeAudioData(all.buffer);
        if (!alive || loadingUrl !== url) return;
        bufferRef.current = { url, buffer };
        track({ ready: true, progress: 100, songUrl: url });
        setStatus("Redo");
      } catch {
        setStatus("Låten gick inte att ladda");
        loadingUrl = "";
      }
    }

    function stopPlayback() {
      const p = playRef.current;
      if (p) { try { p.source.stop(); } catch { /* */ } }
      playRef.current = null;
    }

    function play(songUrl: string, startAtHost: number) {
      const b = bufferRef.current;
      const sync = clock.get();
      if (!b || b.url !== songUrl || !sync) { setStatus("Låten är inte laddad"); return; }
      stopPlayback();
      player.muted = true;
      const startCtx = perfToCtx(ctx, sync.getLocalTime(startAtHost / 1000) * 1000);
      const src = ctx.createBufferSource();
      src.buffer = b.buffer;
      src.connect(out);
      const firstAt = Math.max(ctx.currentTime + 0.01, startCtx + delayRef.current / 1000);
      src.start(firstAt);
      playRef.current = { source: src, startCtx, firstAt, pos: null, lastCtx: firstAt, rate: 1 };
      src.onended = () => { if (playRef.current?.source === src) { playRef.current = null; setStatus("Redo"); } };
      setStatus("Spelar");
    }

    // Mjuk omsynk av filuppspelning: justera tempot högst ±2 % mot målpositionen.
    const tick = setInterval(() => {
      const p = playRef.current;
      if (!p) return;
      const now = ctx.currentTime;
      if (now < p.firstAt) return;
      if (p.pos === null) { p.pos = now - p.firstAt; p.lastCtx = now; }
      p.pos += (now - p.lastCtx) * p.rate;
      p.lastCtx = now;
      const err = now - p.startCtx - delayRef.current / 1000 - p.pos;
      const rate = Math.abs(err) < 0.0007 ? 1 : 1 + Math.max(-0.02, Math.min(0.02, err * 2));
      if (rate !== p.rate) { p.rate = rate; p.source.playbackRate.setValueAtTime(rate, now); }
    }, 40);

    ch.on("presence", { event: "sync" }, () => {
      const list = presenceList(ch.presenceState<PresenceMeta>());
      const nums = speakerNumbers(list);
      setNumber(nums.get(phoneId) ?? null);
      setTotal(Math.max(1, nums.size));
      const center = list.find((m) => m.role === "center" && m.songUrl) ?? list.find((m) => m.role === "center");
      if (center?.songUrl) void load(center.songUrl);
      else if (!center) setStatus("Väntar på mitten");
      else if (!bufferRef.current && !playRef.current) setStatus("Redo");
    });
    ch.on("broadcast", { event: "delays" }, ({ payload }) => {
      const ms = Number(payload.map?.[phoneId] ?? 0);
      delayRef.current = ms;
      setDelay(ms);
    });
    ch.on("broadcast", { event: "play" }, ({ payload }) => play(payload.songUrl, payload.startAtHost));
    ch.on("broadcast", { event: "stop" }, () => { stopPlayback(); player.muted = true; player.reset(); setStatus("Pausad"); });
    ch.on("broadcast", { event: "stream_on" }, () => { stopPlayback(); player.muted = false; player.reset(); setStatus("Spelar"); });
    ch.on("broadcast", { event: "stream_chunk" }, ({ payload }) => {
      if (playRef.current) return;
      lastChunkRef.current = performance.now();
      player.push(payload as Chunk);
    });
    ch.on("broadcast", { event: "align_go" }, ({ payload }) => {
      const sync = clock.get();
      if (payload.phoneId !== phoneId || !voiceRef.current || !sync) return;
      setMeasuring(true);
      chirpAt(voiceRef.current, sync, Number(payload.at));
      setTimeout(() => setMeasuring(false), 1200);
    });
    ch.on("broadcast", { event: "fx" }, ({ payload }) => {
      fxRef.current = { light: !!payload.light, spin: !!payload.spin };
    });
    ch.on("broadcast", { event: "room" }, ({ payload }) => { if (typeof payload.targetM === "number") setTargetM(payload.targetM); });
    ch.on("broadcast", { event: "distance" }, ({ payload }) => {
      if (payload.phoneId === phoneId && typeof payload.distanceM === "number") setDistance(payload.distanceM);
    });

    ch.subscribe(async (s) => {
      if (s !== "SUBSCRIBED") return;
      await ch.track(meta);
      ch.send({ type: "broadcast", event: "join", payload: { phoneId, role: "speaker" } });
      await clock.start();
    });

    return () => {
      alive = false;
      clearInterval(tick);
      stopPlayback();
      clock.stop();
      supabase.removeChannel(ch);
    };
  }, [started, code]);

  if (!started) {
    return (
      <Stage code={code} role="Högtalare"
        footer={
          <>
            <div className="c-name">
              <input
                className="c-input c-name-input"
                value={name}
                maxLength={NAME_MAX}
                aria-label="Ditt festnamn"
                autoComplete="off"
                onChange={(e) => setName(e.target.value)}
              />
              <button type="button" className="c-dice" aria-label="Slumpa ett nytt namn" onClick={() => setName(randomName())}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
                  <circle cx="8.5" cy="8.5" r="1.6" fill="currentColor" /><circle cx="15.5" cy="15.5" r="1.6" fill="currentColor" />
                  <circle cx="12" cy="12" r="1.6" fill="currentColor" />
                </svg>
              </button>
            </div>
            <Btn onClick={() => void become()}>Bli högtalare</Btn>
          </>
        }>
        <SoundField dots={DEMO_DOTS} highlight="me" label="Din telefon blir en punkt i ljudfältet">
          <span className="c-big" style={{ fontSize: 48 }}>?</span>
        </SoundField>
        <h1 className="c-h1">Din telefon blir en del av ljudet.</h1>
        <ol className="c-steps">
          <li>Skruva upp volymen till max.</li>
          <li>Stäng av ljudlöst-läget om du kan. Telefonen spelar ändå, men högre.</li>
          <li>Lägg telefonen där skärmen säger, med skärmen uppåt.</li>
        </ol>
      </Stage>
    );
  }

  const playingNow = live;
  numberRef.current = number;
  totalRef.current = total;
  // Rita alla högtalare runt mitten, med den här telefonen markerad på sin plats.
  const n = Math.max(total, number ?? 1);
  const dots = Array.from({ length: n }, (_, i) => ({ id: i + 1 === number ? "me" : `p${i + 1}`, label: i + 1, ok: true }));
  return (
    <Stage code={code} role="Högtalare"
      footer={
        <>
          <p className="c-lead c-center" style={{ textAlign: "center" }}>
            Lägg telefonen ca <b className="c-mint">{targetM.toFixed(1)} m</b> från mitten, vid{" "}
            <b className="c-mint">kl {clockHour(number ?? 1, total)}</b>. Exakt plats spelar ingen roll, synken mäts automatiskt.
          </p>
          <p className="c-small" style={{ textAlign: "center" }}>
            Klocka ±{syncMs === null ? "–" : syncMs.toFixed(1)} ms · fördröjning {delay > 0 ? "+" : ""}{delay} ms
            {distance !== null && <> · {distance.toFixed(2)} m från mitten</>}
          </p>
        </>
      }>
      <SoundField
        dots={dots}
        highlight="me"
        playing={playingNow}
        ping={measuring ? "me" : null}
        getLevel={() => levelRef.current}
        label={`Högtalare ${number ?? ""} av ${n}`}
        getSpin={fxRef.current.spin && playingNow ? () => spinPhase(clockRef.current?.get() ?? null) : undefined}
      >
        <span className="c-big" aria-hidden="true">{number ?? "–"}</span>
      </SoundField>
      <div ref={lightRef} className="c-light" aria-hidden="true" />
      <p className="c-h2 c-center" style={{ textAlign: "center" }}>{name}</p>
      <Status tone={measuring ? "busy" : playingNow ? "live" : "idle"}>
        {measuring ? "Synkar med mitten" : playingNow ? "Spelar" : status}
      </Status>
    </Stage>
  );
}

/** Sprid högtalarna jämnt runt mitten: högtalare n av N får en klockposition (12 = rakt fram). */
const DEMO_DOTS = Array.from({ length: 6 }, (_, i) => ({ id: i === 2 ? "me" : `d${i}`, ok: true }));

function clockHour(n: number, total: number) {
  const h = Math.round(((n - 1) * 12) / total) % 12;
  return h === 0 ? 12 : h;
}
