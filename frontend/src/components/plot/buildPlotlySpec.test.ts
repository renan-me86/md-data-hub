import { describe, expect, it } from 'vitest';
import { buildPlotlySpec } from './buildPlotlySpec';
import { createInitialStudioConfig } from './palettes';
import type { PlotQueryResponse } from '../../types';

describe('buildPlotlySpec', () => {
  it('builds overlaid curves and Mean+-SD shaded band', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [
      {
        id: 's1',
        nodeId: 1,
        nodeName: 'r1.dat',
        blockIndex: 0,
        name: '300K Rep 1',
        xCol: 'Frame',
        yCol: 'RMSD',
        xScale: 1,
        xOffset: 0,
        yScale: 1,
        yOffset: 0,
        rollingWindow: 1,
        chartType: 'line',
        histogramBins: 30,
        panelIndex: 0,
        groupId: '300K',
        visible: true,
        color: '#0072B2',
        lineWidth: 2,
        lineDash: 'solid',
        opacity: 1,
        markerSymbol: 'circle',
        markerSize: 5,
      },
    ];
    cfg.groups = [
      {
        groupId: '300K',
        label: '300K Média ± DP',
        enabled: true,
        showReplicas: true,
        replicaOpacity: 0.25,
        bandOpacity: 0.2,
        color: '#0072B2',
        lineWidth: 2.5,
        lineDash: 'solid',
        panelIndex: 0,
      },
    ];

    const data: PlotQueryResponse = {
      mode: 'preview',
      any_downsampled: false,
      series: {
        s1: {
          node_name: 'r1.dat',
          x_col: 'Frame',
          y_col: 'RMSD',
          columns: [],
          blocks: [],
          metadata: {},
          raw_point_count: 3,
          downsampled: false,
          x: [0, 1, 2],
          y: [1.0, 2.0, 3.0],
        },
      },
      groups: {
        '300K': {
          x: [0, 1, 2],
          mean: [1.5, 2.5, 3.5],
          sd: [0.5, 0.5, 0.5],
          upper: [2.0, 3.0, 4.0],
          lower: [1.0, 2.0, 3.0],
          interpolated: false,
          replica_count: 2,
          raw_point_count: 3,
          downsampled: false,
        },
      },
    };

    const spec = buildPlotlySpec(cfg, data);
    // Replica trace + upper invisible + lower tonexty + mean line = 4 traces
    expect(spec.data.length).toBe(4);
    expect(spec.data[0].opacity).toBeCloseTo(0.25);
    expect(spec.data[2].fill).toBe('tonexty');
    expect(spec.data[3].name).toBe('300K Média ± DP');
  });

  it('supports independent subplot panels with custom axes and mixed chart types', () => {
    const cfg = createInitialStudioConfig();
    cfg.style.layoutMode = 'subplots';
    cfg.style.gridRows = 1;
    cfg.style.gridCols = 2;
    cfg.style.syncAxes = false;
    cfg.panels = {
      0: {
        title: 'RMSD Temporal',
        independent: true,
        chartType: 'line',
        xAxis: { label: 'Tempo (ns)', min: '0', max: '100', scale: 'linear', dtick: '' },
        yAxis: { label: 'RMSD (Å)', min: '', max: '', scale: 'linear', dtick: '' },
      },
      1: {
        title: 'Distribuição',
        independent: true,
        chartType: 'histogram',
        xAxis: { label: 'RMSD (Å)', min: '', max: '', scale: 'linear', dtick: '' },
        yAxis: { label: 'Frequência', min: '', max: '', scale: 'log', dtick: '' },
      },
    };
    cfg.series = [
      {
        id: 's1',
        nodeId: 1,
        nodeName: 'rmsd.dat',
        blockIndex: 0,
        name: '300K',
        xCol: 'Frame',
        yCol: 'RMSD',
        xScale: 1,
        xOffset: 0,
        yScale: 1,
        yOffset: 0,
        rollingWindow: 1,
        chartType: 'line',
        histogramBins: 10,
        panelIndex: 0,
        groupId: '',
        visible: true,
        color: '#0072B2',
        lineWidth: 2,
        lineDash: 'solid',
        opacity: 1,
        markerSymbol: 'circle',
        markerSize: 5,
      },
      {
        id: 's2',
        nodeId: 1,
        nodeName: 'rmsd.dat',
        blockIndex: 0,
        name: '300K Hist',
        xCol: 'Frame',
        yCol: 'RMSD',
        xScale: 1,
        xOffset: 0,
        yScale: 1,
        yOffset: 0,
        rollingWindow: 1,
        chartType: 'histogram',
        histogramBins: 2,
        panelIndex: 1,
        groupId: '',
        visible: true,
        color: '#D55E00',
        lineWidth: 1,
        lineDash: 'solid',
        opacity: 0.8,
        markerSymbol: 'circle',
        markerSize: 5,
      },
    ];

    const data: PlotQueryResponse = {
      mode: 'preview',
      any_downsampled: false,
      series: {
        s1: {
          node_name: 'rmsd.dat',
          x_col: 'Frame',
          y_col: 'RMSD',
          columns: [],
          blocks: [],
          metadata: {},
          raw_point_count: 2,
          downsampled: false,
          x: [0, 10],
          y: [1.0, 2.0],
        },
        s2: {
          node_name: 'rmsd.dat',
          x_col: 'Frame',
          y_col: 'RMSD',
          columns: [],
          blocks: [],
          metadata: {},
          raw_point_count: 10,
          downsampled: false,
          x: [],
          y: [],
          histogram: { edges: [0, 1, 2], centers: [0.5, 1.5], counts: [4, 6], density: [0.4, 0.6] },
        },
      },
      groups: {},
    };

    const spec = buildPlotlySpec(cfg, data);
    expect(spec.data[0].xaxis).toBe('x');
    expect(spec.data[1].xaxis).toBe('x2');
    expect(spec.data[1].type).toBe('bar');
    expect((spec.layout as Record<string, { type?: string }>).yaxis2.type).toBe('log');
    expect((spec.layout as Record<string, { range?: number[] }>).xaxis.range).toEqual([0, 100]);
  });

  it('builds continuous concatenated curve with splice boundaries', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [
      {
        id: 's1',
        nodeId: 1,
        nodeName: 'rep1.dat',
        blockIndex: 0,
        name: 'Rep 1',
        xCol: 'Frame',
        yCol: 'RMSD',
        xScale: 1,
        xOffset: 0,
        yScale: 1,
        yOffset: 0,
        rollingWindow: 1,
        chartType: 'line',
        histogramBins: 30,
        panelIndex: 0,
        groupId: '300K',
        visible: true,
        color: '#0072B2',
        lineWidth: 2,
        lineDash: 'solid',
        opacity: 1,
        markerSymbol: 'circle',
        markerSize: 5,
      },
      {
        id: 's2',
        nodeId: 2,
        nodeName: 'rep2.dat',
        blockIndex: 0,
        name: 'Rep 2',
        xCol: 'Frame',
        yCol: 'RMSD',
        xScale: 1,
        xOffset: 0,
        yScale: 1,
        yOffset: 0,
        rollingWindow: 1,
        chartType: 'line',
        histogramBins: 30,
        panelIndex: 0,
        groupId: '300K',
        visible: true,
        color: '#D55E00',
        lineWidth: 2,
        lineDash: 'solid',
        opacity: 1,
        markerSymbol: 'circle',
        markerSize: 5,
      },
    ];
    cfg.groups = [
      {
        groupId: '300K',
        label: '300K Contínua',
        enabled: true,
        mode: 'concat',
        concatShiftX: true,
        concatSingleColor: true,
        showBoundaries: true,
        showReplicas: false,
        replicaOpacity: 0.25,
        bandOpacity: 0.2,
        color: '#0072B2',
        lineWidth: 2.5,
        lineDash: 'solid',
        panelIndex: 0,
      },
    ];

    const data: PlotQueryResponse = {
      mode: 'preview',
      any_downsampled: false,
      series: {
        s1: {
          node_name: 'rep1.dat',
          x_col: 'Frame',
          y_col: 'RMSD',
          columns: [],
          blocks: [],
          metadata: {},
          raw_point_count: 2,
          downsampled: false,
          x: [0, 100],
          y: [1.0, 2.0],
        },
        s2: {
          node_name: 'rep2.dat',
          x_col: 'Frame',
          y_col: 'RMSD',
          columns: [],
          blocks: [],
          metadata: {},
          raw_point_count: 2,
          downsampled: false,
          x: [0, 100],
          y: [2.1, 2.5],
        },
      },
      groups: {
        '300K': {
          mode: 'concat',
          x: [0, 100, 100, 200],
          y: [1.0, 2.0, 2.1, 2.5],
          mean: [],
          sd: [],
          upper: [],
          lower: [],
          boundaries: [{ x: 100, series_id: 's2', label: 'rep2.dat' }],
          segments: [
            { series_id: 's1', x: [0, 100], y: [1.0, 2.0] },
            { series_id: 's2', x: [100, 200], y: [2.1, 2.5] },
          ],
          interpolated: false,
          replica_count: 2,
          raw_point_count: 4,
          downsampled: false,
        },
      },
    };

    const spec = buildPlotlySpec(cfg, data);
    expect(spec.data.length).toBe(1);
    expect(spec.data[0].name).toBe('300K Contínua');
    expect(spec.data[0].x).toEqual([0, 100, 100, 200]);
    expect((spec.layout.shapes as unknown[]).length).toBe(1);

    // Multi-color continuous segments mode
    cfg.groups[0].concatSingleColor = false;
    const specMulti = buildPlotlySpec(cfg, data);
    expect(specMulti.data.length).toBe(2);
    expect(specMulti.data[0].name).toBe('Rep 1');
    expect(specMulti.data[1].name).toBe('Rep 2');
    expect(specMulti.data[1].x).toEqual([100, 100, 200]);
  });
});

