import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bookmark,
  Download,
  FolderOpen,
  Palette,
  RefreshCw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type {
  GroupConfig,
  NodeItem,
  PaletteName,
  PanelOverride,
  PlotPresetItem,
  PlotProjectDetail,
  PlotQueryResponse,
  PlotStudioConfig,
  SeriesConfig,
  StyleConfig,
  TimeAxisConfig,
  WorkspaceItem,
} from '../types';
import { FilePickerModal } from '../components/FilePickerModal';
import { PlotCanvas } from '../components/plot/PlotCanvas';
import { SeriesTab } from '../components/plot/SeriesTab';
import { LayoutTab } from '../components/plot/LayoutTab';
import { AxesTab } from '../components/plot/AxesTab';
import { LegendAnnotationsTab } from '../components/plot/LegendAnnotationsTab';
import { buildPlotlySpec } from '../components/plot/buildPlotlySpec';
import { exportFigurePdf, exportFigurePng, exportFigureSvg } from '../components/plot/exportPlot';
import {
  createInitialStudioConfig,
  DEFAULT_TIME_AXIS,
  defaultPanelOverride,
  PALETTES,
  timeAxisLabel,
  timeAxisToTransform,
} from '../components/plot/palettes';

type InspectorTab = 'series' | 'layout' | 'axes' | 'legend';

