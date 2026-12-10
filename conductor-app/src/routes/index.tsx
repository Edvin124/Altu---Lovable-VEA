import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { makeCode } from "@/lib/party";
import { Btn, Logo, Note, Stage } from "@/components/conductor/stage";
import { SoundField } from "@/components/conductor/field";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Conductor" },
      { name: "description", content: "Every phone in the room becomes one speaker system, synced with ultrasound." },
      { property: "og:title", content: "Conductor" },
      { property: "og:description", content: "Every phone in the room becomes one speaker system, synced with ultrasound." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

// Six pretend speakers, so the start page shows what the app does before anyone taps anything.
const DEMO = Array.from({ length: 6 }, (_, i) => ({ id: `demo${i}`, ok: true }));

function Index() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const valid = /^[A-Z]{4}$/.test(code);
  const install = useInstall();
  return (
    <Stage
      wide
      footer={
        <>
          <Btn onClick={() => navigate({ to: "/center/$code", params: { code: makeCode() } })}>Start a party</Btn>
          <form
            className="c-row"
            onSubmit={(e) => { e.preventDefault(); if (valid) navigate({ to: "/speaker/$code", params: { code } }); }}
          >
            <input
              className="c-input"
              value={code}
              maxLength={4}
              placeholder="CODE"
              aria-label="Party code"
              autoComplete="off"
              autoCapitalize="characters"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
            />
            <Btn kind="ghost" type="submit" disabled={!valid}>Become a speaker</Btn>
          </form>
          {install.kind === "prompt" && <Btn kind="ghost" onClick={install.run}>Install the app</Btn>}
          {install.kind === "ios" && (
            <Note>Put Conductor on your home screen: tap Share in Safari and choose Add to Home Screen.</Note>
          )}
        </>
      }
    >
      <div className="c-intro">
        <SoundField dots={DEMO} playing label="Six phones around a center phone, the waves meet in the middle">
          <Logo size={72} animate />
        </SoundField>
      </div>
      <div className="c-intro" style={{ display: "grid", gap: 16 }}>
        <h1 className="c-h1">Every phone in the room becomes a speaker.</h1>
        <p className="c-lead">
          One phone in the middle holds the party together. All the others play in step, so the sound reaches you at the same time from every direction.
        </p>
      </div>
    </Stage>
  );
}

type InstallEvent = Event & { prompt: () => Promise<void> };

/**
 * Which install help fits this phone.
 * Android and Chrome: the browser fires beforeinstallprompt, and we show our own button.
 * iPhone: Safari has no such event, so we explain the Share menu instead.
 * Already installed (standalone): show nothing.
 */
function useInstall() {
  const [state, setState] = useState<{ kind: "none" | "ios" | "prompt"; run: () => void }>({ kind: "none", run: () => {} });
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    if (ios) setState({ kind: "ios", run: () => {} });
    const onPrompt = (e: Event) => {
      e.preventDefault();
      const ev = e as InstallEvent;
      setState({ kind: "prompt", run: () => { void ev.prompt(); setState({ kind: "none", run: () => {} }); } });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  return state;
}
