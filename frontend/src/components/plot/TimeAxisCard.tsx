import React, { useEffect, useState } from 'react';
import type { TimeAxisConfig, TimeUnit } from '../../types';
import { TIME_UNITS, timeAxisToTransform } from './palettes';
import { parseMdTiming, type MdTimingResult } from './mdinParser';

const NumInput: React.FC<{ value: number; onCommit: (v: number) => void; allowZero?: boolean; disabled?: boolean }> = ({
  value,
  onCommit,
  allowZero = false,
  disabled,
}) => {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const valid = (n: number) => Number.isFinite(n) && (allowZero || n > 0);
  return (
    <input
      type="text"
      inputMode="decimal"
      disabled={disabled}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.');
        setText(raw);
        const n = Number(raw);
        if (raw.trim() !== '' && !raw.endsWith('.') && raw !== '-' && valid(n)) onCommit(n);
      }}
      onBlur={() => {
        const n = Number(text);
        if (text.trim() === '' || !valid(n)) setText(String(value));
        else {
          onCommit(n);
          setText(String(n));
        }
      }}
      className="w-full px-1.5 py-1 border border-[#CBD5E1] rounded text-[11px] mono-data disabled:opacity-50"
    />
  );
};

interface Props {
  value: TimeAxisConfig;
  onChange: (next: TimeAxisConfig) => void;
}

export const TimeAxisCard: React.FC<Props> = ({ value, onChange }) => {
  const isFrame = value.displayUnit === 'frame';
  const { xScale, xOffset } = timeAxisToTransform(value);
  const set = (patch: Partial<TimeAxisConfig>) => onChange({ ...value, ...patch });
  const [mdInfo, setMdInfo] = useState<MdTimingResult | null>(null);
  const [mdError, setMdError] = useState<string | null>(null);

  const handleMdFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const r = parseMdTiming(await file.text());
      setMdInfo(r);
      setMdError(null);
      // dt calculado em ps; se o eixo estava em "Frame", passa para ns
      onChange({
        ...value,
        dt: Number(r.frameDtPs.toPrecision(10)),
        dtUnit: 'ps',
        displayUnit: value.displayUnit === 'frame' ? 'ns' : value.displayUnit,
      });
    } catch (err) {
      setMdInfo(null);
      setMdError(err instanceof Error ? err.message : 'Não foi possível ler o arquivo.');
    }
  };

  return (
    <div className="bg-slate-50 border border-[#DCE3EB] rounded-md p-2.5 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#334155]">Tempo do eixo X</span>
        <select
          value={value.displayUnit}
          onChange={(e) => set({ displayUnit: e.target.value as TimeAxisConfig['displayUnit'] })}
          className="px-2 py-1 text-xs border border-[#CBD5E1] rounded bg-white"
          title="Unidade mostrada no eixo X (Frame mantém o índice bruto)"
        >
          <option value="frame">Frame (sem conversão)</option>
          {TIME_UNITS.map((u) => (
            <option key={u.value} value={u.value}>
              Tempo em {u.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="text-[10px] text-[#64748B]">Tempo entre frames (dt)</label>
          <div className="flex gap-1">
            <NumInput value={value.dt} onCommit={(dt) => set({ dt })} disabled={isFrame} />
            <select
              value={value.dtUnit}
              disabled={isFrame}
              onChange={(e) => set({ dtUnit: e.target.value as TimeUnit })}
              className="px-1 py-1 text-[11px] border border-[#CBD5E1] rounded bg-white disabled:opacity-50"
            >
              {TIME_UNITS.map((u) => (
                <option key={u.value} value={u.value}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="text-[10px] text-[#64748B]">Deslocamento{isFrame ? '' : ` (${TIME_UNITS.find((u) => u.value === value.displayUnit)?.label})`}</label>
          <NumInput value={value.offset} onCommit={(offset) => set({ offset })} allowZero />
        </div>
      </div>

      <div className="space-y-1">
        <label className="block text-[10px] text-[#64748B]">
          Calcular dt a partir do .in (Amber) ou .mdp (GROMACS)
        </label>
        <input
          type="file"
          accept=".in,.mdin,.mdp,.txt"
          onChange={(e) => {
            void handleMdFile(e.target.files?.[0]);
            e.target.value = '';
          }}
          className="block w-full text-[11px] file:mr-2 file:py-1 file:px-2 file:border file:border-[#0E7490] file:rounded file:bg-white file:text-[#0E7490] file:text-[11px] file:cursor-pointer"
        />
        {mdInfo && (
          <p className="text-[10px] text-[#0F766E] leading-snug">
            {mdInfo.engine === 'amber' ? 'Amber' : 'GROMACS'}: dt {mdInfo.stepPs} ps × {mdInfo.writeEvery} ={' '}
            <b>{Number(mdInfo.frameDtPs.toPrecision(6))} ps/frame</b>
            {mdInfo.frames !== undefined &&
              ` · ${mdInfo.frames} frames · ${Number((mdInfo.durationNs ?? 0).toPrecision(6))} ns por arquivo`}
          </p>
        )}
        {mdError && <p className="text-[10px] text-[#B91C1C] leading-snug">{mdError}</p>}
      </div>

      <label className={`flex items-center gap-1.5 text-[11px] text-[#334155] ${isFrame ? 'opacity-50' : ''}`}>
        <input
          type="checkbox"
          disabled={isFrame}
          checked={value.zeroFirst}
          onChange={(e) => set({ zeroFirst: e.target.checked })}
        />
        Frame 1 em t = 0
      </label>

      <p className="text-[10px] text-[#64748B] leading-snug">
        x = frame × {Number(xScale.toPrecision(6))} {xOffset >= 0 ? '+' : '−'} {Number(Math.abs(xOffset).toPrecision(6))}
        (vale para todas as séries)
      </p>
    </div>
  );
};