export const PlotStudioPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [config, setConfig] = useState<PlotStudioConfig>(() => createInitialStudioConfig());
  const [queryData, setQueryData] = useState<PlotQueryResponse | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>('series');
  const [querying, setQuerying] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [pngDpi, setPngDpi] = useState<150 | 300 | 600>(300);

  // Project & preset state
  const [currentProject, setCurrentProject] = useState<PlotProjectDetail | null>(null);
  const [missingNodeIds, setMissingNodeIds] = useState<number[]>([]);
  const [replacingNodeId, setReplacingNodeId] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [presets, setPresets] = useState<PlotPresetItem[]>([]);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetShared, setNewPresetShared] = useState(false);

  const [saveProjectOpen, setSaveProjectOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projWsId, setProjWsId] = useState<number | ''>('');

  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadedParamRef = useRef<string>('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    api.listPresets().then(setPresets).catch(() => {});
    api.listWorkspaces().then((list) => {
      setWorkspaces(list);
      const editable = list.find((w) => w.my_role === 'owner' || w.my_role === 'editor');
      if (editable) setProjWsId(editable.id);
    }).catch(() => {});
  }, []);

  const addNodesToConfig = useCallback((nodes: NodeItem[]) => {
    setConfig((prev) => {
      const timeTransform = timeAxisToTransform(prev.timeAxis ?? DEFAULT_TIME_AXIS);
      const paletteColors = PALETTES[prev.style.palette].colors;
      const newSeries: SeriesConfig[] = nodes.map((n, idx) => {
        const color = paletteColors[(prev.series.length + idx) % paletteColors.length];
        const stem = n.name.replace(/\.[^.]+$/, '');
        // Try to infer a helpful group name from folder path (e.g. 300K/rep1/rmsd.dat -> 300K)
        const parts = (n.path || '').split('/');
        const inferredName = parts.length >= 2 ? `${parts[parts.length - 2]} / ${stem}` : stem;
        return {
          id: `s_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          nodeId: n.id,
          nodeName: n.name,
          nodePath: n.path,
          blockIndex: 0,
          name: inferredName,
          xCol: '',
          yCol: '',
          xScale: timeTransform.xScale,
          xOffset: timeTransform.xOffset,
          yScale: 1,
          yOffset: 0,
          rollingWindow: 1,
          chartType: 'line',
          histogramBins: 30,
          panelIndex: 0,
          groupId: '',
          visible: true,
          color,
          lineWidth: 2,
          lineDash: 'solid',
          opacity: 1,
          markerSymbol: 'circle',
          markerSize: 5,
        };
      });
      return { ...prev, series: [...prev.series, ...newSeries] };
    });
  }, []);

  // Load initial URL params (?project=ID or ?nodes=1,2,3)
  useEffect(() => {
    const projectParam = searchParams.get('project');
    const nodesParam = searchParams.get('nodes');
    const sig = `${projectParam || ''}|${nodesParam || ''}`;
    if (!sig || sig === '|' || sig === loadedParamRef.current) return;
    loadedParamRef.current = sig;

    if (projectParam) {
      api
        .getProject(Number(projectParam))
        .then((proj) => {
          setCurrentProject(proj);
          setConfig(proj.config);
          setMissingNodeIds(proj.missing_node_ids);
          setProjName(proj.name);
          setProjDesc(proj.description);
          if (proj.my_role !== 'viewer') {
            setProjWsId(proj.workspace_id);
          }
        })
        .catch((err) => setError(err instanceof ApiError ? err.message : 'Erro ao carregar projeto'));
      return;
    }

    if (nodesParam) {
      const ids = nodesParam
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (ids.length === 0) return;

      Promise.all(
        ids.map((id) =>
          api
            .getTableStats(id)
            .then(
              (st): NodeItem => ({
                id: st.node_id,
                workspace_id: st.workspace_id,
                parent_id: null,
                name: st.name,
                node_type: 'file',
                size_bytes: 0,
                mime_type: null,
                is_tabular: true,
                path: st.name,
                created_at: '',
                updated_at: '',
              })
            )
            .catch(() => null)
        )
      ).then((resolved) => {
        const valid = resolved.filter((x): x is NodeItem => x !== null);
        if (valid.length > 0) addNodesToConfig(valid);
      });
    }
  }, [searchParams, addNodesToConfig]);

  // Keep groups array synced with distinct non-empty groupIds in series
  useEffect(() => {
    const distinctIds = Array.from(
      new Set(config.series.map((s) => s.groupId.trim()).filter((g) => g.length > 0))
    );
    setConfig((prev) => {
      const existingById = new Map(prev.groups.map((g) => [g.groupId, g]));
      const colors = PALETTES[prev.style.palette].colors;
      let changed = distinctIds.length !== prev.groups.length;
      const nextGroups: GroupConfig[] = distinctIds.map((gid, i) => {
        const existing = existingById.get(gid);
        if (existing) return existing;
        changed = true;
        const firstSeries = prev.series.find((s) => s.groupId.trim() === gid);
        return {
          groupId: gid,
          label: `${gid} (Média ± DP)`,
          enabled: true,
          mode: 'mean_sd',
          concatShiftX: true,
          concatSingleColor: true,
          showBoundaries: true,
          showReplicas: true,
          replicaOpacity: 0.25,
          bandOpacity: 0.22,
          color: firstSeries?.color || colors[i % colors.length],
          lineWidth: 2.5,
          lineDash: 'solid',
          panelIndex: firstSeries?.panelIndex || 0,
        };
      });
      return changed ? { ...prev, groups: nextGroups } : prev;
    });
  }, [config.series]);

  // Build deterministic backend query fingerprint (excludes purely cosmetic properties -> 0 ms cosmetic updates!)
  const dataQueryPayload = useMemo(() => {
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
          group_id: s.groupId.trim() || null,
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
  }, [
    config.series,
    config.groups,
    config.panels,
    config.style.layoutMode,
    config.style.syncAxes,
    missingNodeIds,
  ]);

  const dataQueryKey = useMemo(() => JSON.stringify(dataQueryPayload), [dataQueryPayload]);

  useEffect(() => {
    if (dataQueryPayload.series.length === 0) {
      setQueryData(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setQuerying(true);
      setError(null);
      try {
        const res = await api.queryPlot(dataQueryPayload);
        if (cancelled) return;
        setQueryData(res);
        // Backfill auto-detected xCol/yCol into series config once
        setConfig((prev) => {
          let dirty = false;
          const nextSeries = prev.series.map((s) => {
            const meta = res.series[s.id];
            if (!meta) return s;
            if (!s.xCol || !s.yCol) {
              dirty = true;
              return { ...s, xCol: s.xCol || meta.x_col, yCol: s.yCol || meta.y_col };
            }
            return s;
          });
          return dirty ? { ...prev, series: nextSeries } : prev;
        });
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Erro ao consultar dados dos arquivos');
      } finally {
        if (!cancelled) setQuerying(false);
      }
    }, 60);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [dataQueryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Zero-latency in-memory Plotly spec rebuild on ANY cosmetic change!
  const spec = useMemo(() => buildPlotlySpec(config, queryData), [config, queryData]);

  const applyQuickTemplate = (tpl: 'rmsd' | 'rmsf' | 'box') => {
    setConfig((prev) => {
      if (tpl === 'rmsd') {
        return {
          ...prev,
          style: {
            ...prev.style,
            title: prev.style.title || 'RMSD ao longo da trajetória',
            xAxis: { ...prev.style.xAxis, label: timeAxisLabel(prev.timeAxis ?? DEFAULT_TIME_AXIS, prev.style.theme === 'publication') },
            yAxis: { ...prev.style.yAxis, label: 'RMSD (Å)' },
          },
          series: prev.series.map((s) => ({ ...s, chartType: 'line' })),
        };
      }
      if (tpl === 'rmsf') {
        return {
          ...prev,
          style: {
            ...prev.style,
            title: prev.style.title || 'RMSF por Resíduo',
            xAxis: { ...prev.style.xAxis, label: 'Resíduo' },
            yAxis: { ...prev.style.yAxis, label: 'RMSF (Å)' },
          },
          series: prev.series.map((s) => ({ ...s, chartType: 'line' })),
        };
      }
      return {
        ...prev,
        style: {
          ...prev.style,
          title: prev.style.title || 'Distribuição Comparativa',
          xAxis: { ...prev.style.xAxis, label: 'Condição' },
          yAxis: { ...prev.style.yAxis, label: 'RMSD (Å)' },
        },
        series: prev.series.map((s) => ({ ...s, chartType: 'box' })),
      };
    });
  };

  // Parâmetros de tempo -> x_scale/x_offset de todas as séries + rótulo do eixo X
  const handleChangeTimeAxis = (next: TimeAxisConfig) => {
    const { xScale, xOffset } = timeAxisToTransform(next);
    setConfig((prev) => ({
      ...prev,
      timeAxis: next,
      series: prev.series.map((s) => ({ ...s, xScale, xOffset })),
      style: {
        ...prev.style,
        xAxis: { ...prev.style.xAxis, label: timeAxisLabel(next, prev.style.theme === 'publication') },
      },
    }));
  };

  const handleApplyPalette = (palette: PaletteName) => {
    const colors = PALETTES[palette].colors;
    setConfig((prev) => ({
      ...prev,
      style: { ...prev.style, palette },
      series: prev.series.map((s, i) => ({ ...s, color: colors[i % colors.length] })),
      groups: prev.groups.map((g, i) => ({ ...g, color: colors[i % colors.length] })),
    }));
  };

  const handleExport = async (fmt: 'png' | 'svg' | 'pdf') => {
    if (dataQueryPayload.series.length === 0) return;
    setExporting(fmt.toUpperCase());
    setError(null);
    try {
      // Fetch full high-resolution export data (100% raw up to 50k total vertices, else high-density LTTB)
      const exportData = await api.queryPlot({ ...dataQueryPayload, mode: 'export' });
      const exportSpec = buildPlotlySpec(config, exportData);
      const baseName = (config.style.title || currentProject?.name || 'grafico_md')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 48);

      if (fmt === 'png') {
        await exportFigurePng(exportSpec, pngDpi, baseName);
      } else if (fmt === 'svg') {
        await exportFigureSvg(exportSpec, baseName);
      } else {
        await exportFigurePdf(exportSpec, baseName);
      }
      if (exportData.any_downsampled) {
        showToast('Exportado com otimização vetorial (50.000 vértices sem perda visual).');
      } else {
        showToast(`Figura exportada em ${fmt.toUpperCase()} com 100% dos pontos.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao exportar figura');
    } finally {
      setExporting(null);
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      let saved: PlotProjectDetail;
      if (currentProject && currentProject.my_role !== 'viewer' && Number(projWsId) === currentProject.workspace_id) {
        saved = await api.updateProject(currentProject.id, {
          name: projName.trim(),
          description: projDesc.trim(),
          config,
        });
      } else {
        saved = await api.createProject({
          workspace_id: Number(projWsId),
          name: projName.trim(),
          description: projDesc.trim(),
          config,
        });
        setSearchParams({ project: String(saved.id) });
      }
      setCurrentProject(saved);
      setMissingNodeIds(saved.missing_node_ids);
      setSaveProjectOpen(false);
      showToast(`Projeto "${saved.name}" salvo.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar projeto');
    }
  };

  const handleCreatePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim()) return;
    try {
      const created = await api.createPreset({
        name: newPresetName.trim(),
        is_shared: newPresetShared,
        config: config.style,
      });
      setPresets((prev) => [created, ...prev]);
      setNewPresetName('');
      showToast(`Preset "${created.name}" salvo.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar preset');
    }
  };

  const applyPreset = (preset: PlotPresetItem) => {
    setConfig((prev) => ({ ...prev, style: { ...prev.style, ...preset.config } as StyleConfig }));
    setPresetsOpen(false);
    showToast(`Preset "${preset.name}" aplicado.`);
  };

  const panelCount =
    config.style.layoutMode === 'subplots' ? Math.max(1, config.style.gridRows * config.style.gridCols) : 1;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#F6F8FA]">
      {/* Top toolbar */}
      <header className="h-14 px-4 bg-white border-b border-[#DCE3EB] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-[#0F172A] truncate">
            {currentProject ? currentProject.name : 'Estúdio de Gráficos'}
          </span>
          {querying && <RefreshCw className="w-3.5 h-3.5 text-[#0E7490] animate-spin shrink-0" />}
          {queryData?.any_downsampled && (
            <span className="hidden xl:inline-block text-[11px] px-2 py-0.5 rounded bg-slate-100 text-[#475569]">
              Prévia simplificada (exporta com todos os pontos)
            </span>
          )}
        </div>

        {/* Quick MD templates */}
        <div className="hidden lg:flex items-center gap-1 border border-[#DCE3EB] rounded-md p-0.5 bg-slate-50 text-xs">
          <span className="px-2 text-[11px] text-[#64748B] flex items-center gap-1">
            <Sparkles className="w-3 h-3" /> Modelo:
          </span>
          <button
            onClick={() => applyQuickTemplate('rmsd')}
            title="Rótulos de RMSD (eixo Y em Å, linhas)"
            className="px-2 py-1 rounded hover:bg-white text-[#334155] font-medium cursor-pointer"
          >
            RMSD
          </button>
          <button
            onClick={() => applyQuickTemplate('rmsf')}
            title="Rótulos de RMSF por resíduo"
            className="px-2 py-1 rounded hover:bg-white text-[#334155] font-medium cursor-pointer"
          >
            RMSF
          </button>
          <button
            onClick={() => applyQuickTemplate('box')}
            title="Boxplot por série"
            className="px-2 py-1 rounded hover:bg-white text-[#334155] font-medium cursor-pointer"
          >
            Boxplot
          </button>
        </div>

        {/* Presets, Save Project, Export */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setPresetsOpen(true)}
            title="Estilos salvos: aparência da figura (cores, fontes, eixos), sem os dados"
            className="px-2.5 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Estilos</span>
          </button>

          <button
            title="Salva figura completa: arquivos, séries, tempo e estilo"
            onClick={() => {
              if (!projName) setProjName(config.style.title || 'Nova Figura MD');
              setSaveProjectOpen(true);
            }}
            className="px-2.5 py-1.5 text-xs font-medium border border-[#0E7490] text-[#0E7490] hover:bg-[#ECFEFF] rounded-md flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Salvar projeto</span>
          </button>

          <div className="h-5 w-px bg-[#DCE3EB]" />

          <div className="flex items-center gap-1">
            <select
              value={pngDpi}
              onChange={(e) => setPngDpi(Number(e.target.value) as 150 | 300 | 600)}
              className="px-1.5 py-1.5 text-xs border border-[#CBD5E1] rounded-md bg-white mono-data"
              title="Resolução PNG"
            >
              <option value={150}>150 DPI</option>
              <option value={300}>300 DPI</option>
              <option value={600}>600 DPI</option>
            </select>
            <button
              disabled={Boolean(exporting) || config.series.length === 0}
              onClick={() => handleExport('png')}
              className="px-2.5 py-1.5 text-xs font-medium bg-[#0E7490] hover:bg-[#155E75] text-white rounded-md disabled:opacity-40 flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting === 'PNG' ? '...' : 'PNG'}</span>
            </button>
            <button
              disabled={Boolean(exporting) || config.series.length === 0}
              onClick={() => handleExport('svg')}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-white rounded-md disabled:opacity-40 cursor-pointer"
            >
              {exporting === 'SVG' ? '...' : 'SVG'}
            </button>
            <button
              disabled={Boolean(exporting) || config.series.length === 0}
              onClick={() => handleExport('pdf')}
              className="px-2.5 py-1.5 text-xs font-medium bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-md disabled:opacity-40 cursor-pointer"
            >
              {exporting === 'PDF' ? '...' : 'PDF'}
            </button>
          </div>
        </div>
      </header>

      {/* Missing source files banner (resilient project reopening) */}
      {missingNodeIds.length > 0 && (
        <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              {missingNodeIds.length} arquivo(s) referenciado(s) neste projeto foram removidos ou perderam acesso. O
              layout e a estética foram preservados.
            </span>
          </div>
          <div className="flex gap-1.5">
            {missingNodeIds.map((mid) => {
              const s = config.series.find((x) => x.nodeId === mid);
              return (
                <button
                  key={mid}
                  onClick={() => setReplacingNodeId(mid)}
                  className="px-2.5 py-1 bg-white border border-amber-300 rounded font-medium hover:bg-amber-100 cursor-pointer"
                >
                  Substituir "{s?.nodeName || `#${mid}`}"
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="mx-4 mt-2 text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded px-3 py-2">
          {error}
        </div>
      )}

      {/* Split workbench: Left cosmetic inspector + Right live Plotly canvas */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <aside className="w-[356px] shrink-0 bg-white border-r border-[#DCE3EB] flex flex-col min-h-0">
          {/* Inspector tabs */}
          <div className="grid grid-cols-4 border-b border-[#DCE3EB] text-xs font-medium shrink-0">
            {(
              [
                ['series', 'Séries'],
                ['layout', 'Layout'],
                ['axes', 'Eixos'],
                ['legend', 'Legenda'],
              ] as [InspectorTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`py-2.5 border-b-2 transition-colors cursor-pointer ${
                  activeTab === id
                    ? 'border-[#0E7490] text-[#0E7490] bg-[#ECFEFF]/40'
                    : 'border-transparent text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5">
            {activeTab === 'series' && (
              <SeriesTab
                series={config.series}
                groups={config.groups}
                palette={config.style.palette}
                timeAxis={config.timeAxis ?? DEFAULT_TIME_AXIS}
                onChangeTimeAxis={handleChangeTimeAxis}
                layoutMode={config.style.layoutMode}
                panelCount={panelCount}
                queryData={queryData}
                onAddFiles={() => setPickerOpen(true)}
                onConcatAll={() => {
                  const groupId = 'Contínua';
                  setConfig((prev) => {
                    const existing = prev.groups.find((g) => g.groupId === groupId);
                    const nextGroups = existing
                      ? prev.groups.map((g) =>
                          g.groupId === groupId
                            ? { ...g, enabled: true, mode: 'concat' as const, concatShiftX: true }
                            : g
                        )
                      : [
                          ...prev.groups,
                          {
                            groupId,
                            label: 'Curva Contínua',
                            enabled: true,
                            mode: 'concat' as const,
                            concatShiftX: true,
                            concatSingleColor: true,
                            showBoundaries: true,
                            showReplicas: false,
                            replicaOpacity: 0.25,
                            bandOpacity: 0.22,
                            color: prev.series[0]?.color || PALETTES[prev.style.palette].colors[0],
                            lineWidth: 2,
                            lineDash: 'solid' as const,
                            panelIndex: 0,
                          },
                        ];
                    return {
                      ...prev,
                      series: prev.series.map((s) => ({ ...s, groupId })),
                      groups: nextGroups,
                    };
                  });
                  showToast('Curvas conectadas em sequência. Ajuste a ordem com ↑ ↓ ou mude cores no painel do grupo.');
                }}
                onApplyPalette={handleApplyPalette}
                onUpdateSeries={(id, patch) =>
                  setConfig((prev) => ({
                    ...prev,
                    series: prev.series.map((s) => (s.id === id ? { ...s, ...patch } : s)),
                  }))
                }
                onMoveSeries={(id, direction) =>
                  setConfig((prev) => {
                    const idx = prev.series.findIndex((s) => s.id === id);
                    const target = idx + direction;
                    if (idx < 0 || target < 0 || target >= prev.series.length) return prev;
                    const copy = [...prev.series];
                    const [moved] = copy.splice(idx, 1);
                    copy.splice(target, 0, moved);
                    return { ...prev, series: copy };
                  })
                }
                onRemoveSeries={(id) =>
                  setConfig((prev) => ({
                    ...prev,
                    series: prev.series.filter((s) => s.id !== id),
                  }))
                }
                onUpdateGroup={(gid, patch) =>
                  setConfig((prev) => ({
                    ...prev,
                    groups: prev.groups.map((g) => (g.groupId === gid ? { ...g, ...patch } : g)),
                  }))
                }
              />
            )}

            {activeTab === 'layout' && (
              <LayoutTab
                style={config.style}
                panels={config.panels}
                onChangeStyle={(nextStyle) => setConfig((prev) => ({ ...prev, style: nextStyle }))}
                onChangePanel={(idx, patch) =>
                  setConfig((prev) => ({
                    ...prev,
                    panels: {
                      ...prev.panels,
                      [idx]: { ...(prev.panels[idx] ?? defaultPanelOverride(idx)), ...patch },
                    },
                  }))
                }
              />
            )}

            {activeTab === 'axes' && (
              <AxesTab
                style={config.style}
                onChangeStyle={(nextStyle) => setConfig((prev) => ({ ...prev, style: nextStyle }))}
              />
            )}

            {activeTab === 'legend' && (
              <LegendAnnotationsTab
                style={config.style}
                referenceLines={config.referenceLines}
                annotations={config.annotations}
                panelCount={panelCount}
                onChangeStyle={(nextStyle) => setConfig((prev) => ({ ...prev, style: nextStyle }))}
                onChangeReferenceLines={(next) => setConfig((prev) => ({ ...prev, referenceLines: next }))}
                onChangeAnnotations={(next) => setConfig((prev) => ({ ...prev, annotations: next }))}
              />
            )}
          </div>
        </aside>

        <PlotCanvas spec={spec} hasData={config.series.length > 0 && Boolean(queryData)} />
      </div>

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-[#0F172A] text-white text-xs px-3.5 py-2 rounded-md shadow-md">
          {toast}
        </div>
      )}

      {/* Add files modal */}
      {pickerOpen && (
        <FilePickerModal
          onClose={() => setPickerOpen(false)}
          onSelect={(nodes) => {
            setPickerOpen(false);
            addNodesToConfig(nodes);
          }}
        />
      )}

      {/* Replace missing file modal */}
      {replacingNodeId !== null && (
        <FilePickerModal
          title="Escolher arquivo substituto"
          multi={false}
          onClose={() => setReplacingNodeId(null)}
          onSelect={(nodes) => {
            const replacement = nodes[0];
            if (replacement) {
              setConfig((prev) => ({
                ...prev,
                series: prev.series.map((s) =>
                  s.nodeId === replacingNodeId
                    ? { ...s, nodeId: replacement.id, nodeName: replacement.name, nodePath: replacement.path }
                    : s
                ),
              }));
              setMissingNodeIds((prev) => prev.filter((id) => id !== replacingNodeId));
            }
            setReplacingNodeId(null);
          }}
        />
      )}

      {/* Save Project modal */}
      {saveProjectOpen && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProject}
            className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Salvar projeto de gráfico</h3>
              <button
                type="button"
                onClick={() => setSaveProjectOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#334155] mb-1">Nome do projeto</label>
                <input
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="ex.: Figura 2 - RMSD 300K vs 350K"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Descrição (opcional)</label>
                <input
                  type="text"
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  placeholder="Notas sobre réplicas ou artigo"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded"
                />
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Salvar em</label>
                <select
                  value={projWsId}
                  onChange={(e) => setProjWsId(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-sm border border-[#CBD5E1] rounded bg-white"
                >
                  {workspaces
                    .filter((w) => w.my_role === 'owner' || w.my_role === 'editor')
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.kind === 'private' ? 'Minha Home (privado)' : `${w.name} (compartilhado)`}
                      </option>
                    ))}
                </select>
              </div>
              {error && (
                <div className="text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                  {error}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveProjectOpen(false)}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded cursor-pointer"
              >
                Salvar projeto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cosmetic Presets modal */}
      {presetsOpen && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Estilos salvos</h3>
              <button
                onClick={() => setPresetsOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePreset} className="space-y-2 pb-3 border-b border-[#DCE3EB]">
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="Nome para salvar estilo atual..."
                  className="flex-1 px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded cursor-pointer"
                >
                  Salvar atual
                </button>
              </div>
              <label className="flex items-center gap-1.5 text-xs text-[#475569]">
                <input
                  type="checkbox"
                  checked={newPresetShared}
                  onChange={(e) => setNewPresetShared(e.target.checked)}
                />
                <span>Compartilhar preset com todo o laboratório</span>
              </label>
            </form>

            <div className="max-h-60 overflow-y-auto divide-y divide-[#DCE3EB]">
              {presets.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#64748B]">Nenhum preset salvo ainda.</div>
              ) : (
                presets.map((p) => (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-[#0F172A] truncate flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-[#0E7490] shrink-0" />
                        <span>{p.name}</span>
                      </div>
                      <div className="text-[10px] text-[#64748B]">
                        {p.is_shared ? `Compartilhado · por ${p.owner_name}` : 'Privado'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => applyPreset(p)}
                        className="px-2.5 py-1 bg-[#ECFEFF] text-[#0E7490] border border-cyan-200 rounded font-medium cursor-pointer"
                      >
                        Aplicar
                      </button>
                      {p.can_edit && (
                        <button
                          onClick={async () => {
                            await api.deletePreset(p.id);
                            setPresets((prev) => prev.filter((x) => x.id !== p.id));
                          }}
                          className="p-1 text-slate-400 hover:text-[#BE123C] cursor-pointer"
                          title="Excluir preset"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
