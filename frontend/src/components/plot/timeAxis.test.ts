import { describe, expect, it } from 'vitest';
import { DEFAULT_TIME_AXIS, timeAxisLabel, timeAxisToTransform } from './palettes';

describe('timeAxis', () => {
  it('keeps raw frames by default', () => {
    expect(timeAxisToTransform(DEFAULT_TIME_AXIS)).toEqual({ xScale: 1, xOffset: 0 });
    expect(timeAxisLabel(DEFAULT_TIME_AXIS, false)).toBe('Frame');
  });

  it('converts 10 ps/frame to ns', () => {
    const t = { ...DEFAULT_TIME_AXIS, dt: 10, dtUnit: 'ps' as const, displayUnit: 'ns' as const };
    expect(timeAxisToTransform(t).xScale).toBeCloseTo(0.01);
    expect(timeAxisLabel(t, true)).toBe('Time (ns)');
    expect(timeAxisLabel(t, false)).toBe('Tempo (ns)');
  });

  it('handles ns->us, offset and frame 1 at t=0', () => {
    const t = { dt: 0.5, dtUnit: 'ns' as const, displayUnit: 'us' as const, offset: 2, zeroFirst: true };
    const { xScale, xOffset } = timeAxisToTransform(t);
    expect(xScale).toBeCloseTo(0.0005);
    expect(xOffset).toBeCloseTo(2 - 0.0005);
  });
});
