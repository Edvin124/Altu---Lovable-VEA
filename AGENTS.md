<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Conductor rules
- Realtime contract (channel `party:<CODE>`, message names) is shared with sibling projects; do not rename. Extras added here: `stop {}` broadcast, presence meta carries `songUrl` (center) and `ready`/`progress` (speakers).
- Clock sync uses @ircam/sync over broadcast ping/pong (extra fields pingId, serverPingTime, serverPongTime); host time is ms since center page load. Imported dynamically in effects (CJS, browser-only).
- Speaker numbers = presence join order; computed identically on every phone, no extra message.
- All ultrasound engine calls go through `src/engine/index.ts` (placeholder, replaced later).
- Songs bucket is private (workspace blocks public buckets); center shares a 24h signed URL.
- Songs bucket has no client storage policies: uploads/reads go through server fns in `src/lib/songs.functions.ts` (signed upload token + 24h signed URL). Why: app has no sign-in, so open policies exposed every file.