describe('auto axis limits', () => {
  const mk = (pad: number, clip = 0) => {
    const cfg = createInitialStudioConfig();
    cfg.style.autoPadX = pad;
    cfg.style.autoPadY = pad;
    cfg.style.autoClipY = clip;
    cfg.series = [{ id: 's1', visible: true, groupId: '', panelIndex: 0, chartType: 'line', name: 'a', color: '#000', lineWidth: 2, lineDash: 'solid', opacity: 1, markerSymbol: 'circle', markerSize: 5 } as never];
    const y = Array.from({ length: 100 }, () => 1.0);
    y[0] = 0.1; // pico isolado no início
    const x = y.map((_, i) => i);
    const data = { mode: 'preview', any_downsampled: false, series: { s1: { x, y } }, groups: {} } as unknown as PlotQueryResponse;
    return buildPlotlySpec(cfg, data).layout as Record<string, { range?: number[] }>;
  };

  it('margin 0 makes the curve touch both x borders', () => {
    expect(mk(0).xaxis.range).toEqual([0, 99]);
  });

  it('clipping ignores an isolated outlier in the y limits', () => {
    expect(mk(0, 2).yaxis.range?.[0]).toBeCloseTo(1.0);
    expect(mk(0, 0).yaxis.range?.[0]).toBeCloseTo(0.1);
  });
});

