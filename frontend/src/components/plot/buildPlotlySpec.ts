import type { AxisOverride, PlotQueryResponse, PlotStudioConfig } from '../../types';
import { hexToRgba, toPixels } from './palettes';

export interface BuiltPlotlySpec {
  data: Record<string, unknown>[];
  layout: Record<string, unknown>;
  widthPx: number;
  heightPx: number;
}

function parseOptionalNumber(val: string): number | null {
  if (!val || !val.trim()) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

// Margem de 5% nos limites automáticos, como o autoscale do matplotlib (puramente cosmético, sem backend)
function paddedRange(
  traces: Record<string, unknown>[],
  prefix: 'x' | 'y',
  refs: Set<string>,
  padPct: number,
  clipPct = 0
): [number, number] | undefined {
  const vals: number[] = [];
  for (const t of traces) {
    if (t.type !== 'scatter') continue;
    const ref = (t[prefix === 'x' ? 'xaxis' : 'yaxis'] as string | undefined) ?? prefix;
    if (!refs.has(ref)) continue;
    const arr = t[prefix] as unknown;
    if (!Array.isArray(arr)) continue;
    for (const v of arr) {
      if (typeof v === 'number' && Number.isFinite(v)) vals.push(v);
    }
  }
  if (vals.length === 0) return undefined;
  let lo: number;
  let hi: number;
  if (clipPct > 0 && vals.length > 20) {
    vals.sort((a, b) => a - b);
    const q = (f: number) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(f * (vals.length - 1))))];
    lo = q(clipPct / 100);
    hi = q(1 - clipPct / 100);
  } else {
    lo = Infinity;
    hi = -Infinity;
    for (const v of vals) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const f = Math.max(0, padPct) / 100;
  const pad = (hi - lo) * f || (f > 0 ? Math.abs(hi) * f || 1 : 0);
  return [lo - pad, hi + pad];
}

// Passo "bonito" estilo matplotlib (MaxNLocator: 1, 2, 2.5, 5, 10 x 10^k) com no máximo maxBins intervalos
function niceStep(range: [number, number], maxBins: number): number {
  const span = Math.abs(range[1] - range[0]);
  if (!(span > 0) || maxBins < 1) return 0;
  const mags = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];
  for (const m of mags) {
    for (const base of [1, 2, 2.5, 5]) {
      const step = base * 10 ** m;
      if (span / step <= maxBins) return step;
    }
  }
  return 0;
}

function decimalsOf(step: number): number {
  for (let d = 0; d <= 6; d++) {
    if (Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-9) return d;
  }
  return 6;
}

function axisRef(prefix: 'x' | 'y', panelIndex: number): string {
  return panelIndex === 0 ? prefix : `${prefix}${panelIndex + 1}`;
}

function layoutAxisKey(prefix: 'xaxis' | 'yaxis', panelIndex: number): string {
  return panelIndex === 0 ? prefix : `${prefix}${panelIndex + 1}`;
}

function buildLegendConfig(style: PlotStudioConfig['style'], fontColor: string) {
  const base: Record<string, unknown> = {
    font: { family: style.fontFamily, size: style.legendFontSize, color: fontColor },
    bgcolor: style.legendBg,
    bordercolor: style.legendBorder ? (style.theme === 'dark' ? '#475569' : '#CBD5E1') : 'rgba(0,0,0,0)',
    borderwidth: style.legendBorder ? 1 : 0,
    orientation: style.legendOrientation,
  };

  switch (style.legendPosition) {
    case 'top':
      return { ...base, orientation: 'h', x: 0.5, xanchor: 'center', y: 1.04, yanchor: 'bottom' };
    case 'bottom':
      return { ...base, orientation: 'h', x: 0.5, xanchor: 'center', y: -0.18, yanchor: 'top' };
    case 'inside-tr':
      return { ...base, x: 0.98, xanchor: 'right', y: 0.98, yanchor: 'top' };
    case 'inside-tl':
      return { ...base, x: 0.02, xanchor: 'left', y: 0.98, yanchor: 'top' };
    case 'inside-br':
      return { ...base, x: 0.98, xanchor: 'right', y: 0.02, yanchor: 'bottom' };
    case 'inside-bl':
      return { ...base, x: 0.02, xanchor: 'left', y: 0.02, yanchor: 'bottom' };
    case 'right':
    default:
      return { ...base, x: 1.02, xanchor: 'left', y: 1, yanchor: 'top' };
  }
}

