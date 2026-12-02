import { useParty } from './useParty';
import { DEFAULT_TARGET_M, formatDistance } from './logic';
import { RoomEntry, RoomShell, Status } from './RoomShell';
export function BubbleScreen({ code }: { code: string }) { return code ? <ConnectedBubble code={code}/> : <RoomEntry view="bubble"/>; }
function ConnectedBubble({ code }: { code: string }) {
  const { status, speakers } = useParty(code, 'viewer', { distanceM: 0, targetM: DEFAULT_TARGET_M, ok: false });
  const ready = speakers.filter(s => s.ok).length;
  return <RoomShell code={code} view="bubble"><div className="page-heading"><div><span className="mono-label text-muted-foreground">The Conductor · {code}</span><h1>{ready} av {speakers.length} högtalare på plats</h1></div><Status status={status}/></div><div className="bubble-stage"><svg viewBox="0 0 640 640" role="img" aria-label={`${ready} av ${speakers.length} högtalare på plats`}><circle className="radar-grid" cx="320" cy="320" r="268"/><circle className="radar-grid" cx="320" cy="320" r="214" strokeDasharray="2 7"/><circle className="radar-grid" cx="320" cy="320" r="160" strokeDasharray="2 7"/><line className="radar-grid" x1="320" x2="320" y1="34" y2="55"/><line className="radar-grid" x1="320" x2="320" y1="585" y2="606"/><circle className="bubble-center" cx="320" cy="320" r="108"/><text className="bubble-title" x="320" y="309">Conductor</text><text className="bubble-empty" x="320" y="337">{speakers.length ? 'THE BUBBLE' : 'VÄNTAR PÅ HÖGTALARE'}</text>{speakers.map((speaker, i) => {
    const angle = -Math.PI/2 + i*2*Math.PI/speakers.length;
    const radius = 132 + speaker.distanceM/5*136;
    const x = 320+Math.cos(angle)*radius, y = 320+Math.sin(angle)*radius;
    return <g key={speaker.phoneId} data-phone-id={speaker.phoneId} data-ok={speaker.ok}><circle className={`bubble-dot ${speaker.ok ? 'ok' : ''}`} cx={x} cy={y} r="17"/><text className="bubble-number" x={x} y={y}>{i+1}</text><text className="bubble-distance" x={x} y={y+35}>{formatDistance(speaker.distanceM)} m</text></g>;
  })}</svg></div><div className="bottom-line"><span className="mono-label flex gap-5"><span className="flex items-center gap-2"><i className="status-dot connected"/>På plats</span><span className="flex items-center gap-2"><i className="status-dot"/>Söker</span></span><span className="mono-label">Bubbelvy / 02</span></div></RoomShell>;
}
