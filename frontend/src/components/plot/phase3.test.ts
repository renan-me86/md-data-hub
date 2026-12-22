import { describe, expect, it } from 'vitest';
import { createInitialStudioConfig } from './palettes';
import { configFingerprint, presetStyle, renameSeriesGroup } from './studioEdits';

const cfgWith = (groupIds: string[]) => {
  const cfg = createInitialStudioConfig();
  cfg.series = groupIds.map((groupId, i) => ({ id: `s${i}`, groupId, xCol: '', yCol: '' }) as never);
  cfg.groups = [{ groupId: '30', label: '30 (Média ± DP)', color: '#123456' } as never];
  return cfg;
};

describe('phase 3', () => {
  it('ignores auto-filled fields but sees real edits', () => {
    const cfg = cfgWith(['30']);
    const base = configFingerprint(cfg);
    cfg.series[0] = { ...cfg.series[0], xCol: 'Frame', yCol: 'RMSD', useTimeAxis: true };
    expect(configFingerprint(cfg)).toBe(base);
    cfg.style = { ...cfg.style, title: 'outro' };
    expect(configFingerprint(cfg)).not.toBe(base);
  });

  it('keeps title, labels and limits out of saved styles', () => {
    const style = createInitialStudioConfig().style;
    const saved = presetStyle(style);
    for (const key of ['title', 'subtitle', 'xAxis', 'yAxis']) expect(saved).not.toHaveProperty(key);
    expect(saved.palette).toBe(style.palette);
  });

  it('keeps the group settings when its only member is renamed', () => {
    const next = renameSeriesGroup(cfgWith(['30']), 's0', '300K');
    expect(next.series[0].groupId).toBe('300K');
    expect(next.groups[0]).toMatchObject({ groupId: '300K', label: '300K (Média ± DP)', color: '#123456' });
  });

  it('leaves the old group alone when other series still use it', () => {
    const next = renameSeriesGroup(cfgWith(['30', '30']), 's0', '350K');
    expect(next.groups[0].groupId).toBe('30');
  });
});
