import type { PlotStudioConfig, StyleConfig } from '../../types';

/** Campos que o próprio app preenche depois de consultar os dados; não contam como edição. */
const AUTO_FIELDS = new Set(['xCol', 'yCol', 'useTimeAxis']);

export function configFingerprint(config: PlotStudioConfig): string {
  return JSON.stringify(config, (key, value) => (AUTO_FIELDS.has(key) ? undefined : value));
}

/** Um "estilo" é só aparência: título, rótulos e limites pertencem à figura, não ao estilo. */
export function presetStyle(style: Partial<StyleConfig>): Partial<StyleConfig> {
  const { title, subtitle, xAxis, yAxis, ...appearance } = style;
  void [title, subtitle, xAxis, yAxis];
  return appearance;
}

/** Muda o grupo de uma série; renomear o único membro leva junto a configuração do grupo. */
export function renameSeriesGroup(config: PlotStudioConfig, seriesId: string, rawName: string): PlotStudioConfig {
  const target = config.series.find((s) => s.id === seriesId);
  const name = rawName.trim();
  if (!target) return config;
  const old = target.groupId.trim();
  if (name === old) return config;
  const series = config.series.map((s) => (s.id === seriesId ? { ...s, groupId: name } : s));
  const soleMember = config.series.filter((s) => s.groupId.trim() === old).length === 1;
  const nameTaken = config.groups.some((g) => g.groupId === name);
  const groups =
    old && name && soleMember && !nameTaken
      ? config.groups.map((g) =>
          g.groupId === old
            ? { ...g, groupId: name, label: g.label === `${old} (Média ± DP)` ? `${name} (Média ± DP)` : g.label }
            : g
        )
      : config.groups;
  return { ...config, series, groups };
}
