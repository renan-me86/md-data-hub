import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, GitCommitHorizontal, Layers, Plus, Trash2 } from 'lucide-react';
import type {
  ChartType,
  GroupConfig,
  LineDash,
  MarkerSymbol,
  PaletteName,
  PlotQueryResponse,
  SeriesConfig,
  TimeAxisConfig,
} from '../../types';
import { PALETTES, timeAxisToTransform } from './palettes';
import { followsTimeAxis } from './timeFollow';
import { TimeAxisCard } from './TimeAxisCard';

const NumericFactorInput: React.FC<{
  value: number;
  onCommit: (val: number) => void;
}> = ({ value, onCommit }) => {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    const parsed = Number(text);
    if (!Number.isFinite(parsed) || parsed !== value) {
      setText(String(value));
    }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.');
        setText(raw);
        if (raw.trim() !== '' && !raw.endsWith('.') && raw !== '-') {
          const n = Number(raw);
          if (Number.isFinite(n) && n !== 0) {
            onCommit(n);
          }
        }
      }}
      onBlur={() => {
        const n = Number(text);
        if (text.trim() === '' || !Number.isFinite(n) || n === 0) {
          setText(String(value));
        } else {
          onCommit(n);
          setText(String(n));
        }
      }}
      className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded text-[11px] mono-data"
    />
  );
};

interface Props {
  series: SeriesConfig[];
  groups: GroupConfig[];
  palette: PaletteName;
  timeAxis: TimeAxisConfig;
  onChangeTimeAxis: (next: TimeAxisConfig) => void;
  layoutMode: 'overlay' | 'subplots';
  panelCount: number;
  queryData: PlotQueryResponse | null;
  onAddFiles: () => void;
  onConcatAll: () => void;
  onApplyPalette: (palette: PaletteName) => void;
  onUpdateSeries: (id: string, patch: Partial<SeriesConfig>) => void;
  onMoveSeries: (id: string, direction: -1 | 1) => void;
  onRemoveSeries: (id: string) => void;
  onUpdateGroup: (groupId: string, patch: Partial<GroupConfig>) => void;
  onRenameGroup: (seriesId: string, name: string) => void;
}

/** Só aplica o nome ao sair do campo ou no Enter: cada letra criaria um grupo novo, sem configuração. */
const GroupNameInput: React.FC<{ value: string; placeholder: string; onCommit: (name: string) => void }> = ({
  value,
  placeholder,
  onCommit,
}) => {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  return (
    <input
      type="text"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onCommit(draft)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      placeholder={placeholder}
      className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded text-[11px]"
    />
  );
};

