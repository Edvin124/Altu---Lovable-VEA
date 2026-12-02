import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Play, RotateCcw, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { ApprovalTimer, DEFAULT_TARGET_M, clampDistance, formatDistance } from './logic';
import { subscribe, setDistance } from './distanceSource';
import { PlacementAudio } from './audio';
import { useParty } from './useParty';
import { openMic } from '@/engine';
import { answerGo, openEar, type Ear } from '@/lib/ranging';
import { RoomEntry, RoomShell, Status } from './RoomShell';
export function PlaceScreen({ code }: { code: string }) { return code ? <ConnectedPlace code={code}/> : <RoomEntry view="place"/>; }
function ConnectedPlace({ code }: { code: string }) {
  const [distanceM, updateDistance] = useState(.5), [targetM, setTarget] = useState(DEFAULT_TARGET_M);
  const [started, setStarted] = useState(false), [starting, setStarting] = useState(false), [ok, setOk] = useState(false), [error, setError] = useState('');
  const audio = useRef<PlacementAudio | null>(null), approval = useRef(new ApprovalTimer());
  const wake = useRef<WakeLockSentinel | null>(null);
  const current = useRef({ distanceM, targetM }); current.current = { distanceM, targetM };
  const ear = useRef<Ear | null>(null);
  const [measured, setMeasured] = useState<'' | 'ok' | 'fail'>('');
  const [micOn, setMicOn] = useState(false);
  const [fromRoom, setFromRoom] = useState(false);
  const party = useParty(code, 'speaker', { distanceM, targetM, ok }, {
    measure_go: p => { if (p['phoneId'] === party.phoneId && ear.current) void answerGo(ear.current, party.send, party.phoneId, Number(p['n'])); },
    room: p => { if (typeof p['targetM'] === 'number') { approval.current.reset(); setTarget(clampDistance(p['targetM'])); setFromRoom(true); } },
    distance: p => {
      if (p['phoneId'] !== party.phoneId) return;
      if (typeof p['distanceM'] === 'number') { setDistance(p['distanceM']); setMeasured('ok'); } else setMeasured('fail');
    },
  });
  // Riktig mätning: be mitten mäta oss igen så länge vi letar plats.
  useEffect(() => {
    if (!started || ok) return;
    const ask = () => { if (ear.current && document.visibilityState === 'visible') party.send('measure_req', { phoneId: party.phoneId }); };
    ask(); const t = setInterval(ask, 2200); return () => clearInterval(t);
  }, [started, ok, party.phoneId]);
  const speakerNumber = party.speakers.findIndex(s => s.phoneId === party.phoneId) + 1;
  useEffect(() => subscribe(updateDistance), []);
  useEffect(() => () => { void audio.current?.close(); void wake.current?.release(); }, []);
  useEffect(() => {
    const visibility = () => {
      approval.current.reset();
      if (document.visibilityState !== 'visible') { audio.current?.stop(); return; }
      if (started && !ok) void audio.current?.start(() => Math.abs(current.current.distanceM-current.current.targetM)).catch(() => { setStarted(false); setError('Tryck Starta för att aktivera ljudet igen.'); });
      if (started && 'wakeLock' in navigator) void navigator.wakeLock.request('screen').then(lock => { wake.current = lock; }).catch(() => {});
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [started, ok]);
  useEffect(() => {
    if (!started || ok) return;
    const tick = () => {
      if (document.visibilityState !== 'visible') { approval.current.reset(); return; }
      const value = current.current;
      if (approval.current.update(value.distanceM, value.targetM, performance.now())) {
        setOk(true); audio.current?.ding(); if ('vibrate' in navigator) navigator.vibrate([100, 60, 180]);
      }
    };
    const timer = setInterval(tick, 25); return () => clearInterval(timer);
  }, [started, ok]);
  async function start() {
    setStarting(true); setError(''); approval.current.reset();
    try {
      audio.current ??= new PlacementAudio();
      await audio.current.start(() => Math.abs(current.current.distanceM-current.current.targetM));
      if (!ear.current && audio.current.context) {
        try { ear.current = await openEar(audio.current.context, await openMic()); setMicOn(true); } catch { setError('Ingen mikrofon. Reglaget fungerar fortfarande.'); }
      }
      setStarted(true);
      if ('wakeLock' in navigator) { try { wake.current = await navigator.wakeLock.request('screen'); } catch { setError('Skärmlås saknas – håll skärmen vaken.'); } }
    } catch { setError('Ljudet kunde inte startas. Försök igen.'); }
    finally { setStarting(false); }
  }
  function moveAgain() { approval.current.reset(); setOk(false); setStarted(false); void wake.current?.release(); }
  if (ok) return <main className="approved"><div className="approval-icon"><Check size={52} strokeWidth={1.5}/></div><span className="mono-label mb-5">Högtalare {String(Math.max(1, speakerNumber)).padStart(2,'0')} · {code}</span><h1>GODKÄNT</h1><p>lägg telefonen här</p><span className="font-mono mt-8 text-sm">{formatDistance(distanceM)} m</span><Button variant="outline" className="main-action" onClick={moveAgain}><RotateCcw/>Flytta igen</Button></main>;
  const errorM = Math.abs(distanceM-targetM), radius = 118 + Math.min(errorM/2,1)*108;
  return <RoomShell code={code} view="place"><div className="page-heading"><div><span className="mono-label text-muted-foreground">Conductor · {code} · {String(Math.max(1,speakerNumber)).padStart(2,'0')}</span><h1>Hitta platsen.</h1><p className="c-lead" style={{marginTop:8}}>Gå till <span className="c-clock">kl {clockHour(speakerNumber, party.speakers.length)}</span> från mitten och följ pipet.</p></div><Status status={party.status}/></div><div className="placement-layout"><div className="radar"><svg className="radar-svg" viewBox="0 0 500 500" aria-hidden="true"><circle className="radar-grid" cx="250" cy="250" r="235"/><circle className="radar-grid" cx="250" cy="250" r="178" strokeDasharray="2 6"/><line className="radar-grid" x1="250" y1="6" x2="250" y2="35"/><line className="radar-grid" x1="250" y1="465" x2="250" y2="494"/><line className="radar-grid" x1="6" y1="250" x2="35" y2="250"/><line className="radar-grid" x1="465" y1="250" x2="494" y2="250"/><circle className="radar-target" cx="250" cy="250" r={radius}/><circle className="radar-center" cx="250" cy="174" r="5"/></svg><div className="radar-readout"><div className="distance-number">{formatDistance(distanceM)}<small> m</small></div><div className="direction">{distanceM >= targetM ? <ArrowDown size={16}/> : <ArrowUp size={16}/>} {distanceM >= targetM ? 'NÄRMARE' : 'LÄNGRE BORT'}</div></div><span className="radar-caption">{!started ? 'REDO ATT SÖKA' : measured === 'fail' ? 'SVAG SIGNAL · HÖJ VOLYMEN' : measured === 'ok' ? 'MÄTER MOT MITTEN' : 'SÖKER PLATSEN'}</span></div><section className="control-panel">{fromRoom ? <div className="control-line"><span className="mono-label text-muted-foreground">Avstånd från mitten</span><span className="c-signal" style={{fontWeight:700}}>{formatDistance(targetM)} m · från rumsskanningen</span></div> : <div className="control-line"><label htmlFor="target" className="mono-label text-muted-foreground">Målavstånd</label><div className="flex items-center gap-2"><Input id="target" aria-label="Målavstånd" type="number" min="0" max="5" step="0.1" value={targetM} onChange={e => { approval.current.reset(); setTarget(clampDistance(Number(e.target.value))); }} className="w-20 text-right font-mono"/><span className="font-mono text-xs text-muted-foreground">m</span></div></div>}{!micOn && <div className="panel-section"><div className="control-line"><span className="mono-label text-muted-foreground">Testavstånd (utan mikrofon)</span><span className="font-mono text-xs">{formatDistance(distanceM)} m</span></div><Slider aria-label="Testavstånd" min={0} max={5} step={.01} value={[distanceM]} onValueChange={values => { const value = values[0]; if (value !== undefined) { if (Math.abs(value-targetM) >= .10-1e-9) approval.current.reset(); setDistance(value); } }}/><div className="flex justify-between mt-4 mono-label text-muted-foreground"><span>0 m</span><span>5 m</span></div></div>}<div className="panel-section control-line"><span className="mono-label text-muted-foreground">Avvikelse</span><span className="font-mono text-sm">{formatDistance(errorM)} m</span></div><Button className="main-action" onClick={started ? () => { audio.current?.stop(); setStarted(false); approval.current.reset(); void wake.current?.release(); } : start} disabled={starting}>{started ? <Volume2/> : <Play/>}{starting ? 'Startar…' : started ? 'Pausa' : 'Starta'}</Button>{error && <p role="alert" className="text-destructive text-xs mt-4">{error}</p>}</section></div><div className="bottom-line"><span className="mono-label">{started ? 'Ljud på' : 'Ljud av'} · 1 200 Hz</span><span className="mono-label">Hitta platsen / 01</span></div></RoomShell>;
}

/** Sprid högtalarna jämnt runt mitten: högtalare n av N får en klockposition (12 = rakt fram). */
function clockHour(n: number, total: number) {
  if (n < 1 || total < 1) return 12;
  const h = Math.round(((n - 1) * 12) / total) % 12;
  return h === 0 ? 12 : h;
}
