import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { SEND_INTERVAL_MS, SendGate } from './logic';
export type Placement = { phoneId: string; distanceM: number; targetM: number; ok: boolean };
type Member = Placement & { role: string; joinedAt: number };
function readPlacement(value: unknown): Placement | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v['phoneId'] !== 'string' || typeof v['distanceM'] !== 'number' || !Number.isFinite(v['distanceM']) || v['distanceM'] < 0 || v['distanceM'] > 5 || typeof v['targetM'] !== 'number' || !Number.isFinite(v['targetM']) || v['targetM'] < 0 || v['targetM'] > 5 || typeof v['ok'] !== 'boolean') return null;
  return { phoneId: v['phoneId'], distanceM: v['distanceM'], targetM: v['targetM'], ok: v['ok'] };
}
type Handlers = Record<string, (payload: Record<string, unknown>) => void>;
export function useParty(code: string, role: 'speaker' | 'center' | 'viewer', value: Omit<Placement, 'phoneId'>, handlers: Handlers = {}) {
  const latest = useRef(value); latest.current = value;
  const handlersRef = useRef(handlers); handlersRef.current = handlers;
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const [status, setStatus] = useState('Ansluter');
  const [speakers, setSpeakers] = useState<Member[]>([]);
  const [phoneId, setPhoneId] = useState('');
  useEffect(() => {
    if (!code) return;
    let id = sessionStorage.getItem('conductor-phone-id');
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('conductor-phone-id', id); }
    const ownId = id; setPhoneId(ownId);
    const joinedAt = Date.now();
    let ready = false, disposed = false, lastSent = '', force = true;
    const gate = new SendGate();
    const members = new Map<string, Member>();
    const publishMembers = () => setSpeakers([...members.values()].filter(m => m.role === 'speaker').sort((a,b) => a.joinedAt - b.joinedAt || a.phoneId.localeCompare(b.phoneId)));
    const channel = supabase.channel(`party:${code}`, { config: { broadcast: { self: true }, presence: { key: ownId } } });
    channelRef.current = channel;
    // Mätprotokollet (src/lib/ranging.ts): mitten startar mätningen, högtalaren svarar.
    for (const event of ['measure_go', 'distance', 'room']) channel.on('broadcast', { event }, ({ payload }) => handlersRef.current[event]?.(payload));
    channel.on('broadcast', { event: 'placement' }, ({ payload }) => {
      const p = readPlacement(payload); if (!p) return;
      const member = members.get(p.phoneId);
      members.set(p.phoneId, { ...p, role: member?.role ?? 'speaker', joinedAt: member?.joinedAt ?? Date.now() }); publishMembers();
    }).on('presence', { event: 'sync' }, () => {
      const active = new Set<string>();
      for (const entries of Object.values(channel.presenceState())) {
        for (const raw of entries) {
          const record = raw as unknown as Record<string, unknown>;
          const p = readPlacement(record); if (!p) continue;
          active.add(p.phoneId);
          const previous = members.get(p.phoneId);
          members.set(p.phoneId, { ...p, ...previous, role: typeof record['role'] === 'string' ? record['role'] : 'speaker', joinedAt: previous?.joinedAt ?? (typeof record['joinedAt'] === 'number' ? record['joinedAt'] : Date.now()) });
        }
      }
      for (const key of members.keys()) if (!active.has(key)) members.delete(key);
      publishMembers();
    }).on('presence', { event: 'join' }, () => { force = true; })
      .subscribe(async state => {
        if (disposed) return;
        ready = state === 'SUBSCRIBED';
        setStatus(ready ? 'Ansluten' : state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' ? 'Anslutningen bröts' : 'Ansluter');
        if (ready) {
          force = true;
          await channel.track({ phoneId: ownId, role, joinedAt, ...latest.current });
          await channel.send({ type: 'broadcast', event: 'join', payload: { phoneId: ownId, role } });
        }
      });
    const timer = setInterval(() => {
      if (!ready || role !== 'speaker') return;
      const payload = { phoneId: ownId, ...latest.current }, serial = JSON.stringify(payload);
      if ((!force && serial === lastSent) || !gate.allow(performance.now())) return;
      lastSent = serial; force = false;
      void channel.send({ type: 'broadcast', event: 'placement', payload });
    }, SEND_INTERVAL_MS);
    return () => { disposed = true; channelRef.current = null; clearInterval(timer); void supabase.removeChannel(channel); };
  }, [code, role]);
  const send = (event: string, payload: Record<string, unknown>) => { void channelRef.current?.send({ type: 'broadcast', event, payload }); };
  return { status, speakers, phoneId, send };
}
