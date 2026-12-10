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
      { title: `Audio source ${params.code} · Conductor` },
      { name: "description", content: "Play anything from your computer on every speaker." },
      { property: "og:title", content: "Conductor" },
      { property: "og:description", content: "Play anything from your computer on every speaker." },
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
          ? "The tab was shared without audio. Try again and tick Also share tab audio."
          : "Sharing was cancelled. Tap again and pick the tab where the music is playing.",
      );
    }
  }

  function stop() {
    senderRef.current?.stop();
    senderRef.current = null;
    setSending(false);
  }

  return (
    <Stage code={code} role="Source" wide
      footer={
        <>
          {sending
            ? <Btn kind="danger" onClick={stop}>Stop sending</Btn>
            : <Btn onClick={() => void start()} disabled={!supported || !center}>Choose a tab to send</Btn>}
          {error && <Note tone="warn">{error}</Note>}
          {!supported && <Note tone="warn">This browser cannot share tab audio. Use Chrome on a computer.</Note>}
          {supported && !center && <Note>Waiting for the center phone to open the party with the code {code}.</Note>}
        </>
      }>
      <SoundField
        dots={Array.from({ length: speakers }, (_, k) => ({ id: `s${k}`, label: k + 1, ok: true }))}
        playing={sending}
        getLevel={() => Math.min(1, (senderRef.current?.level() ?? 0) * 4)}
        label={`${speakers} speakers receiving from the computer`}
      >
        <div className="c-core-label">
          <span className="c-h2">{sending ? "Sending" : "Silent"}</span>
          <span className="c-small">{speakers} {speakers === 1 ? "speaker" : "speakers"}</span>
        </div>
      </SoundField>
      <div style={{ display: "grid", gap: 20 }}>
        <h1 className="c-h1">Play anything.</h1>
        <ol className="c-steps">
          <li>Open Spotify, YouTube or anything else in another tab and start the music.</li>
          <li>Tap Choose a tab to send, pick that tab and tick Also share tab audio.</li>
          <li>Tap Play on the center phone. The computer goes quiet and the sound comes from the phones.</li>
        </ol>
        <Status tone={synced === null ? "busy" : "idle"}>Clock {synced === null ? "syncing …" : `synced ±${synced.toFixed(1)} ms`}</Status>
      </div>
    </Stage>
  );
}
