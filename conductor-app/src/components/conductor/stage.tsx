import { Link } from "@tanstack/react-router";
import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * Märket: en punkt (mitten-telefonen) och tre bågar som öppnar sig åt höger, som en ljudvåg
 * och som ett C. Öppningen pekar dit ljudet går.
 * `animate`: bågarna ritas upp en i taget och pulserar sedan i tur och ordning, som om märket spelar.
 */
export function Logo({ size = 28, animate = false }: { size?: number; animate?: boolean }) {
  // Bågar med en öppning på 80° mot höger. Varje båge ritas som en path så att den kan ritas upp.
  const arc = (r: number) => {
    const gap = (40 * Math.PI) / 180;
    const x1 = 24 + r * Math.cos(gap), y1 = 24 - r * Math.sin(gap);
    const x2 = 24 + r * Math.cos(gap), y2 = 24 + r * Math.sin(gap);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 1 0 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={`c-logo ${animate ? "is-anim" : ""}`}>
      <circle cx="24" cy="24" r="4.2" fill="currentColor" className="c-logo-core" />
      <path d={arc(10.5)} pathLength={1} className="c-logo-arc a1" strokeWidth="3.6" />
      <path d={arc(16.5)} pathLength={1} className="c-logo-arc a2" strokeWidth="3" />
      <path d={arc(22)} pathLength={1} className="c-logo-arc a3" strokeWidth="2.4" />
    </svg>
  );
}

/** Kvar för äldre anrop: samma som Logo. */
export const Mark = Logo;

export function Stage({ code, role, children, footer, wide = false }: {
  code?: string; role?: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  return (
    <main className={`c-stage ${wide ? "is-wide" : ""}`}>
      <header className="c-top">
        <Link to="/" className="c-brand" aria-label="Conductor, till startsidan">
          <Logo size={26} />
          <span>conductor</span>
        </Link>
        {code && (
          <span className="c-room">
            {role && <span className="c-room-role">{role}</span>}
            <span className="c-room-code">{code}</span>
          </span>
        )}
      </header>
      <div className="c-body">{children}</div>
      {footer && <footer className="c-foot">{footer}</footer>}
    </main>
  );
}

export function Btn({ kind = "primary", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "ghost" | "signal" | "danger" }) {
  return <button {...rest} className={`c-btn c-btn-${kind} ${className}`} />;
}

export function Note({ children, tone }: { children: ReactNode; tone?: "warn" | "ok" }) {
  return <p className={`c-note ${tone ? `c-note-${tone}` : ""}`} role={tone === "warn" ? "alert" : undefined}>{children}</p>;
}

/** En rad status: liten färgad punkt + text. Punkten pulserar när något pågår. */
export function Status({ children, tone = "idle" }: { children: ReactNode; tone?: "idle" | "live" | "busy" | "warn" }) {
  return (
    <p className={`c-status c-status-${tone}`} aria-live="polite">
      <span className="c-status-dot" aria-hidden="true" />
      {children}
    </p>
  );
}
