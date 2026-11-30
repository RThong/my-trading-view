import { describe, expect, it } from 'bun:test';
import { black76Delta } from './optionPricing';

describe('black76Delta', () => {
  it('平值 call 略高于 0.5;同行权价 call − put = 1;深虚值趋 0', () => {
    const base = { F: 60_000, K: 60_000, T: 30 / 365, vol: 0.5 };
    const c = black76Delta({ ...base, call: true });
    const p = black76Delta({ ...base, call: false });
    expect(c).toBeGreaterThan(0.5);
    expect(c).toBeLessThan(0.55);
    expect(c - p).toBeCloseTo(1, 10);
    expect(black76Delta({ ...base, K: 200_000, call: true })).toBeLessThan(1e-4);
  });
});
