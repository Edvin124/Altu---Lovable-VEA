import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Btn, Logo, Note, Stage, Status } from "@/components/conductor/stage";
import { SoundField } from "@/components/conductor/field";
import { spinPhase } from "@/lib/fx";
import { supabase } from "@/integrations/supabase/client";
import { prepareSongUpload, shareSong } from "@/lib/songs.functions";
import { getPhoneId, openParty, presenceList, speakerNumbers, type PresenceMeta } from "@/lib/party";
import { openMic } from "@/engine";
import { createClock, type Clock } from "@/lib/clock";
import { ALIGN_LEAD_S, CENTER_CHIRP_S, chirpAndListen, delaysFromLags, distanceFrom, listenLag, openEar, scanRoom, type Arrivals, type Ear, type RoomScan } from "@/lib/ranging";

export const Route = createFileRoute("/center/$code")({
  head: ({ params }) => ({
    meta: [
      { title: `Center ${params.code} · Conductor` },
      { name: "description", content: "The center phone conducts the orchestra." },
      { property: "og:title", content: "Conductor" },
      { property: "og:description", content: "The center phone conducts the orchestra." },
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
  // Measurement queue: the center chirps and listens for one speaker at a time, otherwise the chirps collide.
  const queueRef = useRef<string[]>([]);
  const busyRef = useRef(false);
  const seqRef = useRef(0);
  const reportsRef = useRef(new Map<number, (r: (Arrivals & { fail?: boolean }) | null) => void>());
  const chRef = useRef<Channel | null>(null);
  const metaRef = useRef<PresenceMeta | null>(null);
  const delaysRef = useRef(delays);
  const clockRef = useRef<Clock | null>(null);
  const liveStreamRef = useRef(false);
  const [room, setRoom] = useState<RoomScan | null>(null);
  const roomRef = useRef<RoomScan | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [pinging, setPinging] = useState<string | null>(null);
  // Effects that every speaker runs in step via the shared clock.
  const [fx, setFx] = useState({ light: true, spin: false });
  const fxRef = useRef(fx);
  fxRef.current = fx;
  const speakersRef = useRef<PresenceMeta[]>([]);
  delaysRef.current = delays;

  useEffect(() => {
    setOrigin(window.location.origin);
    const phoneId = getPhoneId();
    const ch = openParty(code, phoneId);
    chRef.current = ch;
    metaRef.current = { phoneId, role: "center", joinedAt: Date.now() };
    const clock = createClock(ch, phoneId);
    clockRef.current = clock;

    ch.on("presence", { event: "sync" }, () => setPeers(presenceList(ch.presenceState<PresenceMeta>())));
    ch.on("broadcast", { event: "join" }, () => {
      ch.send({ type: "broadcast", event: "delays", payload: { map: delaysRef.current } });
      // Someone who joins in the middle of a song should be heard too.
      if (liveStreamRef.current) ch.send({ type: "broadcast", event: "stream_on", payload: {} });
      if (roomRef.current) ch.send({ type: "broadcast", event: "room", payload: { targetM: roomRef.current.targetM } });
      ch.send({ type: "broadcast", event: "fx", payload: fxRef.current });
    });
    ch.on("broadcast", { event: "measure_req" }, ({ payload }) => enqueue(String(payload.phoneId)));
    ch.on("broadcast", { event: "measure_report" }, ({ payload }) => {
      reportsRef.current.get(Number(payload.n))?.(payload.fail ? null : payload);
    });

    void clock.start();

    ch.subscribe(async (s) => {
      if (s === "SUBSCRIBED") {
        await ch.track(metaRef.current!);
        ch.send({ type: "broadcast", event: "join", payload: { phoneId, role: "center" } });
      }
    });
    return () => { clock.stop(); supabase.removeChannel(ch); };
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
  speakersRef.current = speakers;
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
      setStatus("The microphone could not be started");
    }
  }

  async function upload(file: File) {
    setUploading(true);
    setStatus("Uploading…");
    let path: string, signedUrl: string;
    try {
      const prep = await prepareSongUpload({ data: { code, fileName: file.name } });
      path = prep.path;
      const up = await supabase.storage.from("songs").uploadToSignedUrl(path, prep.token, file, { contentType: file.type || "audio/mpeg" });
      if (up.error) throw up.error;
    } catch { setStatus("Upload failed"); setUploading(false); return; }
    try { signedUrl = (await shareSong({ data: { path } })).url; }
    catch { setUploading(false); setStatus("Could not share the song"); return; }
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
  /** Shared time in ms (the server's clock). */
  function hostNow() {
    const c = clockRef.current?.get();
    return c ? c.getSyncTime(performance.now() / 1000) * 1000 : Date.now();
  }
  async function play() {
    // No automatic ultrasound measurement: in a room full of people it was wrong more often than right.
    // The base sync (server clock + the phone's own output latency) needs no measurement.
    send("delays", { map: delaysRef.current });
    if (source === "stream") { liveStreamRef.current = true; send("stream_on", {}); setPlaying(true); return; }
    send("play", { songUrl, startAtHost: hostNow() + 3000 });
    setTimeout(() => setPlaying(true), 3000);
  }
  function toggleFx(key: "light" | "spin") {
    const next = { ...fxRef.current, [key]: !fxRef.current[key] };
    setFx(next);
    send("fx", next);
  }
  function stop() {
    liveStreamRef.current = false;
    send("stop", {});
    setPlaying(false);
  }
  /** Acoustic sync: each speaker chirps at a shared time, and the center hears when it actually arrives. */
  async function syncAll(quiet = false) {
    const ear = earRef.current;
    const sync = clockRef.current?.get();
    if (!ear || !sync) { if (!quiet) setStatus("Start the microphone first"); return; }
    while (busyRef.current) await new Promise((r) => setTimeout(r, 100));
    busyRef.current = true;
    setSyncing(true);
    if (!quiet) setStatus("Syncing …");
    const lags: Record<string, number> = {};
    try {
      for (const sp of speakersRef.current) {
        const at = sync.getSyncTime(performance.now() / 1000) + ALIGN_LEAD_S;
        setPinging(sp.phoneId);
        send("align_go", { phoneId: sp.phoneId, at });
        const lag = await listenLag(ear, sync, at);
        if (lag !== null) lags[sp.phoneId] = lag;
      }
    } finally {
      busyRef.current = false;
      setSyncing(false);
      setPinging(null);
      void pump();
    }
    const n = Object.keys(lags).length;
    if (!n) { if (!quiet) setStatus("Heard no speakers. Turn the volume to max and move closer to the center."); return; }
    const map = { ...delaysRef.current, ...delaysFromLags(lags) };
    setDelays(map);
    send("delays", { map });
    const spread = Math.round((Math.max(...Object.values(lags)) - Math.min(...Object.values(lags))) * 1000);
    if (!quiet) setStatus(`Synced ${n} of ${speakersRef.current.length}. The difference was ${spread} ms, now evened out.`);
  }

  async function scan() {
    const ear = earRef.current;
    if (!ear) return;
    while (busyRef.current) await new Promise((r) => setTimeout(r, 100));
    busyRef.current = true;
    setStatus("Listening to the room …");
    try {
      const r = await scanRoom(ear);
      if (!r) { setStatus("Heard no echo. Lay the phone flat and try again."); return; }
      setRoom(r);
      roomRef.current = r;
      send("room", { targetM: r.targetM });
      setStatus("");
    } finally {
      busyRef.current = false;
      void pump();
    }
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

  const statusTone = syncing ? "busy" : playing ? "live" : "idle";
  const statusText = status || (playing ? "Playing on every speaker" : speakers.length
    ? `${speakers.length} ${speakers.length === 1 ? "speaker" : "speakers"} ready`
    : "Waiting for speakers");

  return (
    <Stage
      code={code}
      role="Center"
      wide
      footer={
        <>
          <div className="c-row">
            <button className="c-toggle" aria-pressed={fx.light} onClick={() => toggleFx("light")}>
              <span className="c-toggle-dot" aria-hidden="true" />Light show
            </button>
            <button className="c-toggle" aria-pressed={fx.spin} onClick={() => toggleFx("spin")}>
              <span className="c-toggle-dot" aria-hidden="true" />Spin the sound
            </button>
          </div>
          {playing
            ? <Btn kind="danger" onClick={stop}>Stop</Btn>
            : <Btn onClick={() => void play()} disabled={!canPlay}>Play</Btn>}
        </>
      }
    >
      <div style={{ display: "grid", gap: 14 }}>
        <SoundField
          dots={speakers.map((s) => ({ id: s.phoneId, label: numbers.get(s.phoneId), ok: distances[s.phoneId] !== undefined || !!delays[s.phoneId] }))}
          playing={playing}
          ping={pinging}
          getSpin={fx.spin && playing ? () => spinPhase(clockRef.current?.get() ?? null) : undefined}
          label={`${speakers.length} speakers around the center`}
        >
          {playing || !speakerUrl ? (
            <Logo size={64} animate={playing} />
          ) : (
            <div className="c-qr" aria-label="QR code to become a speaker">
              <QRCodeSVG value={speakerUrl} bgColor="#F3EFE2" fgColor="#2B2817" marginSize={0} />
            </div>
          )}
        </SoundField>
        <Status tone={statusTone}>{statusText}</Status>
      </div>

      <div style={{ display: "grid", gap: 16 }}>
        {!playing && (
          <p className="c-lead">Scan the code to become a speaker. Put this phone where you will be dancing.</p>
        )}

        {room && (
          <Note tone="ok">
            Nearest wall about {room.nearestM.toFixed(1)} m. The speakers work best {room.targetM.toFixed(1)} m from the center.
          </Note>
        )}

        <div className="c-seg" role="group" aria-label="Audio source">
          <button aria-pressed={source === "stream"} onClick={() => setSource("stream")}>From a computer</button>
          <button aria-pressed={source === "file"} onClick={() => setSource("file")}>Upload a file</button>
        </div>

        {source === "stream" ? (
          dj ? (
            <Note tone="ok">The computer is sending. Whatever plays in the tab is heard on every speaker.</Note>
          ) : (
            <button className="c-source" onClick={() => { void navigator.clipboard?.writeText(djUrl); setCopied(true); }}>
              <Logo size={30} />
              <span>
                Open <strong>{djUrl.replace(/^https?:\/\//, "")}</strong> in Chrome on a computer and share the tab with the music.
                <br />{copied ? "The link is copied." : "Tap to copy the link."}
              </span>
            </button>
          )
        ) : (
          <label className="c-source">
            <Logo size={30} />
            <span>{uploading ? "Uploading …" : songName ? <strong>{songName}</strong> : "Choose a song (mp3, wav or m4a)"}</span>
            <input type="file" accept=".mp3,.wav,.m4a,audio/*" className="sr-only" disabled={uploading}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
          </label>
        )}

        <details className="c-tune">
          <summary>Fine-tune with ultrasound (optional, in a quiet room)</summary>
          <div style={{ display: "grid", gap: 10, paddingTop: 12 }}>
            <p className="c-small">Sync works without this. Ultrasound can fine-tune it when the room is quiet.</p>
            {!earOn ? (
              <Btn kind="signal" onClick={() => void startEar()}>Start the microphone</Btn>
            ) : (
              <div className="c-row">
                <Btn kind="ghost" onClick={() => void scan()} disabled={syncing}>Scan the room</Btn>
                <Btn kind="signal" onClick={() => void syncAll()} disabled={!speakers.length || syncing}>
                  {syncing ? "Syncing …" : "Fine-tune"}
                </Btn>
              </div>
            )}
          </div>
        </details>

        {speakers.length > 0 && (
          <section aria-label="Speakers" style={{ display: "grid", gap: 12 }}>
            <div className="c-chips">
              {speakers.map((s) => {
                const d = distances[s.phoneId];
                const v = delays[s.phoneId] ?? 0;
                const ok = d !== undefined || v !== 0;
                return (
                  <div key={s.phoneId} className={`c-chip ${ok ? "ok" : ""}`}>
                    <span className="c-chip-n">{numbers.get(s.phoneId)}</span>
                    <span className="c-chip-meta">
                      <b>{s.name || `Speaker ${numbers.get(s.phoneId)}`}</b>
                      {ok ? `Fine-tuned ${v > 0 ? "+" : ""}${v} ms` : "In step via the clock"}
                    </span>
                  </div>
                );
              })}
            </div>
            <details className="c-tune">
              <summary>Adjust by hand</summary>
              {speakers.map((s) => {
                const v = delays[s.phoneId] ?? 0;
                return (
                  <div key={s.phoneId} className="c-tune-row">
                    <span className="c-chip-n">{numbers.get(s.phoneId)}</span>
                    <input type="range" min={-100} max={200} step={1} value={v} aria-label={`Delay for speaker ${numbers.get(s.phoneId)}`}
                      onChange={(e) => setDelay(s.phoneId, Number(e.target.value))} />
                    <span>{v > 0 ? "+" : ""}{v} ms</span>
                  </div>
                );
              })}
            </details>
          </section>
        )}
      </div>
    </Stage>
  );
}