describe('partial axis limits', () => {
  it('uses data for the missing bound when only Min or only Max is filled', () => {
    const cfg = createInitialStudioConfig();
    cfg.style.autoPadX = 0;
    cfg.style.xAxis.min = '10';
    cfg.series = [{ id: 's1', visible: true, groupId: '', panelIndex: 0, chartType: 'line', name: 'a', color: '#000', lineWidth: 2, lineDash: 'solid', opacity: 1, markerSymbol: 'circle', markerSize: 5 } as never];
    const x = Array.from({ length: 50 }, (_, i) => i * 2);
    const data = { mode: 'preview', any_downsampled: false, series: { s1: { x, y: x } }, groups: {} } as unknown as PlotQueryResponse;
    const layout = buildPlotlySpec(cfg, data).layout as Record<string, { range?: number[] }>;
    expect(layout.xaxis.range).toEqual([10, 98]);
  });
});

describe('title space', () => {
  it('grows the top margin so the title and subtitle are not clipped', () => {
    const cfg = createInitialStudioConfig();
    const data = { mode: 'preview', any_downsampled: false, series: {}, groups: {} } as unknown as PlotQueryResponse;
    const base = (buildPlotlySpec(cfg, data).layout.margin as { t: number }).t;
    cfg.style.title = 'RMSD';
    const withTitle = (buildPlotlySpec(cfg, data).layout.margin as { t: number }).t;
    cfg.style.subtitle = '3 réplicas';
    const withBoth = (buildPlotlySpec(cfg, data).layout.margin as { t: number }).t;
    expect(base).toBe(cfg.style.marginTop);
    expect(withTitle).toBeGreaterThan(base);
    expect(withBoth).toBeGreaterThan(withTitle);
  });
});

describe('box and violin', () => {
  const mkSeries = (id: string, chartType: string) =>
    ({ id, visible: true, groupId: '', panelIndex: 0, chartType, name: 'rmsd', color: '#000', lineWidth: 2, lineDash: 'solid', opacity: 1, markerSymbol: 'circle', markerSize: 5 }) as never;
  const sd = { count: 10, min: 0, q1: 1, median: 2, q3: 3, max: 4, mean: 2, std: 1 };
  const data = {
    mode: 'preview',
    any_downsampled: false,
    series: {
      a: { x: [], y: [], summary: sd, sample_y: [1, 2, 3] },
      b: { x: [], y: [], summary: sd, sample_y: [1, 2, 3] },
    },
    groups: {},
  } as unknown as PlotQueryResponse;

  it('uses a category x axis and unique positions for same-named boxplots', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [mkSeries('a', 'box'), mkSeries('b', 'box')];
    const spec = buildPlotlySpec(cfg, data);
    expect((spec.layout.xaxis as { type: string }).type).toBe('category');
    expect(spec.data.map((t) => (t.x as string[])[0])).toEqual(['rmsd', 'rmsd (2)']);
  });

  it('positions violins by unique category', () => {
    const cfg = createInitialStudioConfig();
    cfg.series = [mkSeries('a', 'violin'), mkSeries('b', 'violin')];
    const spec = buildPlotlySpec(cfg, data);
    expect((spec.layout.xaxis as { type: string; range?: unknown }).type).toBe('category');
    expect((spec.layout.xaxis as { range?: unknown }).range).toBeUndefined();
    expect(spec.data.map((t) => t.x0)).toEqual(['rmsd', 'rmsd (2)']);
  });
});
