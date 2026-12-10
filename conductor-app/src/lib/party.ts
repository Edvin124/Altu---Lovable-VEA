import { supabase } from "@/integrations/supabase/client";

export type Role = "center" | "speaker" | "dj";

export type PresenceMeta = {
  phoneId: string;
  role: Role;
  joinedAt: number;
  ready?: boolean;
  progress?: number;
  songUrl?: string;
  syncMs?: number;
  /** The party name the speaker picked, e.g. "DJ Slipper". */
  name?: string;
};

export function getPhoneId(): string {
  const k = "conductor-phone-id";
  let id = sessionStorage.getItem(k);
  if (!id) {
    id = crypto.randomUUID().slice(0, 8);
    sessionStorage.setItem(k, id);
  }
  return id;
}

export function makeCode(): string {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let s = "";
  for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

export function openParty(code: string, phoneId: string) {
  return supabase.channel(`party:${code.toUpperCase()}`, {
    config: { broadcast: { self: false }, presence: { key: phoneId } },
  });
}

/** Flatten presence state to one meta per phone. */
export function presenceList(state: Record<string, PresenceMeta[]>): PresenceMeta[] {
  return Object.values(state)
    .map((m) => m[m.length - 1])
    .filter((m): m is PresenceMeta => !!m);
}

/** Speaker numbers: order of joining, 1-based. Same result on every phone. */
export function speakerNumbers(list: PresenceMeta[]): Map<string, number> {
  const sp = list.filter((m) => m.role === "speaker").sort((a, b) => a.joinedAt - b.joinedAt || a.phoneId.localeCompare(b.phoneId));
  return new Map(sp.map((m, i) => [m.phoneId, i + 1]));
}
