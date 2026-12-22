import { describe, expect, it } from 'vitest';
import type { PlotQueryResponse, PlotStudioConfig, SeriesConfig } from '../../types';
import { buildPlotlySpec } from './buildPlotlySpec';
import { createInitialStudioConfig, DEFAULT_TIME_AXIS } from './palettes';
import { buildQueryPayload } from './queryPayload';
import { followsTimeAxis } from './timeFollow';

const series = (id: string, extra: Partial<SeriesConfig> = {}) =>
  ({
    id, nodeId: 1, blockIndex: 0, name: id, visible: true, groupId: '', panelIndex: 0, chartType: 'line',
    color: '#000', lineWidth: 2, lineDash: 'solid', opacity: 1, markerSymbol: 'circle', markerSize: 5,
    xCol: '', yCol: '', xScale: 1, xOffset: 0, yScale: 1, yOffset: 0, rollingWindow: 1, histogramBins: 30,
    ...extra,
  }) as SeriesConfig;

const data = (s: Record<string, unknown>, groups: Record<string, unknown> = {}) =>
  ({ mode: 'preview', any_downsampled: false, series: s, groups }) as unknown as PlotQueryResponse;

type Axis = { range?: number[]; type?: string; title?: { text: string }; matches?: string };
const axis = (cfg: PlotStudioConfig, d: PlotQueryResponse, key: string) =>
  buildPlotlySpec(cfg, d).layout[key] as Axis;

const summary = { count: 3, min: 1, q1: 1, median: 2, q3: 3, max: 3, mean: 2, std: 1 };
const dist = { x: [], y: [], summary, sample_y: [1, 2, 3], histogram: { edges: [0, 1, 2], centers: [0.5, 1.5], counts: [4, 6], density: [0, 0] } };
const line = { x: [1, 2, 3], y: [1, 10, 100] };

describe('phase 1', () => {
  it('keeps hidden series out of mean/concat groups', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [series('a', { groupId: 'g' }), series('b', { groupId: 'g', visible: false })];
    expect(buildQueryPayload(cfg, []).series.map((s) => s.group_id)).toEqual(['g', null]);
  });

  it('includes the SD band in the automatic y range', () => {
    const cfg = createInitialStudioConfig();
    cfg.groups = [{ groupId: 'g', label: 'g', enabled: true, showReplicas: false, color: '#000000', lineWidth: 2, lineDash: 'solid', panelIndex: 0, bandOpacity: 0.2, replicaOpacity: 0.2 } as never];
    const d = data({}, { g: { x: [0, 1], mean: [5, 6], upper: [10, 10], lower: [1, 1] } });
    const [lo, hi] = axis(cfg, d, 'yaxis').range as number[];
    expect(lo).toBeLessThanOrEqual(1);
    expect(hi).toBeGreaterThanOrEqual(10);
  });

  it('converts limits and annotations to log10 on log axes', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [series('a')];
    cfg.style.yAxis = { ...cfg.style.yAxis, scale: 'log', min: '1', max: '1000' };
    cfg.annotations = [{ id: 't', text: 't', x: 2, y: 100, color: '#000', fontSize: 12, panelIndex: 0 }];
    cfg.referenceLines = [{ id: 'r', orientation: 'h', value: 10, label: 'ref', color: '#000', width: 1, dash: 'solid', panelIndex: 0 } as never];
    const spec = buildPlotlySpec(cfg, data({ a: line }));
    expect((spec.layout.yaxis as Axis).range).toEqual([0, 3]);
    const anns = spec.layout.annotations as { text: string; y: number }[];
    expect(anns.find((a) => a.text === 't')?.y).toBe(2);
    expect(anns.find((a) => a.text === 'ref')?.y).toBe(1);
    expect((spec.layout.shapes as { y0: number }[])[0].y0).toBe(10); // linhas usam o valor bruto
  });

  it('fills the missing log bound from the data', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [series('a')];
    cfg.style.yAxis = { ...cfg.style.yAxis, scale: 'log', min: '0.1' };
    expect(axis(cfg, data({ a: line }), 'yaxis').range).toEqual([-1, 2]);
  });

  it('does not let a boxplot turn a curve panel into a category axis', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [series('a'), series('b', { chartType: 'box' })];
    const spec = buildPlotlySpec(cfg, data({ a: line, b: dist }));
    expect((spec.layout.xaxis as Axis).type).toBe('linear');
    expect(spec.data.map((t) => t.type)).toEqual(['scatter']);
    expect(JSON.stringify(spec.layout.annotations)).toContain('painéis separados');
  });

  it('does not link category and numeric x axes across subplots', () => {
    const cfg = createInitialStudioConfig();
    cfg.style.layoutMode = 'subplots';
    cfg.style.gridCols = 2;
    cfg.series = [series('a'), series('b', { chartType: 'box', panelIndex: 1 })];
    expect(axis(cfg, data({ a: line, b: dist }), 'xaxis2').matches).toBeUndefined();
  });

  it('labels histogram and box axes instead of reusing the time labels', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [series('a', { chartType: 'histogram' })];
    expect(axis(cfg, data({ a: dist }), 'xaxis').title?.text).toBe('RMSD (Å)');
    expect(axis(cfg, data({ a: dist }), 'yaxis').title?.text).toBe('Contagem');
    cfg.series = [series('a', { chartType: 'box' })];
    expect(axis(cfg, data({ a: dist }), 'xaxis').title).toBeUndefined();
  });

  it('applies the time card only to frame series that were not set by hand', () => {
    const t = DEFAULT_TIME_AXIS;
    expect(followsTimeAxis(series('a'), 'Frame', t)).toBe(true);
    expect(followsTimeAxis(series('a'), '#Res', t)).toBe(false);
    expect(followsTimeAxis(series('a'), 'Time (ps)', t)).toBe(false);
    expect(followsTimeAxis(series('a', { xScale: 0.001 }), 'Frame', t)).toBe(false);
    expect(followsTimeAxis(series('a', { useTimeAxis: true }), '#Res', t)).toBe(true);
  });
});