export const SeriesTab: React.FC<Props> = ({
  series,
  groups,
  palette,
  timeAxis,
  onChangeTimeAxis,
  layoutMode,
  panelCount,
  queryData,
  onAddFiles,
  onConcatAll,
  onApplyPalette,
  onUpdateSeries,
  onMoveSeries,
  onRemoveSeries,
  onUpdateGroup,
  onRenameGroup,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={onAddFiles}
          className="flex-1 py-2 px-3 bg-[#0E7490] hover:bg-[#155E75] text-white text-xs font-medium rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Adicionar arquivos</span>
        </button>
        {series.length >= 2 && (
          <button
            onClick={onConcatAll}
            className="py-2 px-2.5 border border-[#0E7490] text-[#0E7490] hover:bg-[#ECFEFF] text-xs font-medium rounded-md flex items-center gap-1 shrink-0 cursor-pointer"
            title="Continua todas as curvas em sequência como um único gráfico contínuo"
          >
            <GitCommitHorizontal className="w-3.5 h-3.5" />
            <span>Continuar curva</span>
          </button>
        )}
      </div>

      <TimeAxisCard value={timeAxis} onChange={onChangeTimeAxis} />

      {/* Scientific palette quick apply */}
      <div className="bg-slate-50 border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[#334155]">Paleta de cores</span>
          <select
            value={palette}
            onChange={(e) => onApplyPalette(e.target.value as PaletteName)}
            className="px-2 py-1 text-xs border border-[#CBD5E1] rounded bg-white"
          >
            {(Object.keys(PALETTES) as PaletteName[]).map((p) => (
              <option key={p} value={p}>
                {PALETTES[p].label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-1">
          {PALETTES[palette].colors.map((c) => (
            <span key={c} className="h-3 flex-1 rounded-xs" style={{ backgroundColor: c }} />
          ))}
        </div>
      </div>

      {/* Replica Groups (Mean ± SD OR Continue/Concatenate) */}
      {groups.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
            <Layers className="w-3.5 h-3.5 text-[#0E7490]" />
            <span>Grupos de Réplicas (Média ± DP / Contínua)</span>
          </div>
          {groups.map((grp) => {
            const gRes = queryData?.groups?.[grp.groupId];
            const mode = grp.mode || 'mean_sd';
            return (
              <div key={grp.groupId} className="bg-[#ECFEFF]/50 border border-cyan-200 rounded-md p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 font-semibold text-[#0E7490]">
                    <input
                      type="checkbox"
                      checked={grp.enabled}
                      onChange={(e) => onUpdateGroup(grp.groupId, { enabled: e.target.checked })}
                    />
                    <span>{grp.groupId}</span>
                  </label>
                  <input
                    type="color"
                    value={grp.color}
                    onChange={(e) => onUpdateGroup(grp.groupId, { color: e.target.value })}
                    className="w-6 h-5 cursor-pointer border-0 bg-transparent"
                  />
                </div>
                {grp.enabled && (
                  <>
                    <div className="grid grid-cols-2 gap-1 bg-white p-0.5 rounded border border-cyan-200 text-[11px]">
                      <button
                        type="button"
                        onClick={() => onUpdateGroup(grp.groupId, { mode: 'mean_sd' })}
                        className={`py-1 rounded font-medium cursor-pointer ${
                          mode === 'mean_sd' ? 'bg-[#0E7490] text-white' : 'text-[#334155] hover:bg-slate-50'
                        }`}
                      >
                        Média ± DP
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateGroup(grp.groupId, { mode: 'concat' })}
                        className={`py-1 rounded font-medium cursor-pointer ${
                          mode === 'concat' ? 'bg-[#0E7490] text-white' : 'text-[#334155] hover:bg-slate-50'
                        }`}
                      >
                        Continuar curva
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={grp.label}
                        onChange={(e) => onUpdateGroup(grp.groupId, { label: e.target.value })}
                        placeholder="Rótulo na legenda"
                        className="col-span-2 px-2 py-1 border border-[#CBD5E1] rounded bg-white"
                      />
                      {layoutMode === 'subplots' && (
                        <select
                          value={grp.panelIndex}
                          onChange={(e) => onUpdateGroup(grp.groupId, { panelIndex: Number(e.target.value) })}
                          className="col-span-2 px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                        >
                          {Array.from({ length: panelCount }, (_, i) => (
                            <option key={i} value={i}>
                              Painel {i + 1}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {mode === 'concat' ? (
                      <div className="space-y-1.5 text-[11px] text-[#334155]">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={grp.concatShiftX ?? true}
                            onChange={(e) => onUpdateGroup(grp.groupId, { concatShiftX: e.target.checked })}
                          />
                          <span>Continuar eixo X em sequência (0→100→200...)</span>
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={grp.concatSingleColor ?? true}
                            onChange={(e) => onUpdateGroup(grp.groupId, { concatSingleColor: e.target.checked })}
                          />
                          <span>Curva única (mesma cor)</span>
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={grp.showBoundaries ?? true}
                            onChange={(e) => onUpdateGroup(grp.groupId, { showBoundaries: e.target.checked })}
                          />
                          <span>Mostrar divisórias entre réplicas</span>
                        </label>
                        <label className="block pt-0.5">
                          Espessura ({grp.lineWidth}px)
                          <input
                            type="range"
                            min={1}
                            max={6}
                            step={0.5}
                            value={grp.lineWidth}
                            onChange={(e) => onUpdateGroup(grp.groupId, { lineWidth: Number(e.target.value) })}
                            className="w-full"
                          />
                        </label>
                        <div className="text-[10px] text-[#64748B]">
                          Use as setas ↑ ↓ nas séries abaixo para definir a ordem da continuação.
                        </div>
                      </div>
                    ) : (
                      <>
                        <label className="flex items-center gap-1.5 text-[11px] text-[#334155]">
                          <input
                            type="checkbox"
                            checked={grp.showReplicas}
                            onChange={(e) => onUpdateGroup(grp.groupId, { showReplicas: e.target.checked })}
                          />
                          <span>Exibir réplicas ao fundo</span>
                        </label>
                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <label className="block">
                            Opacidade faixa ({Math.round(grp.bandOpacity * 100)}%)
                            <input
                              type="range"
                              min={0.05}
                              max={0.6}
                              step={0.05}
                              value={grp.bandOpacity}
                              onChange={(e) => onUpdateGroup(grp.groupId, { bandOpacity: Number(e.target.value) })}
                              className="w-full"
                            />
                          </label>
                          <label className="block">
                            Espessura ({grp.lineWidth}px)
                            <input
                              type="range"
                              min={1}
                              max={6}
                              step={0.5}
                              value={grp.lineWidth}
                              onChange={(e) => onUpdateGroup(grp.groupId, { lineWidth: Number(e.target.value) })}
                              className="w-full"
                            />
                          </label>
                        </div>
                        {gRes?.interpolated && (
                          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                            Réplicas com grades X diferentes: interpolação linear aplicada na interseção comum.
                            {gRes.truncated && ' Trechos fora da interseção não entram na média.'}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Individual series cards */}
      <div className="space-y-2.5">
        {series.length === 0 ? (
          <div className="text-xs text-[#64748B] text-center py-6 border border-dashed border-[#CBD5E1] rounded-md">
            Nenhuma série adicionada ainda.
          </div>
        ) : (
          series.map((s, sIdx) => {
            const meta = queryData?.series?.[s.id];
            const cols = meta?.columns || [];
            const blocks = meta?.blocks || [];
            return (
              <div key={s.id} className="bg-white border border-[#DCE3EB] rounded-md p-2.5 space-y-2 text-xs">
                <div className="flex items-center gap-1">
                  <input
                    type="color"
                    value={s.color}
                    onChange={(e) => onUpdateSeries(s.id, { color: e.target.value })}
                    className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent shrink-0"
                  />
                  <input
                    type="text"
                    value={s.name}
                    onChange={(e) => onUpdateSeries(s.id, { name: e.target.value })}
                    className="flex-1 min-w-0 px-2 py-1 font-medium border border-[#CBD5E1] rounded"
                  />
                  {series.length > 1 && (
                    <>
                      <button
                        disabled={sIdx === 0}
                        onClick={() => onMoveSeries(s.id, -1)}
                        className="p-0.5 text-slate-400 hover:text-[#0F172A] disabled:opacity-25 cursor-pointer"
                        title="Mover para cima"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        disabled={sIdx === series.length - 1}
                        onClick={() => onMoveSeries(s.id, 1)}
                        className="p-0.5 text-slate-400 hover:text-[#0F172A] disabled:opacity-25 cursor-pointer"
                        title="Mover para baixo"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => onUpdateSeries(s.id, { visible: !s.visible })}
                    className="p-1 text-slate-500 hover:text-[#0F172A] cursor-pointer"
                    title={s.visible ? 'Ocultar série' : 'Mostrar série'}
                  >
                    {s.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    onClick={() => onRemoveSeries(s.id)}
                    className="p-1 text-slate-400 hover:text-[#BE123C] cursor-pointer"
                    title="Remover série"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-[10px] mono-data text-[#64748B] truncate" title={s.nodePath || s.nodeName}>
                  {s.nodePath || s.nodeName}
                  {meta ? ` (${meta.raw_point_count.toLocaleString('pt-BR')} pts)` : ''}
                </div>

                {/* Block & Columns */}
                <div className="grid grid-cols-2 gap-1.5">
                  {blocks.length > 1 && (
                    <div className="col-span-2">
                      <label className="text-[10px] text-[#64748B]">Bloco .xvg</label>
                      <select
                        value={s.blockIndex}
                        onChange={(e) => onUpdateSeries(s.id, { blockIndex: Number(e.target.value) })}
                        className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                      >
                        {blocks.map((b) => (
                          <option key={b.index} value={b.index}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="text-[10px] text-[#64748B]">Coluna X</label>
                    <select
                      value={s.xCol}
                      onChange={(e) => onUpdateSeries(s.id, { xCol: e.target.value })}
                      className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                    >
                      {cols.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-[#64748B]">Coluna Y</label>
                    <select
                      value={s.yCol}
                      onChange={(e) => onUpdateSeries(s.id, { yCol: e.target.value })}
                      className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                    >
                      {cols.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Chart type, panel, group */}
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="text-[10px] text-[#64748B]">Tipo</label>
                    <select
                      value={s.chartType}
                      onChange={(e) => onUpdateSeries(s.id, { chartType: e.target.value as ChartType })}
                      className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                    >
                      <option value="line">Linha</option>
                      <option value="markers">Linha + Pontos</option>
                      <option value="scatter">Dispersão</option>
                      <option value="area">Área</option>
                      <option value="histogram">Histograma</option>
                      <option value="box">Boxplot</option>
                      <option value="violin">Violino</option>
                    </select>
                  </div>
                  {layoutMode === 'subplots' ? (
                    <div>
                      <label className="text-[10px] text-[#64748B]">Painel</label>
                      <select
                        value={s.panelIndex}
                        onChange={(e) => onUpdateSeries(s.id, { panelIndex: Number(e.target.value) })}
                        className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                      >
                        {Array.from({ length: panelCount }, (_, i) => (
                          <option key={i} value={i}>
                            Painel {i + 1}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="text-[10px] text-[#64748B]">Grupo (média ± DP das réplicas)</label>
                      <GroupNameInput
                        value={s.groupId}
                        onCommit={(name) => onRenameGroup(s.id, name)}
                        placeholder="ex.: 300K"
                      />
                    </div>
                  )}
                </div>

                {layoutMode === 'subplots' && (
                  <div>
                    <label className="text-[10px] text-[#64748B]">Grupo de réplicas (para Média ± DP)</label>
                    <GroupNameInput
                      value={s.groupId}
                      onCommit={(name) => onRenameGroup(s.id, name)}
                      placeholder="ex.: 300K (mesmo nome agrupa réplicas)"
                    />
                  </div>
                )}

                {/* Line style, width, opacity */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className="text-[10px] text-[#64748B]">Estilo da linha</label>
                    <select
                      value={s.lineDash}
                      onChange={(e) => onUpdateSeries(s.id, { lineDash: e.target.value as LineDash })}
                      className="w-full px-1 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                    >
                      <option value="solid">Sólida</option>
                      <option value="dash">Tracejada</option>
                      <option value="dot">Pontilhada</option>
                      <option value="dashdot">Traço-ponto</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-[#64748B]">Espessura da linha</label>
                    <input
                      type="number"
                      min={0.5}
                      max={8}
                      step={0.5}
                      value={s.lineWidth}
                      onChange={(e) => onUpdateSeries(s.id, { lineWidth: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#64748B]">Opacidade</label>
                    <input
                      type="number"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={s.opacity}
                      onChange={(e) => onUpdateSeries(s.id, { opacity: Number(e.target.value) })}
                      className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded text-[11px]"
                    />
                  </div>
                </div>

                {(s.chartType === 'markers' || s.chartType === 'scatter') && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="text-[10px] text-[#64748B]">Marcador</label>
                      <select
                        value={s.markerSymbol}
                        onChange={(e) => onUpdateSeries(s.id, { markerSymbol: e.target.value as MarkerSymbol })}
                        className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                      >
                        <option value="circle">Círculo</option>
                        <option value="square">Quadrado</option>
                        <option value="diamond">Losango</option>
                        <option value="triangle-up">Triângulo</option>
                        <option value="cross">Cruz</option>
                        <option value="x">X</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-[#64748B]">Tam. marcador</label>
                      <input
                        type="number"
                        min={2}
                        max={16}
                        value={s.markerSize}
                        onChange={(e) => onUpdateSeries(s.id, { markerSize: Number(e.target.value) })}
                        className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded text-[11px]"
                      />
                    </div>
                  </div>
                )}

                {s.chartType === 'histogram' && (
                  <div>
                    <label className="text-[10px] text-[#64748B]">Número de bins ({s.histogramBins})</label>
                    <input
                      type="range"
                      min={5}
                      max={120}
                      value={s.histogramBins}
                      onChange={(e) => onUpdateSeries(s.id, { histogramBins: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                )}

                {/* Unit scaling & rolling mean */}
                <details className="pt-1 border-t border-slate-100">
                  <summary className="text-[11px] text-[#0E7490] cursor-pointer select-none">
                    Escala manual (X/Y) e média móvel
                  </summary>
                  <div className="mt-2 space-y-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#334155]">
                      <input
                        type="checkbox"
                        checked={followsTimeAxis(s, queryData?.series?.[s.id]?.x_col, timeAxis)}
                        onChange={(e) =>
                          onUpdateSeries(s.id, {
                            useTimeAxis: e.target.checked,
                            ...(e.target.checked ? timeAxisToTransform(timeAxis) : { xScale: 1, xOffset: 0 }),
                          })
                        }
                      />
                      Converter X pelo cartão Tempo
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="text-[10px] text-[#64748B]">Fator X (manual)</label>
                        <NumericFactorInput
                          value={s.xScale}
                          onCommit={(val) => onUpdateSeries(s.id, { xScale: val, useTimeAxis: false })}
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-[#64748B]">Fator Y (ex.: 0.1 para Å → nm)</label>
                        <NumericFactorInput
                          value={s.yScale}
                          onCommit={(val) => onUpdateSeries(s.id, { yScale: val })}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] text-[#64748B]">
                        Média móvel (janela: {s.rollingWindow} {s.rollingWindow === 1 ? '— desligada' : 'pts'})
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={200}
                        value={s.rollingWindow}
                        onChange={(e) => onUpdateSeries(s.id, { rollingWindow: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                  </div>
                </details>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
