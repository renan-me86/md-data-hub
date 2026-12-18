import { describe, expect, it } from 'vitest';
import { parseMdTiming } from './mdinParser';

const AMBER = `stage 12: MD production at NTP
 &cntrl
  imin = 0, irest = 1, ntx = 5,
  nstlim = 5000000, dt = 0.002,
  ntpr = 5000, ntwx = 5000, ntwr = 500000,
  temp0 = 273.15, ! comentário dt = 9
 &end`;

describe('parseMdTiming', () => {
  it('reads Amber mdin: dt x ntwx', () => {
    const r = parseMdTiming(AMBER);
    expect(r.engine).toBe('amber');
    expect(r.frameDtPs).toBeCloseTo(10);
    expect(r.frames).toBe(1000);
    expect(r.durationNs).toBeCloseTo(10);
  });

  it('reads GROMACS mdp', () => {
    const r = parseMdTiming('dt = 0.002\nnsteps = 250000000\nnstxout-compressed = 5000 ; xtc\n');
    expect(r.engine).toBe('gromacs');
    expect(r.frameDtPs).toBeCloseTo(10);
    expect(r.durationNs).toBeCloseTo(500);
  });

  it('rejects files without a written trajectory or unknown format', () => {
    expect(() => parseMdTiming('&cntrl\n dt=0.002, ntwx=0, nstlim=10\n&end')).toThrow(/ntwx = 0/);
    expect(() => parseMdTiming('foo = 1')).toThrow();
  });
});
