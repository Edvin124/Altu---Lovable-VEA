import { useEffect, useRef, type ReactNode } from "react";

/**
 * Ljudfältet: hela rummet sett uppifrån. Mitten-telefonen är kärnan, varje högtalare en punkt
 * på en ring runt den (360°). Ritas på canvas eftersom vågorna är många och ändras varje bildruta.
 *
 * Vad man ser:
 * - Vilar: punkterna andas, en svag bana roterar sakta.
 * - Spelar: i varje takt skickar ALLA punkter ut en våg samtidigt. Eftersom de står lika långt
 *   bort möts vågorna i kärnan exakt samtidigt, och kärnan blixtrar. Det är synken, synlig.
 * - Synkar (`ping`): bara den högtalare som mäts skickar en våg, i signalfärg, och kärnan svarar
 *   när vågen når fram. Så ser publiken att mitten lyssnar på en telefon i taget.
 *
 * Ljudet påverkas inte: Web Audio spelar i en egen tråd, det här är bara bildrutor.
 */

export type FieldDot = { id: string; label?: string | number | undefined; ok?: boolean | undefined };

type Wave = { from: number; born: number; tone: "mint" | "signal"; hit?: boolean };

const C = {
  mint: [167, 246, 221],
  steel: [101, 136, 179],
  indigo: [52, 66, 162],
  bone: [243, 239, 226],
};
/** Hur mycket större canvasen är än fältet. Måste stämma med inset i CSS (-20 % per sida = 1,4). */
const BLEED = 1.4;
const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function SoundField({
  dots,
  playing = false,
  ping = null,
  highlight = null,
  getLevel,
  getSpin,
  bpm = 120,
  children,
  label,
}: {
  dots: FieldDot[];
  playing?: boolean;
  /** Id på högtalaren som mäts just nu. */
  ping?: string | null;
  /** Id på "den här" högtalaren (på högtalarens egen skärm). */
  highlight?: string | null;
  /** Ljudnivå 0..1, läses varje bildruta utan att React renderar om. */
  getLevel?: (() => number) | undefined;
  /** Var det snurrande ljudet är (0..1 runt ringen), eller undefined när det inte snurrar. */
  getSpin?: (() => number) | undefined;
  bpm?: number;
  children?: ReactNode;
  label: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Allt som animationen läser ligger i en ref, så loopen startas en gång och aldrig om.
  const live = useRef({ dots, playing, ping, highlight, getLevel, getSpin, bpm });
  live.current = { dots, playing, ping, highlight, getLevel, getSpin, bpm };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0, h = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const waves: Wave[] = [];
    let lastBeat = 0;
    let lastPing: string | null = null;
    let coreFlash = 0;
    let lvl = 0;
    let raf = 0;
    const t0 = performance.now();

    const draw = (now: number) => {
      const s = live.current;
      const t = (now - t0) / 1000;
      const cx = w / 2, cy = h / 2;
      // Canvasen är större än fältet (se .c-field-canvas) så att vågor kan tona ut utanför.
      const R = (Math.min(w, h) / BLEED) * 0.42; // högtalarringen
      const n = Math.max(1, s.dots.length);
      const pos = (i: number) => {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2;
        return [cx + Math.cos(a) * R, cy + Math.sin(a) * R] as const;
      };
      lvl = lvl * 0.8 + Math.min(1, s.getLevel?.() ?? (s.playing ? 0.5 : 0)) * 0.2;

      // Nya vågor: takten när musik spelar, en våg per mätning när mitten synkar.
      const beatS = 60 / s.bpm;
      if (s.playing && !reduce && t - lastBeat >= beatS && s.dots.length) {
        lastBeat = t;
        s.dots.forEach((_, i) => waves.push({ from: i, born: t, tone: "mint" }));
      }
      if (s.ping && s.ping !== lastPing) {
        const i = s.dots.findIndex((d) => d.id === s.ping);
        if (i >= 0) waves.push({ from: i, born: t, tone: "signal" });
      }
      lastPing = s.ping;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Djup: ett indigofält som växer med ljudet.
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.25);
      glow.addColorStop(0, rgba(C.indigo, 0.55 + lvl * 0.3));
      glow.addColorStop(0.55, rgba(C.indigo, 0.16 + lvl * 0.1));
      glow.addColorStop(1, rgba(C.indigo, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // Banan högtalarna står på, med gradmarkeringar som roterar långsamt i vila.
      ctx.strokeStyle = rgba(C.bone, 0.1);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      const rot = reduce ? 0 : t * 0.04;
      for (let k = 0; k < 72; k++) {
        const a = (k / 72) * Math.PI * 2 + rot;
        const long = k % 6 === 0;
        const r1 = R + 6, r2 = R + (long ? 14 : 9);
        ctx.strokeStyle = rgba(C.bone, long ? 0.22 : 0.08);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        ctx.stroke();
      }

      // Vågorna: cirklar som växer från en högtalare. Radien R betyder att vågen nått kärnan.
      const speed = R / 0.9; // px per sekund, vågen når mitten på 0,9 s
      for (let k = waves.length - 1; k >= 0; k--) {
        const wv = waves[k]!;
        const r = (t - wv.born) * speed;
        if (r > R * 1.45 || wv.from >= n) { waves.splice(k, 1); continue; }
        if (!wv.hit && r >= R) { wv.hit = true; coreFlash = 1; } // vågen har nått mitten
        const [x, y] = pos(wv.from);
        const fade = Math.max(0, 1 - r / (R * 1.45)) ** 1.5;
        const col = wv.tone === "signal" ? C.steel : C.mint;
        ctx.strokeStyle = rgba(col, fade * (wv.tone === "signal" ? 0.9 : 0.35 + lvl * 0.4));
        ctx.lineWidth = wv.tone === "signal" ? 2 : 1 + lvl * 2.5;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Det snurrande ljudet: en ljuskägla från mitten som sveper runt ringen.
      const spin = s.getSpin?.();
      if (spin !== undefined) {
        const a = spin * Math.PI * 2 - Math.PI / 2;
        const beam = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.15);
        beam.addColorStop(0, rgba(C.mint, 0.0));
        beam.addColorStop(0.5, rgba(C.mint, 0.22));
        beam.addColorStop(1, rgba(C.mint, 0));
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, R * 1.15, a - 0.42, a + 0.42);
        ctx.closePath();
        ctx.fill();
      }

      // Kärnan: mitten-telefonen. Blixtrar när vågorna möts.
      coreFlash *= 0.9;
      const coreR = R * 0.08 * (1 + coreFlash * 0.6 + lvl * 0.25);
      const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 5);
      halo.addColorStop(0, rgba(C.mint, 0.25 + coreFlash * 0.45));
      halo.addColorStop(1, rgba(C.mint, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 5, 0, Math.PI * 2);
      ctx.fill();

      // Högtalarna.
      s.dots.forEach((d, i) => {
        const [x, y] = pos(i);
        const me = s.highlight === d.id;
        const pinging = s.ping === d.id;
        const breathe = reduce ? 0 : Math.sin(t * 1.6 + i) * 0.5 + 0.5;
        let base = me ? 11 : 8;
        if (spin !== undefined) {
          let dd = Math.abs(spin - i / n) % 1;
          if (dd > 0.5) dd = 1 - dd;
          base *= 1 + Math.exp(-((dd / 0.16) ** 2)) * 0.7; // högtalaren som spelar starkast just nu växer
        }
        const r = base * (1 + (s.playing ? lvl * 0.35 : breathe * 0.08));
        if (me || pinging) {
          ctx.strokeStyle = rgba(pinging ? C.steel : C.mint, 0.5);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, r + 8 + breathe * 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = pinging ? rgba(C.steel, 1) : d.ok || me ? rgba(C.mint, 1) : rgba(C.steel, 0.85);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        if (d.label !== undefined) {
          ctx.fillStyle = "#2B2817";
          ctx.font = `700 ${Math.round(r * 1.1)}px "Instrument Sans", system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(d.label), x, y + 0.5);
        }
      });

      if (!reduce) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    // Med reducerad rörelse ritas en stillbild, och den ritas om när innehållet ändras.
    const still = reduce ? setInterval(() => requestAnimationFrame(draw), 500) : null;
    return () => {
      cancelAnimationFrame(raf);
      if (still) clearInterval(still);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="c-field-wrap" role="img" aria-label={label}>
      <canvas ref={canvasRef} className="c-field-canvas" />
      {children && <div className="c-field-core">{children}</div>}
    </div>
  );
}
