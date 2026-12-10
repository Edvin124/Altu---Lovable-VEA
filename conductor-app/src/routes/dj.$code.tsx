import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getPhoneId, openParty, presenceList, type PresenceMeta } from "@/lib/party";
import { createClock, type Clock } from "@/lib/clock";
import { startSender, type Sender } from "@/lib/stream";
import { Btn, Note, Stage, Status } from "@/components/conductor/stage";
import { SoundField } from "@/components/conductor/field";

export const Route = createFileRoute("/dj/$code")({
  head: ({ params }) => ({
    meta: [
      { title: `Ljudkälla ${params.code} · Conductor` },
      { name: "description", content: "Spela vad som helst från datorn i alla högtalare." },
      { property: "og:title", content: "Conductor" },
      { property: "og:description", content: "Spela vad som helst från datorn i alla högtalare." },
      { property: "og:type", content: "website" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Dj,
});

function Dj() {
  const { code } = Route.useParams();
  const [synced, setSynced] = useState<number | null>(null);
  const [center, setCenter] = useState(false);
  const [speakers, setSpeakers] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const chRef = useRef<ReturnType<typeof openParty> | null>(null);
  const clockRef = useRef<Clock | null>(null);
  const senderRef = useRef<Sender | null>(null);
  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;

  useEffect(() => {
    const phoneId = getPhoneId();
    const ch = openParty(code, phoneId);
    chRef.current = ch;
    const clock = createClock(ch, phoneId, setSynced);
    clockRef.current = clock;
    clock.attach();
    ch.on("presence", { event: "sync" }, () => {
      const list = presenceList(ch.presenceState<PresenceMeta>());
      setCenter(list.some((m) => m.role === "center"));
      setSpeakers(list.filter((m) => m.role === "speaker").length);
    });
    ch.subscribe(async (s) => {
      if (s !== "SUBSCRIBED") return;
      await ch.track({ phoneId, role: "dj", joinedAt: Date.now() });
      await clock.start();
    });
    return () => {
      senderRef.current?.stop();
      clock.stop();
      supabase.removeChannel(ch);
    };
  }, [code]);


  async function start() {
    setError("");
    try {
      senderRef.current = await startSender(
        () => clockRef.current?.get() ?? null,
        (chunk) => { void chRef.current?.send({ type: "broadcast", event: "stream_chunk", payload: chunk }); },
        () => { senderRef.current?.stop(); senderRef.current = null; setSending(false); },
      );
      setSending(true);
    } catch (e) {
      setError(
        e instanceof Error && e.message === "NO_AUDIO"
          ? "Fliken delades utan ljud. Försök igen och kryssa i Dela även flikljud."
          : "Delningen avbröts. Tryck igen och välj fliken där musiken spelas.",
      );
    }
  }

  function stop() {
    senderRef.current?.stop();
    senderRef.current = null;
    setSending(false);
  }

  return (
    <Stage code={code} role="Ljudkälla" wide
      footer={
        <>
          {sending
            ? <Btn kind="danger" onClick={stop}>Sluta sända</Btn>
            : <Btn onClick={() => void start()} disabled={!supported || !center}>Välj flik att sända</Btn>}
          {error && <Note tone="warn">{error}</Note>}
          {!supported && <Note tone="warn">Den här webbläsaren kan inte dela flikljud. Använd Chrome på en dator.</Note>}
          {supported && !center && <Note>Väntar på att mitten-telefonen öppnar festen med koden {code}.</Note>}
        </>
      }>
      <SoundField
        dots={Array.from({ length: speakers }, (_, k) => ({ id: `s${k}`, label: k + 1, ok: true }))}
        playing={sending}
        getLevel={() => Math.min(1, (senderRef.current?.level() ?? 0) * 4)}
        label={`${speakers} högtalare tar emot från datorn`}
      >
        <div className="c-core-label">
          <span className="c-h2">{sending ? "Sänder" : "Tyst"}</span>
          <span className="c-small">{speakers} högtalare</span>
        </div>
      </SoundField>
      <div style={{ display: "grid", gap: 20 }}>
        <h1 className="c-h1">Spela vad som helst.</h1>
        <ol className="c-steps">
          <li>Öppna Spotify, YouTube eller annat i en annan flik och starta musiken.</li>
          <li>Tryck Välj flik att sända, välj den fliken och kryssa i Dela även flikljud.</li>
          <li>Tryck Spela på mitten-telefonen. Datorn blir tyst och ljudet kommer från telefonerna.</li>
        </ol>
        <Status tone={synced === null ? "busy" : "idle"}>Klocka {synced === null ? "synkas …" : `synkad ±${synced.toFixed(1)} ms`}</Status>
      </div>
    </Stage>
  );
}
