import React, { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import type { BuiltPlotlySpec } from './buildPlotlySpec';

// Assinatura do que o Plotly congela no 1º desenho: definição dos eixos e tipos de traço
// (trocar boxplot -> violino com `react` deixa o violino achatado).
function plotSignature(spec: BuiltPlotlySpec): string {
  const layout = spec.layout;
  const parts: unknown[] = [Array.from(new Set(spec.data.map((t) => t.type)))];
  for (const key of Object.keys(layout).sort()) {
    if (!/^[xy]axis\d*$/.test(key)) continue;
    const ax = layout[key] as Record<string, unknown>;
    parts.push([key, ax.range, ax.autorange, ax.dtick, ax.tickformat, ax.type]);
  }
  return JSON.stringify(parts);
}

interface Props {
  spec: BuiltPlotlySpec;
  hasData: boolean;
}

export const PlotCanvas: React.FC<Props> = ({ spec, hasData }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const axesSigRef = useRef<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!hasData) {
      Plotly.purge(el);
      axesSigRef.current = null;
      return;
    }

    const config = {
      responsive: false,
      displaylogo: false,
      modeBarButtonsToRemove: ['lasso2d', 'select2d', 'toImage'],
    } as Partial<Plotly.Config>;

    // O Plotly guarda a faixa inicial dos eixos só no primeiro desenho e o `react` não a atualiza. Se o eixo
    // mudar (ex.: Frame -> ns), "Reset axes" restauraria a faixa antiga com o passo de ticks novo (milhares de
    // ticks = aba travada). Quando a definição dos eixos ou os tipos de traço mudam, recriamos o gráfico do zero.
    const sig = plotSignature(spec);
    if (axesSigRef.current !== null && axesSigRef.current !== sig) {
      Plotly.purge(el);
      Plotly.newPlot(el, spec.data as Plotly.Data[], spec.layout as Partial<Plotly.Layout>, config);
    } else {
      Plotly.react(el, spec.data as Plotly.Data[], spec.layout as Partial<Plotly.Layout>, config);
    }
    axesSigRef.current = sig;
  }, [spec, hasData]);

  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) Plotly.purge(el);
    };
  }, []);

  if (!hasData) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md bg-white border border-dashed border-[#CBD5E1] rounded-lg p-8">
          <div className="text-sm font-semibold text-[#0F172A]">Nenhum dado selecionado</div>
          <p className="mt-1.5 text-xs text-[#64748B] leading-relaxed">
            Clique em <b>Adicionar arquivos</b> no topo para escolher um ou mais arquivos{' '}
            <span className="mono-data">.dat</span> / <span className="mono-data">.xvg</span> (por exemplo, suas réplicas
            em 300K, 350K e 400K) e ajustar o gráfico em tempo real.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto p-6 flex items-start justify-center bg-[#EEF2F6]">
      <div className="keep-light bg-white border border-[#CBD5E1] shadow-xs rounded-sm overflow-hidden">
        <div ref={containerRef} />
      </div>
    </div>
  );
};
