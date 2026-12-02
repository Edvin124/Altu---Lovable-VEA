import { describe, expect, it } from 'vitest';
import { ApprovalTimer, DEFAULT_TARGET_M, MAX_DISTANCE_M, SendGate, beepInterval, clampDistance, isWithinTarget } from './logic';
describe('Placement rules', () => {
  it('defaults to a 2.0 metre target', () => expect(DEFAULT_TARGET_M).toBe(2));
  it('keeps test distance between 0 and 5 metres', () => { expect(MAX_DISTANCE_M).toBe(5); expect(clampDistance(-1)).toBe(0); expect(clampDistance(6)).toBe(5); expect(clampDistance(2.34)).toBe(2.34); });
  it('beeps every 1200 ms at errors of at least 2 metres', () => { expect(beepInterval(2)).toBe(1200); expect(beepInterval(4)).toBe(1200); });
  it('beeps every 90 ms below 0.15 metres', () => { expect(beepInterval(.14)).toBe(90); expect(beepInterval(0)).toBe(90); });
  it('smoothly increases interval as error grows', () => { expect(beepInterval(.5)).toBeGreaterThan(beepInterval(.2)); expect(beepInterval(1)).toBeGreaterThan(beepInterval(.5)); expect(beepInterval(1)).toBeLessThan(1200); });
  it('requires error strictly below 0.10 metres', () => { expect(isWithinTarget(2.1,2)).toBe(false); expect(isWithinTarget(1.9,2)).toBe(false); expect(isWithinTarget(2.09,2)).toBe(true); });
  it('requires 1500 continuous milliseconds', () => { const timer = new ApprovalTimer(); expect(timer.update(2,2,0)).toBe(false); expect(timer.update(2,2,1499)).toBe(false); expect(timer.update(2,2,1500)).toBe(true); });
  it('resets when moving outside tolerance', () => { const timer = new ApprovalTimer(); timer.update(2,2,0); expect(timer.update(2.2,2,1000)).toBe(false); expect(timer.update(2,2,1200)).toBe(false); expect(timer.update(2,2,2699)).toBe(false); expect(timer.update(2,2,2700)).toBe(true); });
  it('can restart after approval', () => { const timer = new ApprovalTimer(); timer.update(2,2,0); expect(timer.update(2,2,1500)).toBe(true); timer.reset(); expect(timer.update(2,2,1600)).toBe(false); });
  it('allows at most five sends in one second', () => { const gate = new SendGate(); const sent = Array.from({length:1000}, (_,n) => n).filter(n => gate.allow(n)); expect(sent).toEqual([0,200,400,600,800]); });
});