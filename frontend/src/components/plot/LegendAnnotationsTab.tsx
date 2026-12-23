import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { LineDash, ReferenceLine, StyleConfig, TextAnnotation } from '../../types';

interface Props {
  style: StyleConfig;
  referenceLines: ReferenceLine[];
  annotations: TextAnnotation[];
  panelCount: number;
  onChangeStyle: (next: StyleConfig) => void;
  onChangeReferenceLines: (next: ReferenceLine[]) => void;
  onChangeAnnotations: (next: TextAnnotation[]) => void;
}

export const LegendAnnotationsTab: React.FC<Props> = ({
  style,
  referenceLines,
  annotations,
  panelCount,
  onChangeStyle,
  onChangeReferenceLines,
  onChangeAnnotations,
}) => {
  const patch = (p: Partial<StyleConfig>) => onChangeStyle({ ...style, ...p });

  const addRefLine = () => {
    onChangeReferenceLines([
      ...referenceLines,
      {
        id: `rl_${Date.now()}`,
        orientation: 'h',
        value: 2.0,
        color: '#BE123C',
        dash: 'dash',
        width: 1.5,
        label: 'Limiar',
        panelIndex: -1,
      },
    ]);
  };

  const addAnnotation = () => {
    onChangeAnnotations([
      ...annotations,
      {
        id: `ann_${Date.now()}`,
        x: 0,
        y: 0,
        text: 'Anotação',
        color: '#0F172A',
        fontSize: 12,
        panelIndex: 0,
      },
    ]);
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Legend */}
      <div className="bg-white border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#0F172A]">Legenda</span>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={style.showLegend}
              onChange={(e) => patch({ showLegend: e.target.checked })}
            />
            <span>Exibir</span>
          </label>
        </div>

        {style.showLegend && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#64748B]">Posição</label>
                <select
                  value={style.legendPosition}
                  onChange={(e) => patch({ legendPosition: e.target.value as StyleConfig['legendPosition'] })}
                  className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white"
                >
                  <option value="right">Fora (direita)</option>
                  <option value="top">Fora (topo)</option>
                  <option value="bottom">Fora (base)</option>
                  <option value="inside-tr">Dentro (sup. dir.)</option>
                  <option value="inside-tl">Dentro (sup. esq.)</option>
                  <option value="inside-br">Dentro (inf. dir.)</option>
                  <option value="inside-bl">Dentro (inf. esq.)</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-[#64748B]">Tamanho fonte</label>
                <input
                  type="number"
                  min={8}
                  max={24}
                  value={style.legendFontSize}
                  onChange={(e) => patch({ legendFontSize: Number(e.target.value) || 12 })}
                  className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded mono-data"
                />
              </div>
            </div>
            <label className="flex items-center gap-1.5 text-[11px]">
              <input
                type="checkbox"
                checked={style.legendBorder}
                onChange={(e) => patch({ legendBorder: e.target.checked })}
              />
              <span>Moldura na legenda</span>
            </label>
          </>
        )}
      </div>

      {/* Reference lines */}
      <div className="bg-white border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#0F172A]">Linhas de referência</span>
          <button
            type="button"
            onClick={addRefLine}
            className="px-2 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 rounded flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Adicionar</span>
          </button>
        </div>

        {referenceLines.length === 0 ? (
          <div className="text-[11px] text-[#64748B]">Nenhuma linha de referência.</div>
        ) : (
          referenceLines.map((rl) => (
            <div key={rl.id} className="border border-[#DCE3EB] rounded p-2 space-y-1.5 bg-slate-50">
              <div className="flex items-center gap-1.5">
                <select
                  value={rl.orientation}
                  onChange={(e) =>
                    onChangeReferenceLines(
                      referenceLines.map((x) =>
                        x.id === rl.id ? { ...x, orientation: e.target.value as 'h' | 'v' } : x
                      )
                    )
                  }
                  className="px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                >
                  <option value="h">Horiz. (Y=)</option>
                  <option value="v">Vert. (X=)</option>
                </select>
                <input
                  type="number"
                  step="any"
                  value={rl.value}
                  onChange={(e) =>
                    onChangeReferenceLines(
                      referenceLines.map((x) => (x.id === rl.id ? { ...x, value: Number(e.target.value) } : x))
                    )
                  }
                  className="w-20 px-1.5 py-1 border border-[#CBD5E1] rounded bg-white mono-data"
                />
                <input
                  type="color"
                  value={rl.color}
                  onChange={(e) =>
                    onChangeReferenceLines(
                      referenceLines.map((x) => (x.id === rl.id ? { ...x, color: e.target.value } : x))
                    )
                  }
                  className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                />
                <button aria-label="Remover linha de referência"
                  type="button"
                  onClick={() => onChangeReferenceLines(referenceLines.filter((x) => x.id !== rl.id))}
                  className="ml-auto text-slate-400 hover:text-[#BE123C] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={rl.label}
                  onChange={(e) =>
                    onChangeReferenceLines(
                      referenceLines.map((x) => (x.id === rl.id ? { ...x, label: e.target.value } : x))
                    )
                  }
                  placeholder="Rótulo opcional"
                  className="px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                />
                <select
                  value={rl.dash}
                  onChange={(e) =>
                    onChangeReferenceLines(
                      referenceLines.map((x) => (x.id === rl.id ? { ...x, dash: e.target.value as LineDash } : x))
                    )
                  }
                  className="px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                >
                  <option value="dash">Tracejada</option>
                  <option value="dot">Pontilhada</option>
                  <option value="solid">Sólida</option>
                </select>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Text annotations */}
      <div className="bg-white border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[#0F172A]">Anotações de texto</span>
          <button
            type="button"
            onClick={addAnnotation}
            className="px-2 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 rounded flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Adicionar</span>
          </button>
        </div>

        {annotations.map((ann) => (
          <div key={ann.id} className="border border-[#DCE3EB] rounded p-2 space-y-1.5 bg-slate-50">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={ann.text}
                onChange={(e) =>
                  onChangeAnnotations(annotations.map((x) => (x.id === ann.id ? { ...x, text: e.target.value } : x)))
                }
                className="flex-1 px-1.5 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
              />
              <input
                type="color"
                value={ann.color}
                onChange={(e) =>
                  onChangeAnnotations(annotations.map((x) => (x.id === ann.id ? { ...x, color: e.target.value } : x)))
                }
                className="w-5 h-5 border-0 bg-transparent cursor-pointer"
              />
              <button aria-label="Remover anotação"
                type="button"
                onClick={() => onChangeAnnotations(annotations.filter((x) => x.id !== ann.id))}
                className="text-slate-400 hover:text-[#BE123C] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                step="any"
                value={ann.x}
                onChange={(e) =>
                  onChangeAnnotations(
                    annotations.map((x) => (x.id === ann.id ? { ...x, x: Number(e.target.value) } : x))
                  )
                }
                placeholder="X"
                className="px-1.5 py-1 border border-[#CBD5E1] rounded bg-white mono-data"
              />
              <input
                type="number"
                step="any"
                value={ann.y}
                onChange={(e) =>
                  onChangeAnnotations(
                    annotations.map((x) => (x.id === ann.id ? { ...x, y: Number(e.target.value) } : x))
                  )
                }
                placeholder="Y"
                className="px-1.5 py-1 border border-[#CBD5E1] rounded bg-white mono-data"
              />
              {panelCount > 1 ? (
                <select
                  value={ann.panelIndex}
                  onChange={(e) =>
                    onChangeAnnotations(
                      annotations.map((x) => (x.id === ann.id ? { ...x, panelIndex: Number(e.target.value) } : x))
                    )
                  }
                  className="px-1 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
                >
                  {Array.from({ length: panelCount }, (_, i) => (
                    <option key={i} value={i}>
                      P{i + 1}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={8}
                  max={28}
                  value={ann.fontSize}
                  onChange={(e) =>
                    onChangeAnnotations(
                      annotations.map((x) => (x.id === ann.id ? { ...x, fontSize: Number(e.target.value) || 12 } : x))
                    )
                  }
                  className="px-1.5 py-1 border border-[#CBD5E1] rounded bg-white mono-data"
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
