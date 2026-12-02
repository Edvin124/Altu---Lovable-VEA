import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { makeCode } from "@/lib/party";
import { Btn, Mark, Rings, Stage } from "@/components/conductor/stage";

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
