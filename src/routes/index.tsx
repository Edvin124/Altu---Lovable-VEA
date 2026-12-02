import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { makeCode } from "@/lib/party";
import { Btn, Mark, Note, Rings, Stage } from "@/components/conductor/stage";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Conductor" },
      { name: "description", content: "Alla telefoner i rummet blir ett högtalarsystem, synkat med ultraljud." },
      { property: "og:title", content: "Conductor" },
      { property: "og:description", content: "Alla telefoner i rummet blir ett högtalarsystem, synkat med ultraljud." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const valid = /^[A-Z]{4}$/.test(code);
  const install = useInstall();
  return (
    <Stage
      footer={
        <>
          <Btn onClick={() => navigate({ to: "/center/$code", params: { code: makeCode() } })}>Starta en fest</Btn>
          <form
            className="c-row"
            onSubmit={(e) => { e.preventDefault(); if (valid) navigate({ to: "/speaker/$code", params: { code } }); }}
          >
            <input
              className="c-input"
              style={{ minHeight: 56, fontSize: 22 }}
              value={code}
              maxLength={4}
              placeholder="KOD"
              aria-label="Festens kod"
              autoComplete="off"
              autoCapitalize="characters"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
            />
            <Btn kind="ghost" type="submit" disabled={!valid}>Bli högtalare</Btn>
          </form>
          {install.kind === "prompt" && <Btn kind="ghost" onClick={install.run}>Installera appen</Btn>}
          {install.kind === "ios" && (
            <Note>Lägg Conductor på hemskärmen: tryck på Dela-knappen i Safari och välj Lägg till på hemskärmen.</Note>
          )}
        </>
      }
    >
      <Rings tone="amber">
        <Mark size={64} />
      </Rings>
      <h1 className="c-h1">Varje telefon i rummet blir en högtalare.</h1>
      <p className="c-lead">
        En telefon i mitten lyssnar. Ultraljud mäter var alla andra står, och ljudet når dig samtidigt från alla håll.
      </p>
    </Stage>
  );
}

type InstallEvent = Event & { prompt: () => Promise<void> };

/**
 * Vilken installationshjälp som passar telefonen.
 * Android och Chrome: webbläsaren skickar beforeinstallprompt, då visar vi en egen knapp.
 * iPhone: Safari har ingen sådan händelse, så vi förklarar Dela-menyn i stället.
 * Redan installerad (standalone): visa ingenting.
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
