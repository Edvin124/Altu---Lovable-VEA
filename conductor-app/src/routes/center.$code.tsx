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
  const clockRef = useRef<Clock | null>(null);
  const liveStreamRef = useRef(false);
  const [room, setRoom] = useState<RoomScan | null>(null);
  const roomRef = useRef<RoomScan | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [pinging, setPinging] = useState<string | null>(null);
  // Effekter som alla högtalare kör i takt via den gemensamma klockan.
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
      // Den som går med mitt i en låt ska också höras.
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
  /** Gemensam tid i ms (serverns klocka). */
  function hostNow() {
    const c = clockRef.current?.get();
    return c ? c.getSyncTime(performance.now() / 1000) * 1000 : Date.now();
  }
  async function play() {
    // Ingen automatisk ultraljudsmätning: i ett rum fullt av folk blev den fel oftare än rätt.
    // Grundsynken (serverklocka + telefonens egen ljudfördröjning) behöver ingen mätning.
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
  /** Akustisk synk: varje högtalare piper vid en gemensam tid, mitten hör när det faktiskt kommer fram. */
  async function syncAll(quiet = false) {
    const ear = earRef.current;
    const sync = clockRef.current?.get();
    if (!ear || !sync) { if (!quiet) setStatus("Starta mikrofonen först"); return; }
    while (busyRef.current) await new Promise((r) => setTimeout(r, 100));
    busyRef.current = true;
    setSyncing(true);
    if (!quiet) setStatus("Synkar …");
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
    if (!n) { if (!quiet) setStatus("Hörde inga högtalare. Volym på max och närmare mitten."); return; }
    const map = { ...delaysRef.current, ...delaysFromLags(lags) };
    setDelays(map);
    send("delays", { map });
    const spread = Math.round((Math.max(...Object.values(lags)) - Math.min(...Object.values(lags))) * 1000);
    if (!quiet) setStatus(`Synkat ${n} av ${speakersRef.current.length}. Skillnaden var ${spread} ms, nu utjämnad.`);
  }

  async function scan() {
    const ear = earRef.current;
    if (!ear) return;
    while (busyRef.current) await new Promise((r) => setTimeout(r, 100));
    busyRef.current = true;
    setStatus("Lyssnar på rummet …");
    try {
      const r = await scanRoom(ear);
      if (!r) { setStatus("Hörde inget eko. Lägg telefonen plant och försök igen."); return; }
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
  const statusText = status || (playing ? "Spelar i alla högtalare" : speakers.length
    ? `${speakers.length} ${speakers.length === 1 ? "högtalare" : "högtalare"} redo`
    : "Väntar på högtalare");

  return (
    <Stage
      code={code}
      role="Mitten"
      wide
      footer={
        <>
          <div className="c-row">
            <button className="c-toggle" aria-pressed={fx.light} onClick={() => toggleFx("light")}>
              <span className="c-toggle-dot" aria-hidden="true" />Ljusshow
            </button>
            <button className="c-toggle" aria-pressed={fx.spin} onClick={() => toggleFx("spin")}>
              <span className="c-toggle-dot" aria-hidden="true" />Snurra ljudet
            </button>
          </div>
          {playing
            ? <Btn kind="danger" onClick={stop}>Stoppa</Btn>
            : <Btn onClick={() => void play()} disabled={!canPlay}>Spela</Btn>}
        </>
      }
    >
      <div style={{ display: "grid", gap: 14 }}>
        <SoundField
          dots={speakers.map((s) => ({ id: s.phoneId, label: numbers.get(s.phoneId), ok: distances[s.phoneId] !== undefined || !!delays[s.phoneId] }))}
          playing={playing}
          ping={pinging}
          getSpin={fx.spin && playing ? () => spinPhase(clockRef.current?.get() ?? null) : undefined}
          label={`${speakers.length} högtalare runt mitten`}
        >
          {playing || !speakerUrl ? (
            <Logo size={64} animate={playing} />
          ) : (
            <div className="c-qr" aria-label="QR-kod för att bli högtalare">
              <QRCodeSVG value={speakerUrl} bgColor="#F3EFE2" fgColor="#2B2817" marginSize={0} />
            </div>
          )}
        </SoundField>
        <Status tone={statusTone}>{statusText}</Status>
      </div>

      <div style={{ display: "grid", gap: 16 }}>
        {!playing && (
          <p className="c-lead">Skanna koden för att bli högtalare. Lägg den här telefonen där ni ska dansa.</p>
        )}

        {room && (
          <Note tone="ok">
            Närmaste vägg ca {room.nearestM.toFixed(1)} m. Högtalarna står bäst {room.targetM.toFixed(1)} m från mitten.
          </Note>
        )}

        <div className="c-seg" role="group" aria-label="Ljudkälla">
          <button aria-pressed={source === "stream"} onClick={() => setSource("stream")}>Från en dator</button>
          <button aria-pressed={source === "file"} onClick={() => setSource("file")}>Ladda upp fil</button>
        </div>

        {source === "stream" ? (
          dj ? (
            <Note tone="ok">Datorn sänder. Det som spelas i fliken hörs i alla högtalare.</Note>
          ) : (
            <button className="c-source" onClick={() => { void navigator.clipboard?.writeText(djUrl); setCopied(true); }}>
              <Logo size={30} />
              <span>
                Öppna <strong>{djUrl.replace(/^https?:\/\//, "")}</strong> i Chrome på en dator och dela fliken med musiken.
                <br />{copied ? "Länken är kopierad." : "Tryck för att kopiera länken."}
              </span>
            </button>
          )
        ) : (
          <label className="c-source">
            <Logo size={30} />
            <span>{uploading ? "Laddar upp …" : songName ? <strong>{songName}</strong> : "Välj en låt (mp3, wav eller m4a)"}</span>
            <input type="file" accept=".mp3,.wav,.m4a,audio/*" className="sr-only" disabled={uploading}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
          </label>
        )}

        <details className="c-tune">
          <summary>Finsynk med ultraljud (frivilligt, i ett tyst rum)</summary>
          <div style={{ display: "grid", gap: 10, paddingTop: 12 }}>
            <p className="c-small">Synken fungerar utan detta. Ultraljudet kan finjustera när rummet är tyst.</p>
            {!earOn ? (
              <Btn kind="signal" onClick={() => void startEar()}>Starta mikrofonen</Btn>
            ) : (
              <div className="c-row">
                <Btn kind="ghost" onClick={() => void scan()} disabled={syncing}>Skanna rummet</Btn>
                <Btn kind="signal" onClick={() => void syncAll()} disabled={!speakers.length || syncing}>
                  {syncing ? "Synkar …" : "Finsynka"}
                </Btn>
              </div>
            )}
          </div>
        </details>

        {speakers.length > 0 && (
          <section aria-label="Högtalare" style={{ display: "grid", gap: 12 }}>
            <div className="c-chips">
              {speakers.map((s) => {
                const d = distances[s.phoneId];
                const v = delays[s.phoneId] ?? 0;
                const ok = d !== undefined || v !== 0;
                return (
                  <div key={s.phoneId} className={`c-chip ${ok ? "ok" : ""}`}>
                    <span className="c-chip-n">{numbers.get(s.phoneId)}</span>
                    <span className="c-chip-meta">
                      <b>{s.name || `Högtalare ${numbers.get(s.phoneId)}`}</b>
                      {ok ? `Finsynkad ${v > 0 ? "+" : ""}${v} ms` : "I takt via klockan"}
                    </span>
                  </div>
                );
              })}
            </div>
            <details className="c-tune">
              <summary>Finjustera för hand</summary>
              {speakers.map((s) => {
                const v = delays[s.phoneId] ?? 0;
                return (
                  <div key={s.phoneId} className="c-tune-row">
                    <span className="c-chip-n">{numbers.get(s.phoneId)}</span>
                    <input type="range" min={-100} max={200} step={1} value={v} aria-label={`Fördröjning högtalare ${numbers.get(s.phoneId)}`}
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
