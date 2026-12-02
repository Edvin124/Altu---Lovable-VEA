import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPhoneId, openParty, presenceList, speakerNumbers, type PresenceMeta } from "@/lib/party";
import { answerGo, chirpAt, openEar, type Ear } from "@/lib/ranging";
import { createClock, perfToCtx, type Clock } from "@/lib/clock";
import { StreamPlayer, type Chunk } from "@/lib/stream";
import { Btn, Note, Rings, Stage } from "@/components/conductor/stage";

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
  const [number, setNumber] = useState<number | null>(null);
  const [status, setStatus] = useState("Ansluter");
  const [syncMs, setSyncMs] = useState<number | null>(null);
  const [delay, setDelay] = useState(0);
  const [micOk, setMicOk] = useState<boolean | null>(null);
  const [distance, setDistance] = useState<number | null>(null);
  const [targetM, setTargetM] = useState(2);
  const [total, setTotal] = useState(1);
  const [measuring, setMeasuring] = useState(false);
  const [level, setLevel] = useState(0);
  const [live, setLive] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const outRef = useRef<AudioNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const bufferRef = useRef<{ url: string; buffer: AudioBuffer } | null>(null);
  const delayRef = useRef(0);
  const playRef = useRef<Playback | null>(null);
  const earRef = useRef<Ear | null>(null);
  const clockRef = useRef<Clock | null>(null);
  const streamPlayerRef = useRef<StreamPlayer | null>(null);
  const lastChunkRef = useRef(0);

  async function become() {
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
    outRef.current = lp;
    analyserRef.current = an;
    setStarted(true);
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      earRef.current = await openEar(ctx, streamRef.current);
      setMicOk(true);
    } catch {
      setMicOk(false);
    }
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
        setLevel((l) => l * 0.6 + Math.min(1, Math.sqrt(sum / data.length) * 4) * 0.4);
      }
      setLive(!!playRef.current || performance.now() - lastChunkRef.current < 1500);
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
    let meta: PresenceMeta = { phoneId, role: "speaker", joinedAt: Date.now(), ready: false, progress: 0 };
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
    ch.on("broadcast", { event: "measure_go" }, ({ payload }) => {
      if (payload.phoneId !== phoneId || !earRef.current) return;
      setMeasuring(true);
      void answerGo(earRef.current, (event, p) => ch.send({ type: "broadcast", event, payload: p }), phoneId, Number(payload.n))
        .finally(() => setMeasuring(false));
    });
    ch.on("broadcast", { event: "align_go" }, ({ payload }) => {
      const sync = clock.get();
      if (payload.phoneId !== phoneId || !earRef.current || !sync) return;
      setMeasuring(true);
      chirpAt(earRef.current, sync, Number(payload.at));
      setTimeout(() => setMeasuring(false), 1200);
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
        footer={<Btn onClick={() => void become()}>Bli högtalare</Btn>}>
        <Rings tone="quiet"><span className="c-big" style={{ fontSize: 56 }}>?</span></Rings>
        <h1 className="c-h1">Din telefon blir en del av ljudet.</h1>
        <ol className="c-steps">
          <li>Skruva upp volymen till max.</li>
          <li>Tillåt mikrofonen. Den hör ultraljudet som mäter avståndet.</li>
          <li>Lägg telefonen där du blir tillsagd, skärmen uppåt.</li>
        </ol>
      </Stage>
    );
  }

  const playingNow = live;
  return (
    <Stage code={code} role="Högtalare"
      footer={
        <>
          <p className="c-lead" style={{ textAlign: "center", margin: "0 auto" }}>
            Lägg telefonen ca <b className="c-signal">{targetM.toFixed(1)} m</b> från mitten, vid{" "}
            <b className="c-signal">kl {clockHour(number ?? 1, total)}</b>. Exakt plats spelar ingen roll, synken mäts automatiskt.
          </p>
          <p className="c-small" style={{ textAlign: "center" }}>
            Synk ±{syncMs === null ? "–" : syncMs.toFixed(1)} ms · fördröjning {delay > 0 ? "+" : ""}{delay} ms
            {distance !== null && <> · <span className="c-signal">{distance.toFixed(2)} m</span> från mitten</>}
          </p>
        </>
      }>
      <Rings tone={measuring ? "signal" : playingNow ? "amber" : "quiet"} live={playingNow || measuring} level={measuring ? 0.5 : level}>
        <span className="c-big" aria-label={`Högtalare ${number ?? ""}`}>{number ?? "–"}</span>
      </Rings>
      <div style={{ textAlign: "center" }}>
        <p style={{ fontSize: 22, fontWeight: 700 }}>{measuring ? "Mäter avståndet" : playingNow ? "Spelar" : status}</p>
        {micOk === false && <Note tone="warn">Mikrofonen är av. Avståndet kan inte mätas, men musiken spelar.</Note>}
      </div>
    </Stage>
  );
}

/** Sprid högtalarna jämnt runt mitten: högtalare n av N får en klockposition (12 = rakt fram). */
function clockHour(n: number, total: number) {
  const h = Math.round(((n - 1) * 12) / total) % 12;
  return h === 0 ? 12 : h;
}