/** No fundo escuro, preto e tons muito escuros somem: clareia preservando o matiz. */
function onDarkBackground(color: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  const luminance = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  if (luminance >= 0.18) return color;
  return `#${rgb.map((c) => Math.round(c + (255 - c) * 0.65).toString(16).padStart(2, '0')).join('')}`;
}

export function buildPlotlySpec(config: PlotStudioConfig, queryData: PlotQueryResponse | null): BuiltPlotlySpec {
  const { style, series, groups, panels, referenceLines, annotations } = config;
  const isDark = style.theme === 'dark';
  const ink = (color: string) => (isDark ? onDarkBackground(color) : color);
  const isPub = style.theme === 'publication';
  const fontColor = isDark ? '#F1F5F9' : isPub ? '#000000' : '#0F172A';
  const lineColor = isDark ? '#94A3B8' : isPub ? '#000000' : '#1E293B';

  const isSubplots = style.layoutMode === 'subplots';
  const rows = isSubplots ? Math.max(1, style.gridRows) : 1;
  const cols = isSubplots ? Math.max(1, style.gridCols) : 1;
  const panelCount = rows * cols;

  const enabledGroupsMap = new Map(groups.filter((g) => g.enabled).map((g) => [g.groupId, g]));
  const seriesById = new Map(series.map((s) => [s.id, s]));
  const traces: Record<string, unknown>[] = [];
  const concatBoundaryShapes: Record<string, unknown>[] = [];

  // Boxplot/violino se posicionam por categoria (nome da série): o eixo X desses painéis precisa ser 'category'.
  // Nomes repetidos (ex.: várias "rmsd") ganham sufixo para não caírem na mesma posição.
  const categoryXAxes = new Set<string>();
  const labelUse = new Map<string, number>();
  const uniqueLabel = (name: string) => {
    const n = (labelUse.get(name) ?? 0) + 1;
    labelUse.set(name, n);
    return n === 1 ? name : `${name} (${n})`;
  };

  const panelOf = (idx: number) => (isSubplots ? Math.min(Math.max(0, idx), panelCount - 1) : 0);
  const typeOf = (s: (typeof series)[number]) => {
    const pc = panels[panelOf(s.panelIndex)];
    return isSubplots && !style.syncAxes && pc?.independent ? pc.chartType : s.chartType;
  };
  const isDist = (t: string) => t === 'box' || t === 'violin';
  const numericPanels = new Set<number>([
    ...series.filter((s) => s.visible && !isDist(typeOf(s))).map((s) => panelOf(s.panelIndex)),
    ...groups.filter((g) => g.enabled && queryData?.groups?.[g.groupId]).map((g) => panelOf(g.panelIndex)),
  ]);
  const panelsWithHiddenDist = new Set<number>();

  // 1. Individual series traces
  for (const s of series) {
    if (!s.visible) continue;
    const sData = queryData?.series?.[s.id];
    if (!sData) continue;

    const grpKey = s.groupId.trim();
    const grp = grpKey ? enabledGroupsMap.get(grpKey) : undefined;
    if (grp && (grp.mode === 'concat' || !grp.showReplicas)) continue;

    const pIdx = isSubplots ? Math.min(Math.max(0, s.panelIndex), panelCount - 1) : 0;
    const panelCfg = panels[pIdx];
    const effectiveType =
      isSubplots && !style.syncAxes && panelCfg?.independent ? panelCfg.chartType : s.chartType;

    const xa = axisRef('x', pIdx);
    const ya = axisRef('y', pIdx);
    const effectiveOpacity = grp ? grp.replicaOpacity : s.opacity;

    // Eixo categórico e numérico não convivem no mesmo painel
    if (isDist(effectiveType) && numericPanels.has(pIdx)) {
      panelsWithHiddenDist.add(pIdx);
      continue;
    }

    if (effectiveType === 'histogram' && sData.histogram) {
      const edges = sData.histogram.edges;
      const widths = edges.length >= 2 ? edges.slice(1).map((e, i) => e - edges[i]) : undefined;
      traces.push({
        type: 'bar',
        name: s.name,
        x: sData.histogram.centers,
        y: sData.histogram.counts,
        width: widths,
        xaxis: xa,
        yaxis: ya,
        opacity: effectiveOpacity,
        marker: { color: ink(s.color), line: { color: fontColor, width: 0.5 } },
      });
    } else if (effectiveType === 'box' && sData.summary && sData.summary.count > 0) {
      const pos = uniqueLabel(s.name);
      categoryXAxes.add(xa);
      traces.push({
        type: 'box',
        name: s.name,
        x: [pos],
        q1: [sData.summary.q1],
        median: [sData.summary.median],
        q3: [sData.summary.q3],
        lowerfence: [sData.summary.min],
        upperfence: [sData.summary.max],
        mean: [sData.summary.mean],
        sd: [sData.summary.std],
        xaxis: xa,
        yaxis: ya,
        opacity: effectiveOpacity,
        marker: { color: ink(s.color) },
        line: { color: ink(s.color), width: s.lineWidth },
        fillcolor: hexToRgba(s.color, 0.3),
      });
    } else if (effectiveType === 'violin' && sData.sample_y) {
      const pos = uniqueLabel(s.name);
      categoryXAxes.add(xa);
      traces.push({
        type: 'violin',
        name: s.name,
        x0: pos,
        y: sData.sample_y,
        xaxis: xa,
        yaxis: ya,
        opacity: effectiveOpacity,
        box: { visible: true },
        meanline: { visible: true },
        line: { color: ink(s.color) },
        fillcolor: hexToRgba(s.color, 0.35),
      });
    } else {
      const mode =
        effectiveType === 'scatter'
          ? 'markers'
          : effectiveType === 'markers'
            ? 'lines+markers'
            : 'lines';
      traces.push({
        type: 'scatter',
        mode,
        name: grp ? `${s.name} (réplica)` : s.name,
        showlegend: !grp,
        x: sData.x,
        y: sData.y,
        xaxis: xa,
        yaxis: ya,
        opacity: effectiveOpacity,
        fill: effectiveType === 'area' ? 'tozeroy' : 'none',
        fillcolor: effectiveType === 'area' ? hexToRgba(s.color, 0.22) : undefined,
        line: {
          color: ink(s.color),
          width: grp ? Math.max(1, s.lineWidth * 0.75) : s.lineWidth,
          dash: s.lineDash,
        },
        marker: {
          color: ink(s.color),
          symbol: s.markerSymbol,
          size: s.markerSize,
        },
      });
    }
  }

  // 2. Replica groups: Mean ± SD bands OR Continuous concatenated curves
  for (const grp of groups) {
    if (!grp.enabled) continue;
    const gData = queryData?.groups?.[grp.groupId];
    if (!gData || gData.x.length === 0) continue;

    const pIdx = isSubplots ? Math.min(Math.max(0, grp.panelIndex), panelCount - 1) : 0;
    const xa = axisRef('x', pIdx);
    const ya = axisRef('y', pIdx);

    if (grp.mode === 'concat' || gData.mode === 'concat') {
      const singleColor = grp.concatSingleColor ?? true;
      if (singleColor || !gData.segments || gData.segments.length === 0) {
        traces.push({
          type: 'scatter',
          mode: 'lines',
          x: gData.x,
          y: gData.y || [],
          xaxis: xa,
          yaxis: ya,
          name: grp.label || grp.groupId,
          line: {
            color: ink(grp.color),
            width: grp.lineWidth,
            dash: grp.lineDash,
          },
        });
      } else {
        let prevEndPt: { x: number; y: number } | null = null;
        for (const seg of gData.segments) {
          const src = seriesById.get(seg.series_id);
          // Prepend previous segment's final point so adjacent colored segments join with zero gap
          const segX = prevEndPt ? [prevEndPt.x, ...seg.x] : seg.x;
          const segY = prevEndPt ? [prevEndPt.y, ...seg.y] : seg.y;
          if (seg.x.length > 0) {
            prevEndPt = { x: seg.x[seg.x.length - 1], y: seg.y[seg.y.length - 1] };
          }
          traces.push({
            type: 'scatter',
            mode: 'lines',
            x: segX,
            y: segY,
            xaxis: xa,
            yaxis: ya,
            name: src?.name || seg.series_id,
            opacity: src?.opacity ?? 1,
            line: {
              color: src?.color || ink(grp.color),
              width: src?.lineWidth ?? grp.lineWidth,
              dash: src?.lineDash ?? grp.lineDash,
            },
          });
        }
      }

      if ((grp.showBoundaries ?? true) && gData.boundaries) {
        for (const b of gData.boundaries) {
          concatBoundaryShapes.push({
            type: 'line',
            xref: xa,
            yref: `${ya} domain`,
            x0: b.x,
            x1: b.x,
            y0: 0,
            y1: 1,
            line: {
              color: isDark ? '#64748B' : '#94A3B8',
              width: 1,
              dash: 'dash',
            },
          });
        }
      }
      continue;
    }

    // Upper invisible bound
    traces.push({
      type: 'scatter',
      mode: 'lines',
      x: gData.x,
      y: gData.upper,
      xaxis: xa,
      yaxis: ya,
      line: { width: 0, color: 'rgba(0,0,0,0)' },
      hoverinfo: 'skip',
      showlegend: false,
      name: `${grp.label} +DP`,
    });
    // Lower bound with fill to upper
    traces.push({
      type: 'scatter',
      mode: 'lines',
      x: gData.x,
      y: gData.lower,
      xaxis: xa,
      yaxis: ya,
      fill: 'tonexty',
      fillcolor: hexToRgba(grp.color, grp.bandOpacity),
      line: { width: 0, color: 'rgba(0,0,0,0)' },
      hoverinfo: 'skip',
      showlegend: false,
      name: `${grp.label} -DP`,
    });
    // Mean curve
    traces.push({
      type: 'scatter',
      mode: 'lines',
      x: gData.x,
      y: gData.mean,
      xaxis: xa,
      yaxis: ya,
      name: grp.label || grp.groupId,
      line: {
        color: ink(grp.color),
        width: grp.lineWidth,
        dash: grp.lineDash,
      },
    });
  }

  // 3. Layout & Axes
  const widthPx = toPixels(style.width, style.widthUnit);
  const heightPx = toPixels(style.height, style.widthUnit);

  const subFont = Math.max(10, style.titleFontSize - 4);
  const titleText = style.subtitle
    ? `${style.title}<br><span style="font-size:${subFont}px;color:${
        isDark ? '#94A3B8' : '#475569'
      }">${style.subtitle}</span>`
    : style.title;

  // Reserva espaço no topo para título (+ subtítulo); sem isso, com margem pequena o título é cortado
  const titleSpace = titleText
    ? Math.round(style.titleFontSize * 1.4 + (style.subtitle ? subFont * 1.5 : 0) + 20)
    : 0;
  const marginTop = Math.max(style.marginTop, titleSpace);

  const layout: Record<string, unknown> = {
    width: widthPx,
    height: heightPx,
    paper_bgcolor: style.paperBg,
    plot_bgcolor: style.plotBg,
    font: { family: style.fontFamily, size: style.tickFontSize, color: fontColor },
    title: titleText
      ? {
          text: titleText,
          font: { family: style.fontFamily, size: style.titleFontSize, color: fontColor },
          x: 0.5,
          xanchor: 'center',
          yref: 'container',
          y: 1,
          yanchor: 'top',
          // Com subtítulo (2 linhas) o Plotly ancora o bloco ~1 linha acima do topo; compensa para não cortar
          pad: { t: 10 + (style.subtitle ? Math.round(style.titleFontSize * 1.1) : 0) },
        }
      : undefined,
    margin: {
      t: marginTop,
      r: style.marginRight,
      b: style.marginBottom,
      l: style.marginLeft,
    },
    showlegend: style.showLegend,
    legend: buildLegendConfig(style, fontColor),
    barmode: 'overlay',
    hovermode: 'closest',
  };

  if (isSubplots) {
    layout.grid = {
      rows,
      columns: cols,
      pattern: 'independent',
      xgap: style.hSpacing,
      ygap: style.vSpacing,
    };
  }

  const buildAxisObj = (
    axisCfg: AxisOverride,
    showGrid: boolean,
    matchesAxis?: string,
    showTitle = true,
    autoRange?: [number, number],
    lengthPx?: number,
    prefix: 'x' | 'y' = 'x',
    padActive = false,
    categoryX = false
  ) => {
    const minN = parseOptionalNumber(axisCfg.min);
    const maxN = parseOptionalNumber(axisCfg.max);
    const dtickN = parseOptionalNumber(axisCfg.dtick);
    const manualRange = minN !== null && maxN !== null;
    // Ticks uniformes (0.0, 0.5, 1.0 ...) como o matplotlib; só em eixo único com range conhecido
    // Só Mín ou só Máx preenchido: o outro limite vem dos dados
    const partialRange: [number, number] | undefined =
      !manualRange && (minN !== null || maxN !== null) && autoRange && axisCfg.scale === 'linear'
        ? [minN ?? autoRange[0], maxN ?? autoRange[1]]
        : undefined;
    // Em eixo log o Plotly espera o `range` em log10; limites <= 0 não existem nessa escala
    let logRange: [number, number] | undefined;
    if (axisCfg.scale === 'log' && (minN !== null || maxN !== null)) {
      const lo = minN ?? autoRange?.[0];
      const hi = maxN ?? autoRange?.[1];
      if (lo !== undefined && hi !== undefined && lo > 0 && hi > 0) logRange = [Math.log10(lo), Math.log10(hi)];
    }
    const isCategory = prefix === 'x' && categoryX;
    const padded = !isCategory && padActive && Boolean(autoRange) && axisCfg.scale === 'linear' && minN === null && maxN === null;
    const knownRange: [number, number] | undefined =
      axisCfg.scale === 'log'
        ? logRange
        : manualRange
          ? [minN as number, maxN as number]
          : partialRange ?? (padded ? autoRange : undefined);
    const niceDtick =
      isPub && !isSubplots && dtickN === null && knownRange && axisCfg.scale === 'linear' && lengthPx
        ? niceStep(knownRange, Math.max(2, Math.floor(lengthPx / (style.tickFontSize * (prefix === 'x' ? 5 : 2.2))))) || null
        : null;
    const obj: Record<string, unknown> = {
      title: showTitle && axisCfg.label
        ? { text: axisCfg.label, font: { family: style.fontFamily, size: style.axisTitleFontSize, color: fontColor } }
        : undefined,
      type: categoryX ? 'category' : axisCfg.scale,
      range: categoryX ? undefined : knownRange,
      autorange: categoryX ? true : !knownRange,
      dtick: categoryX ? undefined : dtickN !== null ? dtickN : niceDtick ?? undefined,
      tickformat: niceDtick && !categoryX ? `.${decimalsOf(niceDtick)}f` : undefined,
      ticks: style.ticksDirection,
      ticklen: 5,
      tickwidth: style.spineWidth,
      tickcolor: lineColor,
      tickfont: { family: style.fontFamily, size: style.tickFontSize, color: fontColor },
      showline: true,
      linecolor: lineColor,
      linewidth: style.spineWidth,
      mirror: style.mirrorSpines ? true : false,
      showgrid: showGrid,
      gridcolor: style.gridColor,
      griddash: style.gridDash,
      minor: style.showMinorGrid
        ? { showgrid: true, gridcolor: hexToRgba(isDark ? '#64748B' : '#94A3B8', 0.2), ticks: style.ticksDirection }
        : { showgrid: false },
      zeroline: false,
    };
    if (matchesAxis) {
      obj.matches = matchesAxis;
    }
    return obj;
  };

  const plotlyAnnotations: Record<string, unknown>[] = [];
  const shapes: Record<string, unknown>[] = [...concatBoundaryShapes];

  // Eixos efetivos de cada painel (globais ou independentes)
  const axesOf = (p: number) => {
    const pc = panels[p];
    const indep = isSubplots && !style.syncAxes && Boolean(pc?.independent);
    return { x: indep && pc ? pc.xAxis : style.xAxis, y: indep && pc ? pc.yAxis : style.yAxis };
  };
  // Rótulos que o próprio app gera para séries temporais (não fazem sentido em histograma/boxplot)
  const isTimeLabel = (label: string) => label === '' || /^(Frame|(Time|Tempo) \(.+\))$/.test(label);

  for (let p = 0; p < panelCount; p++) {
    const pRow = Math.floor(p / cols);
    const pCol = p % cols;
    const panelCfg = panels[p];
    const isIndep = isSubplots && !style.syncAxes && Boolean(panelCfg?.independent);

    let { x: effX, y: effY } = axesOf(p);
    const panelTraces = traces.filter((t) => ((t.xaxis as string | undefined) ?? 'x') === axisRef('x', p));
    if (panelTraces.length > 0 && panelTraces.every((t) => t.type === 'bar') && isTimeLabel(effX.label)) {
      [effX, effY] = [{ ...effX, label: effY.label }, { ...effY, label: 'Contagem' }];
    } else if (categoryXAxes.has(axisRef('x', p)) && isTimeLabel(effX.label)) {
      effX = { ...effX, label: '' };
    }

    const sameKind = categoryXAxes.has(axisRef('x', p)) === categoryXAxes.has('x');
    const matchX =
      isSubplots && !isIndep && style.syncAxes && style.sharedX && p > 0 && sameKind ? 'x' : undefined;
    const matchY = isSubplots && !isIndep && style.syncAxes && style.sharedY && p > 0 ? 'y' : undefined;

    const showXTitle = !isSubplots || isIndep || !style.sharedX || pRow === rows - 1;
    const showYTitle = !isSubplots || isIndep || !style.sharedY || pCol === 0;

    // Eixos ligados (matches) herdam o range do painel 0, então ele cobre todos os painéis ligados
    const xRefs = new Set<string>([axisRef('x', p)]);
    const yRefs = new Set<string>([axisRef('y', p)]);
    if (p === 0 && isSubplots && style.syncAxes) {
      for (let q = 1; q < panelCount; q++) {
        if (style.sharedX) xRefs.add(axisRef('x', q));
        if (style.sharedY) yRefs.add(axisRef('y', q));
      }
    }
    // Só os painéis que compartilham este eixo importam: um histograma ao lado não desliga a margem
    const onlyLines = traces.every((t) => !xRefs.has((t.xaxis as string | undefined) ?? 'x') || t.type === 'scatter');
    // Em log, a extensão dos dados é usada sem margem nem corte
    const autoX =
      onlyLines && !matchX
        ? paddedRange(traces, 'x', xRefs, effX.scale === 'log' ? 0 : style.autoPadX ?? 0, 0)
        : undefined;
    const autoY =
      onlyLines && !matchY
        ? paddedRange(traces, 'y', yRefs, effY.scale === 'log' ? 0 : style.autoPadY ?? 0, effY.scale === 'log' ? 0 : style.autoClipY ?? 0)
        : undefined;

    layout[layoutAxisKey('xaxis', p)] = buildAxisObj(effX, style.showGridX, matchX, showXTitle, autoX, widthPx - style.marginLeft - style.marginRight, 'x', style.autoPadX !== undefined, categoryXAxes.has(axisRef('x', p)));
    layout[layoutAxisKey('yaxis', p)] = buildAxisObj(effY, style.showGridY, matchY, showYTitle, autoY, heightPx - style.marginTop - style.marginBottom, 'y', style.autoPadY !== undefined);

    // Panel subtitle annotation above subplot
    if (isSubplots && panelCfg?.title) {
      plotlyAnnotations.push({
        text: `<b>${panelCfg.title}</b>`,
        xref: `${axisRef('x', p)} domain`,
        yref: `${axisRef('y', p)} domain`,
        x: 0.5,
        y: 1.03,
        xanchor: 'center',
        yanchor: 'bottom',
        showarrow: false,
        font: { family: style.fontFamily, size: Math.max(11, style.axisTitleFontSize - 1), color: fontColor },
      });
    }
  }

  for (const p of panelsWithHiddenDist) {
    plotlyAnnotations.push({
      text: 'Boxplot/violino oculto: não combina com curvas; use painéis separados',
      xref: `${axisRef('x', p)} domain`,
      yref: `${axisRef('y', p)} domain`,
      x: 0.5,
      y: 0.99,
      yanchor: 'top',
      showarrow: false,
      font: { family: style.fontFamily, size: 12, color: '#BE123C' },
    });
  }

  // Anotações (diferente das linhas) usam log10 em eixo log; undefined = valor impossível na escala
  const annotationCoord = (p: number, axisKey: 'x' | 'y', v: number) =>
    axesOf(p)[axisKey].scale !== 'log' ? v : v > 0 ? Math.log10(v) : undefined;

  // 4. Reference lines
  for (const rl of referenceLines) {
    const targetPanels =
      !isSubplots
        ? [0]
        : rl.panelIndex < 0
          ? Array.from({ length: panelCount }, (_, i) => i)
          : [Math.min(rl.panelIndex, panelCount - 1)];

    for (const p of targetPanels) {
      const xa = axisRef('x', p);
      const ya = axisRef('y', p);
      if (rl.orientation === 'h') {
        shapes.push({
          type: 'line',
          xref: `${xa} domain`,
          yref: ya,
          x0: 0,
          x1: 1,
          y0: rl.value,
          y1: rl.value,
          line: { color: ink(rl.color), width: rl.width, dash: rl.dash },
        });
        const labelY = annotationCoord(p, 'y', rl.value);
        if (rl.label && labelY !== undefined) {
          plotlyAnnotations.push({
            text: rl.label,
            xref: `${xa} domain`,
            yref: ya,
            x: 0.99,
            y: labelY,
            xanchor: 'right',
            yanchor: 'bottom',
            showarrow: false,
            font: { family: style.fontFamily, size: Math.max(10, style.tickFontSize - 1), color: ink(rl.color) },
          });
        }
      } else {
        shapes.push({
          type: 'line',
          xref: xa,
          yref: `${ya} domain`,
          x0: rl.value,
          x1: rl.value,
          y0: 0,
          y1: 1,
          line: { color: ink(rl.color), width: rl.width, dash: rl.dash },
        });
        const labelX = annotationCoord(p, 'x', rl.value);
        if (rl.label && labelX !== undefined) {
          plotlyAnnotations.push({
            text: rl.label,
            xref: xa,
            yref: `${ya} domain`,
            x: labelX,
            y: 0.98,
            xanchor: 'left',
            yanchor: 'top',
            showarrow: false,
            font: { family: style.fontFamily, size: Math.max(10, style.tickFontSize - 1), color: ink(rl.color) },
          });
        }
      }
    }
  }

  // 5. Custom text annotations
  for (const ann of annotations) {
    const p = isSubplots ? Math.min(Math.max(0, ann.panelIndex), panelCount - 1) : 0;
    const ax = annotationCoord(p, 'x', ann.x);
    const ay = annotationCoord(p, 'y', ann.y);
    if (ax === undefined || ay === undefined) continue;
    plotlyAnnotations.push({
      text: ann.text,
      xref: axisRef('x', p),
      yref: axisRef('y', p),
      x: ax,
      y: ay,
      showarrow: false,
      font: { family: style.fontFamily, size: ann.fontSize, color: ink(ann.color) },
    });
  }

  if (shapes.length > 0) layout.shapes = shapes;
  if (plotlyAnnotations.length > 0) layout.annotations = plotlyAnnotations;

  return { data: traces, layout, widthPx, heightPx };
}
