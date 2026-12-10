import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Song files are only reachable through short-lived signed links made here,
// so the private songs bucket needs no open storage rules.
export const prepareSongUpload = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ code: z.string().regex(/^[A-Za-z0-9]{1,12}$/), fileName: z.string().min(1).max(200) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${data.code}/${Date.now()}-${data.fileName.replace(/[^\w.-]/g, "_")}`;
    const up = await supabaseAdmin.storage.from("songs").createSignedUploadUrl(path);
    if (up.error || !up.data) throw new Error("Upload unavailable");
    return { path, token: up.data.token };
  });

export const shareSong = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ path: z.string().regex(/^[A-Za-z0-9]{1,12}\/\d+-[\w.-]+$/) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const s = await supabaseAdmin.storage.from("songs").createSignedUrl(data.path, 60 * 60 * 24);
    if (s.error || !s.data) throw new Error("Share unavailable");
    return { url: s.data.signedUrl };
  });
