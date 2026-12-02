import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Conductor" }] }),
  component: Index,
});

function Index() {
  return (
    <div className="flex min-h-screen items-center justify-center" style={{ backgroundColor: "#07070A" }}>
      <h1 className="text-5xl font-semibold text-white">Conductor</h1>
    </div>
  );
}
