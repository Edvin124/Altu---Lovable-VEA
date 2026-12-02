import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { makeCode } from "@/lib/party";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Conductor" },
      { name: "description", content: "Gör alla telefoner i rummet till ett högtalarsystem." },
      { property: "og:title", content: "Conductor" },
      { property: "og:description", content: "Gör alla telefoner i rummet till ett högtalarsystem." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 bg-background px-6">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted-foreground">Conductor</p>
      <button
        onClick={() => navigate({ to: "/center/$code", params: { code: makeCode() } })}
        className="h-56 w-56 rounded-full bg-primary font-display text-2xl font-bold text-primary-foreground transition-transform active:scale-95"
      >
        Skapa orkester
      </button>
    </main>
  );
}
