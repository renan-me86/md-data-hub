import type { SeriesConfig, TimeAxisConfig } from '../../types';
import { timeAxisToTransform } from './palettes';

/** O cartão Tempo converte frames em tempo; X em resíduo, átomo ou tempo já pronto não deve ser convertido. */
export function isFrameColumn(xCol: string | undefined): boolean {
  if (!xCol) return true;
  return /^#?\s*frame/i.test(xCol) || /^col 1$/i.test(xCol);
}

/**
 * A série acompanha o cartão Tempo? A escolha explícita (`useTimeAxis`) vence. Sem ela (projetos antigos),
 * acompanha só se o X for frame e a escala salva ainda for a do cartão (Fator X manual é preservado).
 */
export function followsTimeAxis(s: SeriesConfig, xCol: string | undefined, time: TimeAxisConfig): boolean {
  if (s.useTimeAxis !== undefined) return s.useTimeAxis;
  const t = timeAxisToTransform(time);
  return isFrameColumn(xCol || s.xCol) && s.xScale === t.xScale && s.xOffset === t.xOffset;
}
