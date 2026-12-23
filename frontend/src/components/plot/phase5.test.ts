import { describe, expect, it } from 'vitest';
import type { PlotQueryResponse, SeriesConfig } from '../../types';
import { buildPlotlySpec } from './buildPlotlySpec';
import { createInitialStudioConfig } from './palettes';
import { seriesName } from './seriesName';

const series = (id: string, extra: Partial<SeriesConfig> = {}) =>
  ({
    id, nodeId: 1, blockIndex: 0, name: id, visible: true, groupId: '', panelIndex: 0, chartType: 'line',
    color: '#000000', lineWidth: 2, lineDash: 'solid', opacity: 1, markerSymbol: 'circle', markerSize: 5,
    xCol: '', yCol: '', xScale: 1, xOffset: 0, yScale: 1, yOffset: 0, rollingWindow: 1, histogramBins: 30,
    ...extra,
  }) as SeriesConfig;

const data = (s: Record<string, unknown>) =>
  ({ mode: 'preview', any_downsampled: false, series: s, groups: {} }) as unknown as PlotQueryResponse;

describe('phase 5', () => {
  it('names a series with up to two folders', () => {
    expect(seriesName('300K/rep1/rmsd.dat', 'rmsd.dat')).toBe('300K / rep1 / rmsd');
    expect(seriesName('proj/300K/rep1/rmsd.dat', 'rmsd.dat')).toBe('300K / rep1 / rmsd');
    expect(seriesName('rmsd.dat', 'rmsd.dat')).toBe('rmsd');
  });

  it('keeps black curves and annotations visible on the dark figure theme', () => {
    const cfg = createInitialStudioConfig();
    cfg.style.theme = 'dark';
    cfg.series = [series('a')];
    cfg.annotations = [{ id: 't', text: 't', x: 1, y: 1, color: '#000000', fontSize: 12, panelIndex: 0 }];
    const spec = buildPlotlySpec(cfg, data({ a: { x: [1, 2], y: [1, 2] } }));
    expect((spec.data[0].line as { color: string }).color).not.toBe('#000000');
    expect((spec.layout.annotations as { font: { color: string } }[])[0].font.color).not.toBe('#000000');
  });

  it('keeps the automatic margin on line panels when another panel is a histogram', () => {
    const cfg = createInitialStudioConfig();
    cfg.style.layoutMode = 'subplots';
    cfg.style.gridCols = 2;
    cfg.style.syncAxes = false;
    cfg.style.autoPadY = 10;
    cfg.series = [series('a'), series('h', { panelIndex: 1, chartType: 'histogram' })];
    const hist = { x: [], y: [], histogram: { edges: [0, 1], centers: [0.5], counts: [3], density: [1] } };
    const spec = buildPlotlySpec(cfg, data({ a: { x: [0, 10], y: [0, 10] }, h: hist }));
    expect((spec.layout.yaxis as { range?: number[] }).range).toEqual([-1, 11]);
  });
});
