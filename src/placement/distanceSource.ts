import { clampDistance } from './logic';
let distanceM = 0.5;
const listeners = new Set<(distanceM: number) => void>();
export function subscribe(cb: (distanceM: number) => void) { listeners.add(cb); cb(distanceM); return () => { listeners.delete(cb); }; }
export function setDistance(value: number) { distanceM = clampDistance(value); listeners.forEach(cb => cb(distanceM)); }
