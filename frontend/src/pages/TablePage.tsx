import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  colorSchemeDark,
  type ColDef,
  type GridApi,
} from 'ag-grid-community';
import { useTheme } from '../context/ThemeContext';
import { AgGridReact } from 'ag-grid-react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  LineChart,
  Save,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useUnsavedGuard } from '../lib/unsaved';
import type { TableStatsResponse } from '../types';

ModuleRegistry.registerModules([AllCommunityModule]);

type NumFormat = 'auto' | '2' | '4' | '6' | 'sci';

function formatNum(val: unknown, fmt: NumFormat): string {
  if (val === null || val === undefined) return '';
  if (typeof val !== 'number' || Number.isNaN(val)) return String(val);
  if (fmt === 'auto') return String(val);
  if (fmt === 'sci') return val.toExponential(4);
  return val.toFixed(Number(fmt));
}

async function copyToClipboard(text: string): Promise<void> {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  try {
    document.execCommand('copy');
  } finally {
    textarea.remove();
  }
}

export const TablePage: React.FC = () => {
  const { theme: appTheme } = useTheme();
  const { nodeId } = useParams();
  const navigate = useNavigate();
  const nid = Number(nodeId);

  const [stats, setStats] = useState<TableStatsResponse | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [filteredTotal, setFilteredTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(500);
  const [blockIndex, setBlockIndex] = useState(0);
  const [sortCol, setSortCol] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [filterCol, setFilterCol] = useState<string>('');
  const [filterVal, setFilterVal] = useState<string>('');
  const [numFmt, setNumFmt] = useState<NumFormat>('auto');

  // Parse override state
  const [parseOpen, setParseOpen] = useState(false);
  const [delim, setDelim] = useState('auto');
  const [skipRows, setSkipRows] = useState(0);
  const [hasHeader, setHasHeader] = useState('auto');

  // Rename column labels modal
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labelDrafts, setLabelDrafts] = useState<Record<string, string>>({});

  // Safe edit mode (save as copy)
  const [editMode, setEditMode] = useState(false);
  const [editRows, setEditRows] = useState<Record<string, unknown>[]>([]);
  const [edited, setEdited] = useState(false);
  useUnsavedGuard(editMode && edited);
  const [saveCopyOpen, setSaveCopyOpen] = useState(false);
  const [copyFilename, setCopyFilename] = useState('');
  const [copyFormat, setCopyFormat] = useState<'csv' | 'tsv' | 'dat'>('csv');

  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const gridApiRef = useRef<GridApi | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadStats = useCallback(async () => {
    setError(null);
    try {
      const s = await api.getTableStats(nid, { block_index: blockIndex });
      setStats(s);
      setDelim(s.parse_config.delimiter || 'auto');
      setSkipRows(s.parse_config.skip_rows || 0);
      setHasHeader(s.parse_config.has_header || 'auto');
      const drafts: Record<string, string> = {};
      s.columns.forEach((c) => {
        drafts[c.key] = c.label;
      });
      setLabelDrafts(drafts);
      if (!filterCol && s.columns[0]) setFilterCol(s.columns[0].key);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao abrir tabela');
    }
  }, [nid, blockIndex, filterCol]);

  // Espera a digitação do filtro parar: cada consulta relê o arquivo inteiro
  const [filterQuery, setFilterQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setFilterQuery(filterVal.trim()), 300);
    return () => clearTimeout(timer);
  }, [filterVal]);

  const rowsRequest = useRef(0);
  const loadRows = useCallback(async () => {
    const request = ++rowsRequest.current; // resposta atrasada de um filtro anterior é descartada
    setLoading(true);
    try {
      const r = await api.getTableRows(nid, {
        page,
        page_size: pageSize,
        block_index: blockIndex,
        sort_col: sortCol || undefined,
        sort_dir: sortDir,
        filter_col: filterQuery ? filterCol : undefined,
        filter_val: filterQuery || undefined,
      });
      if (request !== rowsRequest.current) return;
      setRows(r.rows);
      setFilteredTotal(r.total_rows);
    } catch (err) {
      if (request !== rowsRequest.current) return;
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar linhas');
    } finally {
      if (request === rowsRequest.current) setLoading(false);
    }
  }, [nid, page, pageSize, blockIndex, sortCol, sortDir, filterCol, filterQuery]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (!editMode) {
      loadRows();
    }
  }, [loadRows, editMode]);

  const enterEditMode = async () => {
    if (!stats) return;
    setParseOpen(false); // mudar a leitura ou o bloco durante a edição gravaria colunas trocadas
    setLoading(true);
    setError(null);
    try {
      const chunkSize = 5000;
      const total = stats.total_rows || 0;
      const pagesNeeded = Math.max(1, Math.ceil(total / chunkSize));
      const allRows: Record<string, unknown>[] = [];
      for (let p = 1; p <= pagesNeeded; p++) {
        const res = await api.getTableRows(nid, {
          page: p,
          page_size: chunkSize,
          block_index: blockIndex,
        });
        for (const row of res.rows) {
          allRows.push({ ...row });
        }
      }
      setEditRows(allRows);
      setEdited(false);
      setEditMode(true);
      const stem = stats.name.includes('.') ? stats.name.slice(0, stats.name.lastIndexOf('.')) : stats.name;
      setCopyFilename(`${stem}_editado.csv`);
      showToast(
        `Modo edição ativo (${allRows.length.toLocaleString('pt-BR')} linhas carregadas). Ao salvar, será criada uma nova cópia.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao entrar no modo edição');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stats) return;
    gridApiRef.current?.stopEditing();
    try {
      const colKeys = stats.columns.map((c) => c.key);
      const colHeaders = stats.columns.map((c) => c.label);
      const matrix = editRows.map((row) => colKeys.map((k) => row[k]));
      const created = await api.saveTableCopy(nid, {
        filename: copyFilename.trim(),
        format: copyFormat,
        columns: colHeaders,
        rows: matrix,
      });
      setSaveCopyOpen(false);
      setEdited(false);
      setEditMode(false);
      showToast(`Cópia salva como "${created.name}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar cópia');
    }
  };

  const handleApplyParse = async () => {
    try {
      await api.updateTableConfig(nid, {
        delimiter: delim,
        skip_rows: skipRows,
        has_header: hasHeader,
      });
      setParseOpen(false);
      setPage(1);
      await loadStats();
      await loadRows();
      showToast('Configuração de leitura salva.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar configuração');
    }
  };

  const handleSaveLabels = async () => {
    try {
      await api.updateTableConfig(nid, { column_labels: labelDrafts });
      setLabelsOpen(false);
      await loadStats();
      showToast('Rótulos de coluna atualizados (arquivo original preservado).');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar rótulos');
    }
  };

  const copyRowsAsTsv = useCallback(
    async (targetRows: Record<string, unknown>[]) => {
      if (!stats || targetRows.length === 0) return;
      const keys = stats.columns.map((c) => c.key);
      const header = stats.columns.map((c) => c.label).join('\t');
      const body = targetRows
        .map((row) => keys.map((k) => (row[k] === null || row[k] === undefined ? '' : String(row[k]))).join('\t'))
        .join('\n');
      await copyToClipboard(`${header}\n${body}`);
      showToast(`${targetRows.length} linha(s) copiada(s) para colar no Excel.`);
    },
    [stats]
  );

  // Keyboard Ctrl+C handler for AG Grid Community (selected rows or focused cell)
  useEffect(() => {
    const onKeyDown = async (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const activeEl = document.activeElement;
        if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) return;
        const gridApi = gridApiRef.current;
        if (!gridApi) return;
        const selected = gridApi.getSelectedRows() as Record<string, unknown>[];
        if (selected.length > 0) {
          e.preventDefault();
          await copyRowsAsTsv(selected);
          return;
        }
        const focused = gridApi.getFocusedCell();
        if (focused) {
          const rowNode = gridApi.getDisplayedRowAtIndex(focused.rowIndex);
          const colId = focused.column.getColId();
          const val = rowNode?.data?.[colId];
          if (val !== undefined && val !== null) {
            e.preventDefault();
            await copyToClipboard(String(val));
            showToast('Célula copiada.');
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copyRowsAsTsv]);

  const colDefs = useMemo<ColDef[]>(() => {
    if (!stats) return [];
    const indexCol: ColDef = {
      headerName: '#',
      valueGetter: (p) => (p.node?.rowIndex ?? 0) + 1 + (editMode ? 0 : (page - 1) * pageSize),
      width: 72,
      pinned: 'left',
      sortable: false,
      resizable: false,
      cellClass: 'mono-data text-slate-400 bg-slate-50/70 text-right',
    };
    const dataCols: ColDef[] = stats.columns.map((col) => ({
      field: col.key,
      headerName: col.label,
      editable: editMode,
      sortable: false,
      resizable: true,
      minWidth: 120,
      flex: 1,
      cellClass: col.is_numeric ? 'mono-data text-right' : 'text-left',
      valueFormatter: (p) => (col.is_numeric ? formatNum(p.value, numFmt) : String(p.value ?? '')),
    }));
    return [indexCol, ...dataCols];
  }, [stats, editMode, page, pageSize, numFmt]);

  const totalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#F6F8FA]">
      {/* Header bar */}
      <header className="h-14 px-4 bg-white border-b border-[#DCE3EB] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/files'))}
            className="p-1.5 rounded-md border border-[#DCE3EB] hover:bg-slate-50 text-[#334155] cursor-pointer"
            title="Voltar para a pasta anterior"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#0F172A] truncate">{stats?.name || 'Carregando...'}</div>
            <div className="text-[11px] text-[#64748B] tabular-nums">
              {stats
                ? `${stats.total_rows.toLocaleString('pt-BR')} linhas · ${stats.columns.length} colunas${
                    stats.metadata.title ? ` · ${stats.metadata.title}` : ''
                  }`
                : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {stats && stats.blocks.length > 1 && (
            <select
              value={blockIndex}
              onChange={(e) => {
                setBlockIndex(Number(e.target.value));
                setPage(1);
              }}
              disabled={editMode || loading}
              className="px-2 py-1.5 text-xs border border-[#CBD5E1] rounded-md bg-white"
              title="Selecionar bloco do arquivo .xvg"
            >
              {stats.blocks.map((b) => (
                <option key={b.index} value={b.index}>
                  {b.label} ({b.row_count} linhas)
                </option>
              ))}
            </select>
          )}

          <select
            value={numFmt}
            onChange={(e) => setNumFmt(e.target.value as NumFormat)}
            className="px-2 py-1.5 text-xs border border-[#CBD5E1] rounded-md bg-white"
            title="Formatação numérica"
          >
            <option value="auto">Decimal: Auto</option>
            <option value="2">2 casas</option>
            <option value="4">4 casas</option>
            <option value="6">6 casas</option>
            <option value="sci">Científica</option>
          </select>

          <button
            onClick={() => setParseOpen((v) => !v)}
            disabled={editMode}
            className="px-2.5 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-slate-50 flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Leitura</span>
          </button>

          <button
            onClick={() => setLabelsOpen(true)}
            className="px-2.5 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Colunas</span>
          </button>

          <button
            onClick={() => copyRowsAsTsv(editMode ? editRows : rows)}
            className="px-2.5 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
            title="Copiar página atual em formato TSV (cola direto no Excel)"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copiar p/ Excel</span>
          </button>

          {stats?.can_edit && !editMode && (
            <button
              onClick={enterEditMode}
              className="px-2.5 py-1.5 text-xs font-medium border border-amber-300 bg-amber-50 text-amber-900 rounded-md hover:bg-amber-100 flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Editar</span>
            </button>
          )}

          {editMode && (
            <>
              <button
                onClick={() => setSaveCopyOpen(true)}
                className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar cópia</span>
              </button>
              <button
                onClick={() => {
                  if (edited && !confirm('Descartar as alterações desta edição?')) return;
                  setEdited(false);
                  setEditMode(false);
                }}
                className="px-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
            </>
          )}

          <a
            href={api.exportTableUrl(nid, 'csv', blockIndex)}
            className="px-2.5 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-slate-50 flex items-center gap-1"
            title="Baixar tabela em CSV"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </a>

          <button
            onClick={() => navigate(`/studio?nodes=${nid}`)}
            className="px-3 py-1.5 text-xs font-medium bg-[#0E7490] hover:bg-[#155E75] text-white rounded-md flex items-center gap-1.5 cursor-pointer"
          >
            <LineChart className="w-3.5 h-3.5" />
            <span>Plotar no Estúdio</span>
          </button>
        </div>
      </header>

      {/* Parse config drawer */}
      {parseOpen && (
        <div className="px-4 py-3 bg-slate-50 border-b border-[#DCE3EB] flex flex-wrap items-end gap-3 text-xs">
          <div>
            <label className="block text-[#475569] mb-1">Delimitador</label>
            <select
              value={delim}
              onChange={(e) => setDelim(e.target.value)}
              className="px-2 py-1 border border-[#CBD5E1] rounded bg-white"
            >
              <option value="auto">Automático</option>
              <option value="whitespace">Espaços / Tabulação</option>
              <option value="comma">Vírgula (,)</option>
              <option value="semicolon">Ponto e vírgula (;)</option>
              <option value="tab">Tabulação (\t)</option>
            </select>
          </div>
          <div>
            <label className="block text-[#475569] mb-1">Pular linhas iniciais</label>
            <input
              type="number"
              min={0}
              value={skipRows}
              onChange={(e) => setSkipRows(Number(e.target.value))}
              className="w-24 px-2 py-1 border border-[#CBD5E1] rounded bg-white"
            />
          </div>
          <div>
            <label className="block text-[#475569] mb-1">Cabeçalho</label>
            <select
              value={hasHeader}
              onChange={(e) => setHasHeader(e.target.value)}
              className="px-2 py-1 border border-[#CBD5E1] rounded bg-white"
            >
              <option value="auto">Automático</option>
              <option value="true">1ª linha é cabeçalho</option>
              <option value="false">Sem cabeçalho</option>
            </select>
          </div>
          <button
            onClick={handleApplyParse}
            className="px-3 py-1 bg-[#0E7490] text-white rounded font-medium cursor-pointer"
          >
            Aplicar e salvar
          </button>
          <button
            onClick={() => setParseOpen(false)}
            className="px-2.5 py-1 border border-[#CBD5E1] rounded bg-white cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Column stats strip */}
      {stats && stats.columns.length > 0 && (
        <div className="px-4 py-2 bg-white border-b border-[#DCE3EB] flex items-center gap-3 overflow-x-auto shrink-0">
          {stats.columns.map((c) => (
            <div
              key={c.key}
              className="px-2.5 py-1 rounded border border-[#DCE3EB] bg-[#F8FAFC] shrink-0 text-[11px]"
            >
              <span className="font-semibold text-[#0F172A] mr-2">{c.label}</span>
              {c.is_numeric && c.mean !== null ? (
                <span className="mono-data text-[#475569]">
                  min {c.min?.toPrecision(4)} · máx {c.max?.toPrecision(4)} · média {c.mean?.toPrecision(4)} ±{' '}
                  {c.std?.toPrecision(3)}
                </span>
              ) : (
                <span className="mono-data text-[#64748B]">{c.count} valores</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Filter & sort bar */}
      {!editMode && stats && (
        <div className="px-4 py-2 bg-[#F6F8FA] border-b border-[#DCE3EB] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-[#475569]">Filtrar:</span>
            <select
              value={filterCol}
              onChange={(e) => setFilterCol(e.target.value)}
              className="px-2 py-1 border border-[#CBD5E1] rounded bg-white"
            >
              {stats.columns.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={filterVal}
              onChange={(e) => {
                setFilterVal(e.target.value);
                setPage(1);
              }}
              placeholder="contém valor..."
              className="w-36 px-2 py-1 border border-[#CBD5E1] rounded bg-white"
            />
            <span className="text-[#475569] ml-2">Ordenar:</span>
            <select
              value={sortCol}
              onChange={(e) => {
                setSortCol(e.target.value);
                setPage(1);
              }}
              className="px-2 py-1 border border-[#CBD5E1] rounded bg-white"
            >
              <option value="">Ordem original</option>
              {stats.columns.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            {sortCol && (
              <button
                onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                className="px-2 py-1 border border-[#CBD5E1] rounded bg-white cursor-pointer"
              >
                {sortDir === 'asc' ? 'Crescente' : 'Decrescente'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 tabular-nums">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 border border-[#CBD5E1] rounded bg-white"
            >
              <option value={100}>100 / pág</option>
              <option value={500}>500 / pág</option>
              <option value={1000}>1.000 / pág</option>
              <option value={2000}>2.000 / pág</option>
            </select>
            <span className="text-[#475569]">
              Página {page} de {totalPages} ({filteredTotal.toLocaleString('pt-BR')} linhas)
            </span>
            <button aria-label="Página anterior"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1 border border-[#CBD5E1] rounded bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button aria-label="Próxima página"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 border border-[#CBD5E1] rounded bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mx-4 mt-2 text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded px-3 py-2">
          {error}
        </div>
      )}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-[#0F172A] text-white text-xs px-3.5 py-2 rounded-md shadow-md">
          {toast}
        </div>
      )}

      {/* AG Grid Community Canvas */}
      <div className="flex-1 min-h-0 p-3">
        <div className="w-full h-full border border-[#DCE3EB] rounded-md overflow-hidden bg-white">
          <AgGridReact
            onCellValueChanged={() => setEdited(true)}
            theme={appTheme === 'dark' ? themeQuartz.withPart(colorSchemeDark) : themeQuartz}
            suppressFieldDotNotation={true}
            rowData={editMode ? editRows : rows}
            columnDefs={colDefs}
            rowSelection={{ mode: 'multiRow', checkboxes: false, headerCheckbox: false, enableClickSelection: true }}
            loading={loading}
            onGridReady={(e) => {
              gridApiRef.current = e.api;
            }}
            defaultColDef={{
              resizable: true,
              filter: false,
            }}
          />
        </div>
      </div>

      {/* Column labels modal */}
      {labelsOpen && stats && (
        <Modal onClose={() => setSaveCopyOpen(false)} className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Renomear rótulos de coluna</h3>
              <button aria-label="Fechar" onClick={() => setLabelsOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#64748B]">
              Altera apenas como as colunas aparecem na tabela e no Estúdio, sem modificar o arquivo bruto original.
            </p>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {stats.columns.map((c) => (
                <div key={c.key} className="flex items-center gap-2 text-xs">
                  <span className="w-28 mono-data text-[#64748B] truncate">{c.key}</span>
                  <input
                    type="text"
                    value={labelDrafts[c.key] ?? c.label}
                    onChange={(e) => setLabelDrafts((prev) => ({ ...prev, [c.key]: e.target.value }))}
                    className="flex-1 px-2.5 py-1.5 border border-[#CBD5E1] rounded"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setLabelsOpen(false)}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveLabels}
                className="px-3 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded cursor-pointer"
              >
                Salvar rótulos
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Save edited copy modal */}
      {saveCopyOpen && (
        <Modal onClose={() => setLabelsOpen(false)} className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCopy} className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-sm p-5 space-y-4">
            <h3 className="text-sm font-semibold">Salvar tabela editada como nova cópia</h3>
            <p className="text-xs text-[#64748B]">
              O arquivo original permanece intacto na mesma pasta.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Nome do novo arquivo</label>
              <input
                type="text"
                required
                value={copyFilename}
                onChange={(e) => setCopyFilename(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-[#CBD5E1] rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Formato</label>
              <select
                value={copyFormat}
                onChange={(e) => setCopyFormat(e.target.value as 'csv' | 'tsv' | 'dat')}
                className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded bg-white"
              >
                <option value="csv">CSV (vírgula)</option>
                <option value="tsv">TSV (tabulação)</option>
                <option value="dat">DAT (comentário # + tabulação)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveCopyOpen(false)}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded cursor-pointer"
              >
                Salvar cópia
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
