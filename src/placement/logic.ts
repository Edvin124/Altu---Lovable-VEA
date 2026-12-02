export const DEFAULT_TARGET_M = 2;
export const MAX_DISTANCE_M = 5;
export const APPROVAL_MS = 1500;
export const SEND_INTERVAL_MS = 200;
export function clampDistance(value: number) { return Math.min(MAX_DISTANCE_M, Math.max(0, Number.isFinite(value) ? value : 0)); }
export function beepInterval(errorM: number) {
  const t = Math.min(1, Math.max(0, (errorM - 0.15) / 1.85));
  return 90 + 1110 * t * t;
}
export function isWithinTarget(distanceM: number, targetM: number) {
  // Avoid IEEE rounding making the exact 0.10 m boundary pass.
  return Math.abs(distanceM - targetM) < 0.10 - 1e-9;
}
export class ApprovalTimer {
  private since: number | null = null;
  reset() { this.since = null; }
  update(distanceM: number, targetM: number, now: number) {
    if (!isWithinTarget(distanceM, targetM)) { this.reset(); return false; }
    this.since ??= now;
    return now - this.since >= APPROVAL_MS;
  }
}
export class SendGate {
  private last = -Infinity;
  allow(now: number) { if (now - this.last < SEND_INTERVAL_MS) return false; this.last = now; return true; }
}
export function formatDistance(n: number) { return n.toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
export function validateCode(raw: unknown): string { return typeof raw === 'string' && /^[A-Z]{4}$/.test(raw.toUpperCase()) ? raw.toUpperCase() : ''; }
export function roomSearch(search: Record<string, unknown>): { code?: string } {
  const code = validateCode(search['code']); return code ? { code } : {};
}
