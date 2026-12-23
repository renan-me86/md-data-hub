import React from 'react';
import type { LineDash, StyleConfig } from '../../types';
import { FONT_FAMILIES } from './palettes';

interface Props {
  style: StyleConfig;
  onChangeStyle: (next: StyleConfig) => void;
}

const SYMBOLS = ['Å', 'nm', 'ns', 'µs', 'K'];

export const AxesTab: React.FC<Props> = ({ style, onChangeStyle }) => {
  const patch = (p: Partial<StyleConfig>) => onChangeStyle({ ...style, ...p });

  const appendSymbol = (axis: 'xAxis' | 'yAxis', sym: string) => {
    patch({ [axis]: { ...style[axis], label: `${style[axis].label}${sym}` } });
  };

  return (
    <div className="space-y-4 text-xs">
      {/* X Axis */}
      <div className="bg-white border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
        <div className="font-semibold text-[#0F172A]">Eixo X</div>
        <input
          type="text"
          value={style.xAxis.label}
          onChange={(e) => patch({ xAxis: { ...style.xAxis, label: e.target.value } })}
          placeholder="ex.: Tempo (ns) ou Resíduo"
          className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded"
        />
        <div className="flex flex-wrap gap-1">
          {SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => appendSymbol('xAxis', sym)}
              className="px-1.5 py-0.5 text-[10px] border border-[#DCE3EB] rounded bg-slate-50 hover:bg-slate-100 cursor-pointer"
            >
              {sym}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <input
            type="text"
            value={style.xAxis.min}
            onChange={(e) => patch({ xAxis: { ...style.xAxis, min: e.target.value } })}
            placeholder="Mín (auto)"
            className="px-2 py-1 border border-[#CBD5E1] rounded mono-data"
          />
          <input
            type="text"
            value={style.xAxis.max}
            onChange={(e) => patch({ xAxis: { ...style.xAxis, max: e.target.value } })}
            placeholder="Máx (auto)"
            className="px-2 py-1 border border-[#CBD5E1] rounded mono-data"
          />
          <input
            type="text"
            value={style.xAxis.dtick}
            onChange={(e) => patch({ xAxis: { ...style.xAxis, dtick: e.target.value } })}
            placeholder="Passo dos ticks (auto)"
            className="px-2 py-1 border border-[#CBD5E1] rounded mono-data"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="text-[10px] text-[#64748B]">
            Margem auto (%)
            <input
              type="number"
              min={0}
              max={25}
              step={0.5}
              value={style.autoPadX ?? ''}
              placeholder="desligada"
              onChange={(e) => patch({ autoPadX: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })}
              className="w-full px-2 py-1 border border-[#CBD5E1] rounded mono-data"
              title="0 = a curva encosta nas bordas do gráfico"
            />
          </label>
        </div>
        <select
          value={style.xAxis.scale}
          onChange={(e) => patch({ xAxis: { ...style.xAxis, scale: e.target.value as 'linear' | 'log' } })}
          className="w-full px-2 py-1 border border-[#CBD5E1] rounded bg-white"
        >
          <option value="linear">Escala linear</option>
          <option value="log">Escala logarítmica</option>
        </select>
      </div>

      {/* Y Axis */}
      <div className="bg-white border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
        <div className="font-semibold text-[#0F172A]">Eixo Y</div>
        <input
          type="text"
          value={style.yAxis.label}
          onChange={(e) => patch({ yAxis: { ...style.yAxis, label: e.target.value } })}
          placeholder="ex.: RMSD (Å)"
          className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded"
        />
        <div className="flex flex-wrap gap-1">
          {SYMBOLS.map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => appendSymbol('yAxis', sym)}
              className="px-1.5 py-0.5 text-[10px] border border-[#DCE3EB] rounded bg-slate-50 hover:bg-slate-100 cursor-pointer"
            >
              {sym}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <input
            type="text"
            value={style.yAxis.min}
            onChange={(e) => patch({ yAxis: { ...style.yAxis, min: e.target.value } })}
            placeholder="Mín (auto)"
            className="px-2 py-1 border border-[#CBD5E1] rounded mono-data"
          />
          <input
            type="text"
            value={style.yAxis.max}
            onChange={(e) => patch({ yAxis: { ...style.yAxis, max: e.target.value } })}
            placeholder="Máx (auto)"
            className="px-2 py-1 border border-[#CBD5E1] rounded mono-data"
          />
          <input
            type="text"
            value={style.yAxis.dtick}
            onChange={(e) => patch({ yAxis: { ...style.yAxis, dtick: e.target.value } })}
            placeholder="Passo dos ticks (auto)"
            className="px-2 py-1 border border-[#CBD5E1] rounded mono-data"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="text-[10px] text-[#64748B]">
            Margem auto (%)
            <input
              type="number"
              min={0}
              max={25}
              step={0.5}
              value={style.autoPadY ?? ''}
              placeholder="desligada"
              onChange={(e) => patch({ autoPadY: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })}
              className="w-full px-2 py-1 border border-[#CBD5E1] rounded mono-data"
              title="0 = a curva encosta nas bordas do gráfico"
            />
          </label>
          <label className="text-[10px] text-[#64748B]">
            Cortar picos (%)
            <input
              type="number"
              min={0}
              max={10}
              step={0.1}
              value={style.autoClipY ?? 0}
              onChange={(e) => patch({ autoClipY: Math.min(10, Math.max(0, Number(e.target.value) || 0)) })}
              className="w-full px-2 py-1 border border-[#CBD5E1] rounded mono-data"
              title="Ignora esse % de pontos em cada ponta ao calcular o limite automático do eixo Y (picos isolados ficam cortados)"
            />
          </label>
        </div>
        <select
          value={style.yAxis.scale}
          onChange={(e) => patch({ yAxis: { ...style.yAxis, scale: e.target.value as 'linear' | 'log' } })}
          className="w-full px-2 py-1 border border-[#CBD5E1] rounded bg-white"
        >
          <option value="linear">Escala linear</option>
          <option value="log">Escala logarítmica</option>
        </select>
      </div>

      {/* Typography */}
      <div className="bg-white border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
        <div className="font-semibold text-[#0F172A]">Tipografia</div>
        <select
          value={style.fontFamily}
          onChange={(e) => patch({ fontFamily: e.target.value })}
          className="w-full px-2 py-1.5 border border-[#CBD5E1] rounded bg-white"
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-3 gap-1.5">
          <div>
            <label className="text-[10px] text-[#64748B]">Título</label>
            <input
              type="number"
              min={8}
              max={36}
              value={style.titleFontSize}
              onChange={(e) => patch({ titleFontSize: Number(e.target.value) || 16 })}
              className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded mono-data"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Eixos</label>
            <input
              type="number"
              min={8}
              max={28}
              value={style.axisTitleFontSize}
              onChange={(e) => patch({ axisTitleFontSize: Number(e.target.value) || 14 })}
              className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded mono-data"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Ticks</label>
            <input
              type="number"
              min={8}
              max={24}
              value={style.tickFontSize}
              onChange={(e) => patch({ tickFontSize: Number(e.target.value) || 12 })}
              className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded mono-data"
            />
          </div>
        </div>
      </div>

      {/* Spines, ticks, grid */}
      <div className="bg-white border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
        <div className="font-semibold text-[#0F172A]">Moldura, ticks e grade</div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-[#64748B]">Direção dos ticks</label>
            <select
              value={style.ticksDirection}
              onChange={(e) => patch({ ticksDirection: e.target.value as 'inside' | 'outside' | '' })}
              className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded bg-white"
            >
              <option value="inside">Internos</option>
              <option value="outside">Externos</option>
              <option value="">Sem ticks</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] text-[#64748B]">Espessura da moldura</label>
            <input
              type="number"
              min={0.5}
              max={4}
              step={0.5}
              value={style.spineWidth}
              onChange={(e) => patch({ spineWidth: Number(e.target.value) || 1 })}
              className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded mono-data"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={style.mirrorSpines}
              onChange={(e) => patch({ mirrorSpines: e.target.checked })}
            />
            <span>Caixa fechada (4 lados)</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={style.showMinorGrid}
              onChange={(e) => patch({ showMinorGrid: e.target.checked })}
            />
            <span>Grade secundária (entre ticks)</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={style.showGridX}
              onChange={(e) => patch({ showGridX: e.target.checked })}
            />
            <span>Grade vertical (X)</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={style.showGridY}
              onChange={(e) => patch({ showGridY: e.target.checked })}
            />
            <span>Grade horizontal (Y)</span>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="flex items-center justify-between border border-[#DCE3EB] rounded px-2 py-1">
            <span className="text-[11px]">Cor grade</span>
            <input
              type="color"
              value={style.gridColor}
              onChange={(e) => patch({ gridColor: e.target.value })}
              className="w-5 h-5 border-0 bg-transparent cursor-pointer"
            />
          </label>
          <select
            value={style.gridDash}
            onChange={(e) => patch({ gridDash: e.target.value as LineDash })}
            className="px-2 py-1 border border-[#CBD5E1] rounded bg-white text-[11px]"
          >
            <option value="solid">Grade: contínua</option>
            <option value="dot">Grade: pontilhada</option>
            <option value="dash">Grade: tracejada</option>
          </select>
        </div>
      </div>
    </div>
  );
};
