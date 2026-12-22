import type { PlotStudioConfig } from '../../types';

/** Pedido de dados ao backend (só o que transforma dados; nada cosmético). */
export function buildQueryPayload(config: PlotStudioConfig, missingNodeIds: number[]) {
  const validSeries = config.series.filter((s) => !missingNodeIds.includes(s.nodeId));
  return {
    mode: 'preview' as const,
    series: validSeries.map((s) => {
      const panelCfg = config.panels[s.panelIndex];
      const effType =
        config.style.layoutMode === 'subplots' && !config.style.syncAxes && panelCfg?.independent
          ? panelCfg.chartType
          : s.chartType;
      return {
        series_id: s.id,
        node_id: s.nodeId,
        block_index: s.blockIndex,
        x_col: s.xCol || undefined,
        y_col: s.yCol || undefined,
        x_scale: s.xScale,
        x_offset: s.xOffset,
        y_scale: s.yScale,
        y_offset: s.yOffset,
        rolling_window: s.rollingWindow,
        chart_type: effType,
        histogram_bins: s.histogramBins,
        // Série oculta não pode entrar na média ± DP nem na curva contínua
        group_id: s.visible ? s.groupId.trim() || null : null,
      };
    }),
    groups: config.groups
      .filter((g) => g.enabled)
      .map((g) => ({
        group_id: g.groupId,
        enabled: true,
        mode: g.mode || 'mean_sd',
        concat_shift_x: g.concatShiftX ?? true,
      })),
  };
}
