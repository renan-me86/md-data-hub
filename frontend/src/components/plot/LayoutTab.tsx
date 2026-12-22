import React from 'react';
import type { ChartType, PanelOverride, StyleConfig, ThemeName } from '../../types';
import { applyThemeDefaults, defaultPanelOverride } from './palettes';

interface Props {
  style: StyleConfig;
  panels: Record<number, PanelOverride>;
  onChangeStyle: (next: StyleConfig) => void;
  onChangePanel: (index: number, patch: Partial<PanelOverride>) => void;
}

export const LayoutTab: React.FC<Props> = ({ style, panels, onChangeStyle, onChangePanel }) => {
  const patchStyle = (p: Partial<StyleConfig>) => onChangeStyle({ ...style, ...p });
  const panelCount = Math.max(1, style.gridRows * style.gridCols);

  return (
    <div className="space-y-4 text-xs">
      {/* Mode switcher: Overlaid vs Subplots */}
      <div className="space-y-2">
        <div className="font-semibold text-[#0F172A]">Disposição das curvas</div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => patchStyle({ layoutMode: 'overlay' })}
            className={`py-2 px-2.5 rounded-md border font-medium cursor-pointer ${
              style.layoutMode === 'overlay'
                ? 'bg-[#ECFEFF] border-[#0E7490] text-[#0E7490]'
                : 'bg-white border-[#CBD5E1] text-[#334155]'
            }`}
          >
            Curvas sobrepostas
          </button>
          <button
            type="button"
            onClick={() => patchStyle({ layoutMode: 'subplots' })}
            className={`py-2 px-2.5 rounded-md border font-medium cursor-pointer ${
              style.layoutMode === 'subplots'
                ? 'bg-[#ECFEFF] border-[#0E7490] text-[#0E7490]'
                : 'bg-white border-[#CBD5E1] text-[#334155]'
            }`}
          >
            Dividido em painéis
          </button>
        </div>
      </div>

      {/* Subplots configuration */}
      {style.layoutMode === 'subplots' && (
        <div className="bg-slate-50 border border-[#DCE3EB] rounded-md p-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#475569] mb-0.5">Linhas</label>
              <input
                type="number"
                min={1}
                max={4}
                value={style.gridRows}
                onChange={(e) => patchStyle({ gridRows: Math.max(1, Math.min(4, Number(e.target.value) || 1)) })}
                className="w-full px-2 py-1 border border-[#CBD5E1] rounded bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] mb-0.5">Colunas</label>
              <input
                type="number"
                min={1}
                max={4}
                value={style.gridCols}
                onChange={(e) => patchStyle({ gridCols: Math.max(1, Math.min(4, Number(e.target.value) || 1)) })}
                className="w-full px-2 py-1 border border-[#CBD5E1] rounded bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] mb-0.5">Espaço horiz. ({style.hSpacing})</label>
              <input
                type="range"
                min={0.02}
                max={0.25}
                step={0.01}
                value={style.hSpacing}
                onChange={(e) => patchStyle({ hSpacing: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#475569] mb-0.5">Espaço vert. ({style.vSpacing})</label>
              <input
                type="range"
                min={0.04}
                max={0.3}
                step={0.01}
                value={style.vSpacing}
                onChange={(e) => patchStyle({ vSpacing: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 font-medium text-[#0F172A]">
            <input
              type="checkbox"
              checked={style.syncAxes}
              onChange={(e) => patchStyle({ syncAxes: e.target.checked })}
            />
            <span>Sincronizar eixos entre painéis</span>
          </label>

          {style.syncAxes && (
            <div className="flex gap-4 pl-5 text-[11px] text-[#475569]">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={style.sharedX}
                  onChange={(e) => patchStyle({ sharedX: e.target.checked })}
                />
                <span>Eixo X igual</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={style.sharedY}
                  onChange={(e) => patchStyle({ sharedY: e.target.checked })}
                />
                <span>Eixo Y igual</span>
              </label>
            </div>
          )}

          {/* Per-panel controls */}
          <div className="space-y-2 pt-2 border-t border-[#DCE3EB]">
            <div className="text-[11px] font-semibold text-[#334155]">Títulos e ajustes por painel</div>
            {Array.from({ length: panelCount }, (_, idx) => {
              const p = panels[idx] ?? defaultPanelOverride(idx);
              return (
                <div key={idx} className="bg-white border border-[#DCE3EB] rounded p-2 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold text-[#64748B] shrink-0">P{idx + 1}</span>
                    <input
                      type="text"
                      value={p.title}
                      onChange={(e) => onChangePanel(idx, { title: e.target.value })}
                      placeholder={`Título do painel ${idx + 1}`}
                      className="flex-1 px-2 py-1 border border-[#CBD5E1] rounded text-[11px]"
                    />
                  </div>
                  {!style.syncAxes && (
                    <div className="space-y-1.5 pt-1">
                      <label className="flex items-center gap-1.5 text-[11px] text-[#0E7490]">
                        <input
                          type="checkbox"
                          checked={p.independent}
                          onChange={(e) => onChangePanel(idx, { independent: e.target.checked })}
                        />
                        <span>Eixos e tipo independentes</span>
                      </label>
                      {p.independent && (
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <div className="col-span-2">
                            <label className="text-[10px] text-[#64748B]">Tipo do painel</label>
                            <select
                              value={p.chartType}
                              onChange={(e) => onChangePanel(idx, { chartType: e.target.value as ChartType })}
                              className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white"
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
                          <input
                            type="text"
                            value={p.xAxis.label}
                            onChange={(e) => onChangePanel(idx, { xAxis: { ...p.xAxis, label: e.target.value } })}
                            placeholder="Rótulo X"
                            className="px-1.5 py-1 border border-[#CBD5E1] rounded"
                          />
                          <input
                            type="text"
                            value={p.yAxis.label}
                            onChange={(e) => onChangePanel(idx, { yAxis: { ...p.yAxis, label: e.target.value } })}
                            placeholder="Rótulo Y"
                            className="px-1.5 py-1 border border-[#CBD5E1] rounded"
                          />
                          <select
                            value={p.xAxis.scale}
                            onChange={(e) =>
                              onChangePanel(idx, { xAxis: { ...p.xAxis, scale: e.target.value as 'linear' | 'log' } })
                            }
                            className="px-1.5 py-1 border border-[#CBD5E1] rounded bg-white"
                          >
                            <option value="linear">X Linear</option>
                            <option value="log">X Log</option>
                          </select>
                          <select
                            value={p.yAxis.scale}
                            onChange={(e) =>
                              onChangePanel(idx, { yAxis: { ...p.yAxis, scale: e.target.value as 'linear' | 'log' } })
                            }
                            className="px-1.5 py-1 border border-[#CBD5E1] rounded bg-white"
                          >
                            <option value="linear">Y Linear</option>
                            <option value="log">Y Log</option>
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Title & Theme */}
      <div className="space-y-2">
        <div className="font-semibold text-[#0F172A]">Figura e tema</div>
        <div>
          <label className="block text-[11px] text-[#475569] mb-0.5">Título principal</label>
          <input
            type="text"
            value={style.title}
            onChange={(e) => patchStyle({ title: e.target.value })}
            placeholder="ex.: Estabilidade estrutural (RMSD Backbone)"
            className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded bg-white"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#475569] mb-0.5">Subtítulo (opcional)</label>
          <input
            type="text"
            value={style.subtitle}
            onChange={(e) => patchStyle({ subtitle: e.target.value })}
            placeholder="ex.: 3 réplicas a 273 K"
            className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded bg-white"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#475569] mb-1">Tema base</label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'publication', label: 'Publicação' },
                { id: 'minimal', label: 'Minimalista' },
                { id: 'dark', label: 'Escuro' },
              ] as { id: ThemeName; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeStyle(applyThemeDefaults(style, t.id))}
                className={`py-1.5 rounded border text-[11px] font-medium cursor-pointer ${
                  style.theme === t.id
                    ? 'bg-[#ECFEFF] border-[#0E7490] text-[#0E7490]'
                    : 'bg-white border-[#CBD5E1] text-[#334155]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Dimensions & Margins */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#0F172A]">Dimensões</span>
          <select
            value={style.widthUnit}
            onChange={(e) => {
              const unit = e.target.value as 'px' | 'cm';
              if (unit === style.widthUnit) return;
              const factor = unit === 'cm' ? 2.54 / 96 : 96 / 2.54;
              patchStyle({
                widthUnit: unit,
                width: Number((style.width * factor).toFixed(1)),
                height: Number((style.height * factor).toFixed(1)),
              });
            }}
            className="px-2 py-0.5 border border-[#CBD5E1] rounded bg-white text-[11px]"
          >
            <option value="px">Pixels (px)</option>
            <option value="cm">Centímetros (cm)</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] text-[#475569]">Largura ({style.widthUnit})</label>
            <input
              type="number"
              step={style.widthUnit === 'cm' ? 0.5 : 20}
              key={`width-${style.width}-${style.widthUnit}`}
              defaultValue={style.width}
              // aplica ao sair do campo ou no Enter: redesenhar a cada tecla travava e impedia digitar
              onBlur={(e) => Number(e.target.value) > 0 && patchStyle({ width: Number(e.target.value) })}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="w-full px-2 py-1 border border-[#CBD5E1] rounded bg-white mono-data"
            />
          </div>
          <div>
            <label className="text-[11px] text-[#475569]">Altura ({style.widthUnit})</label>
            <input
              type="number"
              step={style.widthUnit === 'cm' ? 0.5 : 20}
              key={`height-${style.height}-${style.widthUnit}`}
              defaultValue={style.height}
              // aplica ao sair do campo ou no Enter: redesenhar a cada tecla travava e impedia digitar
              onBlur={(e) => Number(e.target.value) > 0 && patchStyle({ height: Number(e.target.value) })}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="w-full px-2 py-1 border border-[#CBD5E1] rounded bg-white mono-data"
            />
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              ['marginTop', 'Margem topo'],
              ['marginRight', 'Margem dir.'],
              ['marginBottom', 'Margem base'],
              ['marginLeft', 'Margem esq.'],
            ] as const
          ).map(([k, lbl]) => (
            <div key={k}>
              <label className="text-[10px] text-[#64748B]">{lbl}</label>
              <input
                type="number"
                min={0}
                max={250}
                value={style[k]}
                onChange={(e) => patchStyle({ [k]: Number(e.target.value) || 0 })}
                className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white mono-data"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="flex items-center justify-between border border-[#DCE3EB] rounded px-2 py-1 bg-white">
            <span className="text-[11px]">Fundo da figura</span>
            <input
              type="color"
              value={style.paperBg}
              onChange={(e) => patchStyle({ paperBg: e.target.value })}
              className="w-5 h-5 border-0 bg-transparent cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between border border-[#DCE3EB] rounded px-2 py-1 bg-white">
            <span className="text-[11px]">Fundo do gráfico</span>
            <input
              type="color"
              value={style.plotBg}
              onChange={(e) => patchStyle({ plotBg: e.target.value })}
              className="w-5 h-5 border-0 bg-transparent cursor-pointer"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
