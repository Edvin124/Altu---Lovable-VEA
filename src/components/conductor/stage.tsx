import { Link } from "@tanstack/react-router";
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";

/** Ordmärket: tre ringar runt en punkt, samma form som bubblan. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="c-mark">
      <circle cx="12" cy="12" r="2.4" fill="currentColor" />
      <circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" opacity=".7" />
      <circle cx="12" cy="12" r="10.6" fill="none" stroke="currentColor" strokeWidth="1.2" opacity=".35" />
    </svg>
  );
}

export function Stage({ code, role, children, footer }: { code?: string; role?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="c-stage">
      <header className="c-top">
        <Link to="/" className="c-brand"><Mark /> Conductor</Link>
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

/**
 * Bubblan. Koncentriska ringar som andas med ljudnivån (`level` 0..1).
 * `tone`: amber när det handlar om musik, signal (cyan) när det handlar om mätning.
 */
export function Rings({ level = 0, tone = "amber", live = false, children, size = "min(82vw, 380px)" }: {
  level?: number; tone?: "amber" | "signal" | "quiet"; live?: boolean; children?: ReactNode; size?: string;
}) {
  const style = { "--lvl": Math.min(1, level).toFixed(3), "--size": size } as CSSProperties;
  return (
    <div className={`c-rings c-rings-${tone} ${live ? "is-live" : ""}`} style={style}>
      <span className="c-ring r3" />
      <span className="c-ring r2" />
      <span className="c-ring r1" />
      <div className="c-rings-core">{children}</div>
    </div>
  );
}

export function Btn({ kind = "primary", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "ghost" | "signal" | "danger" }) {
  return <button {...rest} className={`c-btn c-btn-${kind} ${className}`} />;
}

export function Note({ children, tone }: { children: ReactNode; tone?: "warn" | "ok" }) {
  return <p className={`c-note ${tone ? `c-note-${tone}` : ""}`} role={tone === "warn" ? "alert" : undefined}>{children}</p>;
}
