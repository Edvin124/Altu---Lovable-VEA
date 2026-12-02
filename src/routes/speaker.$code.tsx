import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPhoneId, openParty, presenceList, speakerNumbers, type PresenceMeta } from "@/lib/party";
import { answerGo, openEar, type Ear } from "@/lib/ranging";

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

type SyncClientT = {
  start: (send: unknown, receive: unknown, report: unknown) => void;
  stop: () => void;
  getLocalTime: (sync?: number) => number;
  getSyncTime: (local?: number) => number;
};

type Playback = {
  source: AudioBufferSourceNode;
  startCtx: number; // ctx time when song position 0 should play with zero delay
  firstAt: number; // ctx time source actually starts
  pos: number | null;
  lastCtx: number;
  rate: number;
};

function Speaker() {
  const { code } = Route.useParams();
  const [started, setStarted] = useState(false);
  const [number, setNumber] = useState<number | null>(null);
  const [status, setStatus] = useState("Ansluter…");
  const [syncMs, setSyncMs] = useState<number | null>(null);
  const [delay, setDelay] = useState(0);
  const [micOk, setMicOk] = useState<boolean | null>(null);

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const bufferRef = useRef<{ url: string; buffer: AudioBuffer } | null>(null);
  const delayRef = useRef(0);
  const playRef = useRef<Playback | null>(null);
  const earRef = useRef<Ear | null>(null);
  const [lastDistance, setLastDistance] = useState<number | null>(null);

  async function become() {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx({ latencyHint: "playback" });
    await ctx.resume();
    ctxRef.current = ctx;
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
      try {
        await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<unknown> } }).wakeLock?.request("screen");
      } catch { /* ignore */ }
    };
    void lock();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void lock(); });
  }

  useEffect(() => {
    if (!started) return;
    const ctx = ctxRef.current!;
    const phoneId = getPhoneId();
    const ch = openParty(code, phoneId);
    let meta: PresenceMeta = { phoneId, role: "speaker", joinedAt: Date.now(), ready: false, progress: 0 };
    let sync: SyncClientT | null = null;
    let pongCb: ((id: number, a: number, b: number, c: number) => void) | null = null;
    let loadingUrl = "";
    let alive = true;

    const track = (patch: Partial<PresenceMeta>) => {
      meta = { ...meta, ...patch };
      void ch.track(meta);
    };

    const perfToCtx = (perfMs: number) => {
      const ts = ctx.getOutputTimestamp();
      if (ts.contextTime === undefined || ts.performanceTime === undefined || ts.performanceTime === 0) {
        return ctx.currentTime + (perfMs - performance.now()) / 1000;
      }
      return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
    };

    async function load(url: string) {
      if (bufferRef.current?.url === url || loadingUrl === url) return;
      loadingUrl = url;
      track({ ready: false, progress: 0 });
      setStatus("Laddar låt… 0%");
      try {
        const res = await fetch(url);
        const total = Number(res.headers.get("content-length") ?? 0);
        const reader = res.body!.getReader();
        const chunks: Uint8Array[] = [];
        let got = 0;
        let lastPct = -1;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          got += value.length;
          const pct = total ? Math.floor((got / total) * 100) : 0;
          if (pct !== lastPct) { lastPct = pct; setStatus(`Laddar låt… ${pct}%`); }
        }
        const all = new Uint8Array(got);
        let o = 0;
        for (const c of chunks) { all.set(c, o); o += c.length; }
        setStatus("Avkodar…");
        const buffer = await ctx.decodeAudioData(all.buffer);
        if (!alive || loadingUrl !== url) return;
        bufferRef.current = { url, buffer };
        track({ ready: true, progress: 100, songUrl: url });
        setStatus("Redo");
      } catch {
        setStatus("Kunde inte ladda låten");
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
      if (!b || b.url !== songUrl || !sync) { setStatus("Låten är inte laddad"); return; }
      stopPlayback();
      const localSec = sync.getLocalTime(startAtHost / 1000);
      const startCtx = perfToCtx(localSec * 1000);
      const src = ctx.createBufferSource();
      src.buffer = b.buffer;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 16000;
      src.connect(lp).connect(ctx.destination);
      const firstAt = Math.max(ctx.currentTime + 0.01, startCtx + delayRef.current / 1000);
      src.start(firstAt);
      playRef.current = { source: src, startCtx, firstAt, pos: null, lastCtx: firstAt, rate: 1 };
      src.onended = () => { if (playRef.current?.source === src) { playRef.current = null; setStatus("Redo"); } };
      setStatus("Spelar");
    }

    // Smooth re-sync: nudge playbackRate (max ±2%) toward the target position.
    const tick = setInterval(() => {
      const p = playRef.current;
      if (!p) return;
      const now = ctx.currentTime;
      if (now < p.firstAt) return;
      if (p.pos === null) { p.pos = now - p.firstAt; p.lastCtx = now; }
      p.pos += (now - p.lastCtx) * p.rate;
      p.lastCtx = now;
      const expected = now - p.startCtx - delayRef.current / 1000;
      const err = expected - p.pos;
      const rate = Math.abs(err) < 0.0007 ? 1 : 1 + Math.max(-0.02, Math.min(0.02, err * 2));
      if (rate !== p.rate) { p.rate = rate; p.source.playbackRate.setValueAtTime(rate, now); }
    }, 40);

    ch.on("presence", { event: "sync" }, () => {
      const list = presenceList(ch.presenceState<PresenceMeta>());
      setNumber(speakerNumbers(list).get(phoneId) ?? null);
      const center = list.find((m) => m.role === "center");
      if (center?.songUrl) void load(center.songUrl);
      else if (!center) setStatus("Väntar på mitten");
      else if (!bufferRef.current) setStatus("Väntar på låt");
    });
    ch.on("broadcast", { event: "pong" }, ({ payload }) => {
      if (payload.phoneId !== phoneId || !pongCb) return;
      pongCb(payload.pingId, payload.t0, payload.serverPingTime, payload.serverPongTime);
    });
    ch.on("broadcast", { event: "delays" }, ({ payload }) => {
      const ms = Number(payload.map?.[phoneId] ?? 0);
      delayRef.current = ms;
      setDelay(ms);
    });
    ch.on("broadcast", { event: "play" }, ({ payload }) => play(payload.songUrl, payload.startAtHost));
    ch.on("broadcast", { event: "stop" }, () => { stopPlayback(); setStatus("Redo"); });
    ch.on("broadcast", { event: "measure_go" }, ({ payload }) => {
      if (payload.phoneId !== phoneId || !earRef.current) return;
      void answerGo(earRef.current, (event, p) => ch.send({ type: "broadcast", event, payload: p }), phoneId, Number(payload.n));
    });
    ch.on("broadcast", { event: "distance" }, ({ payload }) => {
      if (payload.phoneId === phoneId && typeof payload.distanceM === "number") setLastDistance(payload.distanceM);
    });

    ch.subscribe(async (s) => {
      if (s !== "SUBSCRIBED") return;
      await ch.track(meta);
      ch.send({ type: "broadcast", event: "join", payload: { phoneId, role: "speaker" } });
      const mod = await import("@ircam/sync");
      const SyncClient = (mod as unknown as { SyncClient: new (f: () => number, o?: object) => SyncClientT }).SyncClient;
      sync = new SyncClient(() => performance.now() / 1000, {
        pingSeriesDelay: { min: 3, max: 6 },
        pingSeriesPeriod: 0.15,
      });
      sync.start(
        (pingId: number, clientPingTime: number) => {
          ch.send({ type: "broadcast", event: "ping", payload: { phoneId, t0: clientPingTime, pingId } });
        },
        (cb: typeof pongCb) => { pongCb = cb; },
        (report: { travelDuration?: number; connection?: string }) => {
          if (report.connection === "online" && report.travelDuration !== undefined) {
            setSyncMs(report.travelDuration * 500);
          }
        },
      );
    });

    return () => {
      alive = false;
      clearInterval(tick);
      stopPlayback();
      sync?.stop();
      supabase.removeChannel(ch);
    };
  }, [started, code]);

  if (!started) {
    return (
      <main className="flex min-h-screen items-stretch bg-background">
        <button onClick={() => void become()} className="flex-1 bg-primary font-display text-4xl font-bold text-primary-foreground active:opacity-80">
          Bli högtalare
        </button>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-between bg-background px-6 py-8 text-foreground">
      <span className="font-mono text-sm tracking-[0.3em] text-muted-foreground">{code}</span>
      <div className="flex flex-col items-center">
        <span className="font-mono text-[11rem] font-semibold leading-none text-primary">{number ?? "–"}</span>
        <p className="mt-6 font-display text-xl">{status}</p>
        {micOk === false && <p className="mt-2 font-mono text-xs text-destructive">Ingen mikrofon</p>}
        <a href={`/place?code=${code}`} className="mt-8 border border-foreground px-5 py-3 font-mono text-xs uppercase">Hitta platsen</a>
      </div>
      <p className="font-mono text-xs text-muted-foreground">
        synk ±{syncMs === null ? "–" : syncMs.toFixed(1)} ms · fördröjning {delay > 0 ? "+" : ""}{delay} ms
        {lastDistance !== null && <> · {lastDistance.toFixed(2)} m</>}
      </p>
    </main>
  );
}
