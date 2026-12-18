import type { AxisOverride, TimeAxisConfig, TimeUnit, PaletteName, PanelOverride, PlotStudioConfig, StyleConfig, ThemeName } from '../../types';

export const PALETTES: Record<PaletteName, { label: string; colors: string[] }> = {
  'md-script': {
    label: 'Padrão (verde, laranja, roxo)',
    colors: ['#548235', '#FF9933', '#990099', '#0072B2', '#D55E00', '#009E73', '#CC79A7', '#000000'],
  },
  'okabe-ito': {
    label: 'Okabe-Ito (daltonismo)',
    colors: ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000', '#F0E442'],
  },
  nature: {
    label: 'Nature',
    colors: ['#3C5488', '#E64B35', '#00A087', '#4DBBD5', '#F39B7F', '#8491B4', '#91D1C2', '#B09C85'],
  },
  viridis: {
    label: 'Viridis',
    colors: ['#440154', '#414487', '#2A788E', '#22A884', '#7AD151', '#FDE725'],
  },
  plasma: {
    label: 'Plasma',
    colors: ['#0D0887', '#6A00A8', '#B12A90', '#E16462', '#FCA636', '#F0F921'],
  },
  tab10: {
    label: 'Tab10',
    colors: ['#1F77B4', '#FF7F0E', '#2CA02C', '#D62728', '#9467BD', '#8C564B', '#E377C2', '#7F7F7F'],
  },
};

// Fonte do rmsd2.py (Times New Roman; Liberation Serif é o equivalente métrico no Linux)
export const PUBLICATION_FONT = "'Times New Roman', 'Liberation Serif', Times, serif";

export const FONT_FAMILIES = [
  { value: PUBLICATION_FONT, label: 'Times New Roman' },
  { value: 'Arial, Helvetica, sans-serif', label: 'Arial / Helvetica' },
  { value: 'Calibri, Segoe UI, sans-serif', label: 'Calibri / Sans' },
  { value: 'Courier New, monospace', label: 'Courier New (Mono)' },
];

export const TIME_UNITS: { value: TimeUnit; label: string; ps: number }[] = [
  { value: 'fs', label: 'fs', ps: 0.001 },
  { value: 'ps', label: 'ps', ps: 1 },
  { value: 'ns', label: 'ns', ps: 1000 },
  { value: 'us', label: 'µs', ps: 1_000_000 },
];

export const DEFAULT_TIME_AXIS: TimeAxisConfig = {
  dt: 1,
  dtUnit: 'ps',
  displayUnit: 'frame',
  offset: 0,
  zeroFirst: false,
};

const psOf = (u: TimeUnit) => TIME_UNITS.find((t) => t.value === u)?.ps ?? 1;

/** x_exibido = frame * xScale + xOffset */
export function timeAxisToTransform(t: TimeAxisConfig): { xScale: number; xOffset: number } {
  const xScale = t.displayUnit === 'frame' ? 1 : (t.dt * psOf(t.dtUnit)) / psOf(t.displayUnit);
  return { xScale, xOffset: t.offset - (t.zeroFirst ? xScale : 0) };
}

export function timeAxisLabel(t: TimeAxisConfig, english: boolean): string {
  if (t.displayUnit === 'frame') return 'Frame';
  const unit = TIME_UNITS.find((u) => t.displayUnit === u.value)?.label ?? t.displayUnit;
  return `${english ? 'Time' : 'Tempo'} (${unit})`;
}

export function defaultAxis(label = ''): AxisOverride {
  return { label, min: '', max: '', scale: 'linear', dtick: '' };
}

export function defaultPanelOverride(index: number): PanelOverride {
  return {
    title: `Painel ${index + 1}`,
    independent: false,
    chartType: 'line',
    xAxis: defaultAxis(''),
    yAxis: defaultAxis(''),
  };
}

export function createDefaultStyle(theme: ThemeName = 'publication'): StyleConfig {
  const isDark = theme === 'dark';
  const isPub = theme === 'publication';
  return {
    title: '',
    subtitle: '',
    theme,
    palette: isPub ? 'md-script' : 'okabe-ito',
    widthUnit: 'px',
    // Publicação = figsize (10, 5) in do rmsd2.py a 96 px/in
    width: isPub ? 960 : 900,
    height: isPub ? 480 : 540,
    marginTop: isPub ? 20 : 56,
    marginRight: isPub ? 24 : 36,
    marginBottom: isPub ? 72 : 64,
    marginLeft: isPub ? 84 : 76,
    paperBg: isDark ? '#0F172A' : '#FFFFFF',
    plotBg: isDark ? '#1E293B' : '#FFFFFF',
    fontFamily: isPub ? PUBLICATION_FONT : 'Arial, Helvetica, sans-serif',
    // 16 pt do script = ~21 px
    titleFontSize: isPub ? 21 : 18,
    axisTitleFontSize: isPub ? 21 : 14,
    tickFontSize: isPub ? 21 : 12,
    legendFontSize: isPub ? 21 : 12,
    xAxis: defaultAxis(timeAxisLabel(DEFAULT_TIME_AXIS, isPub)),
    yAxis: defaultAxis('RMSD (Å)'),
    autoPadX: isPub ? 5 : undefined,
    autoPadY: isPub ? 5 : undefined,
    autoClipY: 0,
    ticksDirection: 'outside',
    mirrorSpines: isPub,
    spineWidth: isPub ? 1.1 : 1,
    showGridX: !isPub,
    showGridY: !isPub,
    showMinorGrid: false,
    gridColor: isDark ? '#334155' : '#E2E8F0',
    gridDash: 'dot',
    showLegend: !isPub,
    legendPosition: 'right',
    legendOrientation: 'v',
    legendBg: isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.9)',
    legendBorder: false,
    layoutMode: 'overlay',
    gridRows: 1,
    gridCols: 3,
    syncAxes: true,
    sharedX: true,
    sharedY: true,
    hSpacing: 0.08,
    vSpacing: 0.12,
  };
}

export function applyThemeDefaults(current: StyleConfig, theme: ThemeName): StyleConfig {
  const base = createDefaultStyle(theme);
  return {
    ...current,
    theme,
    paperBg: base.paperBg,
    plotBg: base.plotBg,
    fontFamily: base.fontFamily,
    ticksDirection: base.ticksDirection,
    mirrorSpines: base.mirrorSpines,
    spineWidth: base.spineWidth,
    showGridX: base.showGridX,
    showGridY: base.showGridY,
    gridColor: base.gridColor,
    legendBg: base.legendBg,
    legendBorder: base.legendBorder,
  };
}

export function createInitialStudioConfig(): PlotStudioConfig {
  return {
    timeAxis: { ...DEFAULT_TIME_AXIS },
    style: createDefaultStyle('publication'),
    series: [],
    groups: [],
    panels: {},
    referenceLines: [],
    annotations: [],
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(14,116,144,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function toPixels(value: number, unit: 'px' | 'cm'): number {
  return unit === 'cm' ? Math.round((value / 2.54) * 96) : Math.round(value);
}
