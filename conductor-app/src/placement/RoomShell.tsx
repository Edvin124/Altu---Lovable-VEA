import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Radio } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { validateCode } from './logic';
export function Brand() { return <span className="brand"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span>Conductor<span className="text-muted-foreground font-mono text-xs">/ HITTA</span></span>; }
export function RoomShell({ code, view, children }: { code: string; view: 'place' | 'bubble'; children: ReactNode }) {
  return <main className="app-shell"><header className="app-header"><Brand/><Button variant="ghost" asChild><Link to={view === 'place' ? '/bubble' : '/place'} search={code ? { code } : {}}><span className="mono-label">{view === 'place' ? 'Bubbelvy' : 'Hitta platsen'}</span><ArrowUpRight/></Link></Button></header>{children}</main>;
}
export function RoomEntry({ view }: { view: 'place' | 'bubble' }) {
  const [input, setInput] = useState(''); const code = validateCode(input);
  return <RoomShell code="" view={view}><section className="room-entry"><Radio size={30} className="text-primary"/><h1>{view === 'place' ? 'Hitta platsen.' : 'Din orkester.'}</h1><label htmlFor="room-code" className="mono-label text-muted-foreground">Orkesterkod</label><Input id="room-code" value={input} maxLength={4} autoComplete="off" placeholder="ABCD" onChange={e => setInput(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} className="mt-3"/><Button disabled={!code} className="main-action" asChild={Boolean(code)}>{code ? <Link to={view === 'place' ? '/place' : '/bubble'} search={{ code }}>Gå med<ArrowUpRight/></Link> : 'Gå med'}</Button></section><div className="bottom-line"><span className="mono-label">The Orchestra</span><span className="mono-label">Hitta din plats i rummet</span></div></RoomShell>;
}
export function Status({ status }: { status: string }) { return <span className="connection"><span className={`status-dot ${status === 'Ansluten' ? 'connected' : ''}`}/>{status}</span>; }
