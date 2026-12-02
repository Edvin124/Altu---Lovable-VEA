import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Btn, Note, Rings, Stage } from "@/components/conductor/stage";
import { supabase } from "@/integrations/supabase/client";
import { prepareSongUpload, shareSong } from "@/lib/songs.functions";
import { getPhoneId, openParty, presenceList, speakerNumbers, type PresenceMeta } from "@/lib/party";
import { openMic } from "@/engine";
import { CENTER_CHIRP_S, chirpAndListen, delaysFromDistances, distanceFrom, openEar, type Arrivals, type Ear } from "@/lib/ranging";

export const Route = createFileRoute("/center/$code")({
  head: ({ params }) => ({
    meta: [
      { title: `Mitten ${params.code} · Conductor` },
      { name: "description", content: "Mittentelefonen styr orkestern." },
      { property: "og:title", content: "Conductor" },
      { property: "og:description", content: "Mittentelefonen styr orkestern." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Center,
});

type Channel = ReturnType<typeof openParty>;

function Center() {
  const { code } = Route.useParams();
  const [origin, setOrigin] = useState("");
  const [peers, setPeers] = useState<PresenceMeta[]>([]);
  const [delays, setDelays] = useState<Record<string, number>>({});
  const [songUrl, setSongUrl] = useState<string>("");
  const [songName, setSongName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [beat, setBeat] = useState(0);
  const [status, setStatus] = useState("");
  const [source, setSource] = useState<"stream" | "file">("stream");
  const [copied, setCopied] = useState(false);
  const [earOn, setEarOn] = useState(false);
  const [distances, setDistances] = useState<Record<string, number>>({});
  const earRef = useRef<Ear | null>(null);
  // Mätkö: mitten piper och lyssnar för en högtalare i taget, annars krockar pipen.
  const queueRef = useRef<string[]>([]);
  const busyRef = useRef(false);
  const seqRef = useRef(0);
  const reportsRef = useRef(new Map<number, (r: (Arrivals & { fail?: boolean }) | null) => void>());
  const chRef = useRef<Channel | null>(null);
  const metaRef = useRef<PresenceMeta | null>(null);
  const delaysRef = useRef(delays);
  const liveStreamRef = useRef(false);
  delaysRef.current = delays;

  useEffect(() => {
    setOrigin(window.location.origin);
    const phoneId = getPhoneId();
    const ch = openParty(code, phoneId);
    chRef.current = ch;
    metaRef.current = { phoneId, role: "center", joinedAt: Date.now() };
    const t0 = performance.now();
    const hostTime = () => (performance.now() - t0) / 1000;
    let server: { start: (s: unknown, r: unknown) => void } | null = null;
    let pingCb: ((id: number, t: number) => void) | null = null;
    let replyTo = "";

    ch.on("presence", { event: "sync" }, () => setPeers(presenceList(ch.presenceState<PresenceMeta>())));
    ch.on("broadcast", { event: "join" }, () => {
      ch.send({ type: "broadcast", event: "delays", payload: { map: delaysRef.current } });
      // Den som går med mitt i en låt ska också höras.
      if (liveStreamRef.current) ch.send({ type: "broadcast", event: "stream_on", payload: {} });
    });
    ch.on("broadcast", { event: "ping" }, ({ payload }) => {
      if (!pingCb) return;
      replyTo = payload.phoneId;
      pingCb(payload.pingId, payload.t0);
    });
    ch.on("broadcast", { event: "measure_req" }, ({ payload }) => enqueue(String(payload.phoneId)));
    ch.on("broadcast", { event: "measure_report" }, ({ payload }) => {
      reportsRef.current.get(Number(payload.n))?.(payload.fail ? null : payload);
    });

    import("@ircam/sync").then((mod) => {
      const SyncServer = (mod as unknown as { SyncServer: new (f: () => number) => typeof server }).SyncServer;
      server = new SyncServer(hostTime);
      server!.start(
        (pingId: number, clientPingTime: number, serverPingTime: number, serverPongTime: number) => {
          ch.send({
            type: "broadcast",
            event: "pong",
            payload: { phoneId: replyTo, t0: clientPingTime, tHost: serverPongTime * 1000, pingId, serverPingTime, serverPongTime },
          });
        },
        (cb: (id: number, t: number) => void) => { pingCb = cb; },
      );
    });
    (window as unknown as { __hostNowMs: () => number }).__hostNowMs = () => hostTime() * 1000;

    ch.subscribe(async (s) => {
      if (s === "SUBSCRIBED") {
        await ch.track(metaRef.current!);
        ch.send({ type: "broadcast", event: "join", payload: { phoneId, role: "center" } });
      }
    });
    return () => { supabase.removeChannel(ch); };
  }, [code]);

  // 120 BPM pulse while playing
  useEffect(() => {
    if (!playing) return;
    const i = setInterval(() => setBeat((b) => b + 1), 500);
    return () => clearInterval(i);
  }, [playing]);

  const numbers = useMemo(() => speakerNumbers(peers), [peers]);
  const speakers = useMemo(
    () => peers.filter((p) => p.role === "speaker").sort((a, b) => (numbers.get(a.phoneId) ?? 0) - (numbers.get(b.phoneId) ?? 0)),
    [peers, numbers],
  );
  const allReady = speakers.length > 0 && !!songUrl && speakers.every((s) => s.ready && s.songUrl === songUrl);

  function enqueue(id: string) {
    if (!queueRef.current.includes(id)) queueRef.current.push(id);
    void pump();
  }

  async function pump() {
    if (busyRef.current) return;
    const ear = earRef.current;
    if (!ear) return;
    busyRef.current = true;
    try {
      while (queueRef.current.length) {
        const id = queueRef.current.shift()!;
        const n = ++seqRef.current;
        const report = new Promise<(Arrivals & { fail?: boolean }) | null>((res) => {
          reportsRef.current.set(n, res);
          setTimeout(() => res(null), 4000);
        });
        send("measure_go", { phoneId: id, n });
        const mine = await chirpAndListen(ear, CENTER_CHIRP_S, false);
        const theirs = await report;
        reportsRef.current.delete(n);
        if (!mine || !theirs) {
          send("distance", { phoneId: id, n, fail: true });
          continue;
        }
        const d = distanceFrom(theirs, mine);
        if (!Number.isFinite(d) || d < 0 || d > 15) {
          send("distance", { phoneId: id, n, fail: true });
          continue;
        }
        send("distance", { phoneId: id, n, distanceM: Math.round(d * 100) / 100 });
        setDistances((prev) => ({ ...prev, [id]: d }));
      }
    } finally {
      busyRef.current = false;
    }
  }

  async function startEar() {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      await ctx.resume();
      earRef.current = await openEar(ctx, await openMic());
      setEarOn(true);
      setStatus("");
      void pump();
    } catch {
      setStatus("Mikrofonen kunde inte startas");
    }
  }

  async function upload(file: File) {
    setUploading(true);
    setStatus("Laddar upp…");
    let path: string, signedUrl: string;
    try {
      const prep = await prepareSongUpload({ data: { code, fileName: file.name } });
      path = prep.path;
      const up = await supabase.storage.from("songs").uploadToSignedUrl(path, prep.token, file, { contentType: file.type || "audio/mpeg" });
      if (up.error) throw up.error;
    } catch { setStatus("Uppladdning misslyckades"); setUploading(false); return; }
    try { signedUrl = (await shareSong({ data: { path } })).url; }
    catch { setUploading(false); setStatus("Kunde inte dela låten"); return; }
    setUploading(false);
    const signed = { data: { signedUrl } };
    setSongUrl(signed.data.signedUrl);
    setSongName(file.name);
    setStatus("");
    metaRef.current = { ...metaRef.current!, songUrl: signed.data.signedUrl };
    await chRef.current?.track(metaRef.current);
  }

  function send(event: string, payload: Record<string, unknown>) {
    chRef.current?.send({ type: "broadcast", event, payload });
  }
  function hostNow() {
    return (window as unknown as { __hostNowMs: () => number }).__hostNowMs();
  }
  function play() {
    send("delays", { map: delays });
    if (source === "stream") { liveStreamRef.current = true; send("stream_on", {}); setPlaying(true); return; }
    send("play", { songUrl, startAtHost: hostNow() + 3000 });
    setTimeout(() => setPlaying(true), 3000);
  }
  function stop() {
    liveStreamRef.current = false;
    send("stop", {});
    setPlaying(false);
  }
  async function calibrate() {
    if (!earRef.current) { setStatus("Starta mikrofonen först"); return; }
    setStatus("Kalibrerar…");
    speakers.forEach((s) => enqueue(s.phoneId));
    while (busyRef.current || queueRef.current.length) await new Promise((r) => setTimeout(r, 200));
    setDistances((dist) => {
      const ids = speakers.map((s) => s.phoneId).filter((id) => dist[id] !== undefined);
      if (!ids.length) { setStatus("Ingen mätning lyckades. Höj volymen eller flytta närmare."); return dist; }
      const auto = delaysFromDistances(Object.fromEntries(ids.map((id) => [id, dist[id]!])));
      const map = { ...delaysRef.current, ...auto };
      setDelays(map);
      send("delays", { map });
      setStatus(`Kalibrerat ${ids.length} av ${speakers.length}`);
      return dist;
    });
  }
  function setDelay(id: string, ms: number) {
    const map = { ...delays, [id]: ms };
    setDelays(map);
    send("delays", { map });
  }

  const speakerUrl = origin ? `${origin}/speaker/${code}` : "";
  const djUrl = origin ? `${origin}/dj/${code}` : "";
  const dj = peers.find((p) => p.role === "dj");
  const placed = speakers.filter((s) => distances[s.phoneId] !== undefined).length;
  const canPlay = source === "stream" ? !!dj && speakers.length > 0 : allReady;

  return (
    <Stage
      code={code}
      role="Mitten"
      footer={
        <>
          {!earOn ? (
            <Btn kind="signal" onClick={() => void startEar()}>Starta mikrofonen</Btn>
          ) : (
            <Btn kind="signal" onClick={() => void calibrate()} disabled={!speakers.length}>
              Mät alla högtalare {placed ? `(${placed}/${speakers.length})` : ""}
            </Btn>
          )}
          <div className="c-row">
            <Btn onClick={play} disabled={!canPlay || playing}>Spela</Btn>
            <Btn kind="danger" onClick={stop} disabled={!playing}>Stoppa</Btn>
          </div>
          {status && <Note>{status}</Note>}
        </>
      }
    >
      <Rings tone={playing ? "amber" : "quiet"} live={playing} level={playing ? (beat % 2 ? 0.6 : 0.15) : 0}>
        {speakerUrl && (
          <div className="c-qr" aria-label="QR-kod för att bli högtalare">
            <QRCodeSVG value={speakerUrl} bgColor="#F4EEE6" fgColor="#110D18" marginSize={0} />
          </div>
        )}
      </Rings>
      <p className="c-small c-center" style={{ textAlign: "center" }}>
        Skanna för att bli högtalare. Lägg den här telefonen där ni ska dansa.
      </p>

      <div className="c-seg" role="group" aria-label="Ljudkälla">
        <button aria-pressed={source === "stream"} onClick={() => setSource("stream")}>Från en dator</button>
        <button aria-pressed={source === "file"} onClick={() => setSource("file")}>Ladda upp fil</button>
      </div>

      {source === "stream" ? (
        dj ? (
          <Note tone="ok">Datorn sänder. Spotify, YouTube eller vad som helst som spelas i fliken hörs i alla högtalare.</Note>
        ) : (
          <div className="c-field" onClick={() => { void navigator.clipboard?.writeText(djUrl); setCopied(true); }}>
            <span>
              Öppna <strong>{djUrl.replace(/^https?:\/\//, "")}</strong> i Chrome på en dator och dela fliken där musiken spelas.
              <br />{copied ? "Länken är kopierad." : "Tryck för att kopiera länken."}
            </span>
          </div>
        )
      ) : (
        <label className="c-field">
          <span>{uploading ? "Laddar upp …" : songName ? <strong>{songName}</strong> : "Välj en låt (mp3, wav eller m4a)"}</span>
          <input type="file" accept=".mp3,.wav,.m4a,audio/*" className="sr-only" disabled={uploading}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        </label>
      )}

      <section className="c-list" aria-label="Högtalare">
        {speakers.length === 0 && <Note>Inga högtalare än. Be folk skanna koden.</Note>}
        {speakers.map((s) => {
          const v = delays[s.phoneId] ?? 0;
          const d = distances[s.phoneId];
          const ready = source === "stream" ? d !== undefined : s.ready && s.songUrl === songUrl && !!songUrl;
          return (
            <div key={s.phoneId} className="c-item">
              <span className={`c-dot ${ready ? "ok" : ""}`}>{numbers.get(s.phoneId)}</span>
              <input type="range" min={-100} max={100} step={1} value={v} aria-label={`Fördröjning högtalare ${numbers.get(s.phoneId)}`}
                onChange={(e) => setDelay(s.phoneId, Number(e.target.value))} />
              <span className="c-item-meta">
                <b>{d !== undefined ? <span className="c-signal">{d.toFixed(2)} m</span> : "ej mätt"}</b>
                {v > 0 ? "+" : ""}{v} ms
              </span>
            </div>
          );
        })}
      </section>
    </Stage>
  );
}
