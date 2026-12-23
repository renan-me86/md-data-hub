import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ChevronRight,
  Copy,
  CornerLeftUp,
  Download,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  FolderUp,
  Home,
  LineChart,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { BreadcrumbItem, NodeItem, WorkspaceItem } from '../types';
import { ShareWorkspaceModal } from '../components/ShareWorkspaceModal';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export const FilesPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const wsParam = searchParams.get('ws');
  const parentParam = searchParams.get('parent');
  const [activeWsId, setActiveWsId] = useState<number | null>(wsParam ? Number(wsParam) : null);
  const [parentId, setParentId] = useState<number | null>(parentParam ? Number(parentParam) : null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [items, setItems] = useState<NodeItem[]>([]);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [replaceSameName, setReplaceSameName] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareModal, setShareModal] = useState<{ open: boolean; ws: WorkspaceItem | null }>({
    open: false,
    ws: null,
  });
  const [copyModalNode, setCopyModalNode] = useState<NodeItem | null>(null);
  const [copyTargetWsId, setCopyTargetWsId] = useState<number | ''>('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const activeWs = workspaces.find((w) => w.id === activeWsId) ?? null;
  const canWrite = activeWs ? activeWs.my_role === 'owner' || activeWs.my_role === 'editor' : false;

  const loadWorkspaces = useCallback(async (selectId?: number) => {
    const list = await api.listWorkspaces();
    setWorkspaces(list);
    setActiveWsId((prev) => {
      if (selectId && list.some((w) => w.id === selectId)) return selectId;
      if (prev && list.some((w) => w.id === prev)) return prev;
      return list[0]?.id ?? null;
    });
  }, []);

  const listRequest = useRef(0);
  const loadNodes = useCallback(async () => {
    if (!activeWsId) return;
    const request = ++listRequest.current; // resposta antiga não pode substituir a pasta atual
    setLoading(true);
    setError(null);
    try {
      const res = await api.listNodes(activeWsId, {
        parent_id: search.trim() ? undefined : parentId,
        q: search.trim() || undefined,
      });
      if (request !== listRequest.current) return;
      setItems(res.items);
      setBreadcrumbs(res.breadcrumbs);
      setSelectedIds(new Set());
    } catch (err) {
      if (request !== listRequest.current) return;
      setError(err instanceof ApiError ? err.message : 'Erro ao listar arquivos');
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [activeWsId, parentId, search]);

  useEffect(() => {
    loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadNodes();
    }, search ? 180 : 0);
    return () => clearTimeout(timer);
  }, [loadNodes, search]);

  useEffect(() => {
    const nextWs = wsParam ? Number(wsParam) : null;
    const nextParent = parentParam ? Number(parentParam) : null;
    if (nextWs !== null && nextWs !== activeWsId) setActiveWsId(nextWs);
    if (nextParent !== parentId) setParentId(nextParent);
  }, [wsParam, parentParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigateFolder = (wsId: number | null, nextParentId: number | null) => {
    setActiveWsId(wsId);
    setParentId(nextParentId);
    const params: Record<string, string> = {};
    if (wsId !== null) params.ws = String(wsId);
    if (nextParentId !== null) params.parent = String(nextParentId);
    setSearchParams(params);
  };

  const handleSelectWorkspace = (wsId: number) => {
    navigateFolder(wsId, null);
    setSearch('');
    setSelectedIds(new Set());
  };

  const handleGoUpFolder = () => {
    if (breadcrumbs.length >= 2) {
      navigateFolder(activeWsId, breadcrumbs[breadcrumbs.length - 2].id);
    } else {
      navigateFolder(activeWsId, null);
    }
  };

  const handleCreateFolder = async () => {
    if (!activeWsId) return;
    const name = prompt('Nome da nova pasta:');
    if (!name || !name.trim()) return;
    setError(null);
    try {
      await api.createFolder(activeWsId, name.trim(), parentId);
      await loadNodes();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao criar pasta');
    }
  };

  const performUpload = async (fileList: File[], relativePaths?: string[]) => {
    if (!activeWsId || fileList.length === 0) return;
    setUploading(true);
    setError(null);
    setUploadNotice(null);
    try {
      const sent = await api.uploadFiles(activeWsId, fileList, parentId, relativePaths, replaceSameName);
      const renamed = sent.filter((n, i) => n.name !== fileList[i]?.name).map((n) => n.path);
      if (renamed.length > 0) {
        setUploadNotice(
          `${renamed.length} arquivo(s) já existiam e foram salvos com outro nome: ${renamed.slice(0, 5).join(', ')}` +
            (renamed.length > 5 ? '…' : '')
        );
      }
      setReplaceSameName(false); // substituir é uma escolha por envio
      await loadNodes();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao enviar arquivos');
    } finally {
      setUploading(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    performUpload(files);
  };

  const handleFolderInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const rels = files.map((f) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
    performUpload(files, rels);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (!canWrite) return;

    const dtItems = Array.from(e.dataTransfer.items || []);
    const collected: { file: File; path: string }[] = [];

    const readEntry = (entry: FileSystemEntry, prefix: string): Promise<void> =>
      new Promise((resolve) => {
        if (entry.isFile) {
          (entry as FileSystemFileEntry).file(
            (file) => {
              collected.push({ file, path: prefix ? `${prefix}/${file.name}` : file.name });
              resolve();
            },
            () => resolve()
          );
        } else if (entry.isDirectory) {
          const reader = (entry as FileSystemDirectoryEntry).createReader();
          const readBatch = () => {
            reader.readEntries(
              async (entries) => {
                if (entries.length === 0) {
                  resolve();
                  return;
                }
                for (const child of entries) {
                  await readEntry(child, prefix ? `${prefix}/${entry.name}` : entry.name);
                }
                readBatch();
              },
              () => resolve()
            );
          };
          readBatch();
        } else {
          resolve();
        }
      });

    const entries = dtItems
      .map((item) => item.webkitGetAsEntry?.())
      .filter((entry): entry is FileSystemEntry => Boolean(entry));

    if (entries.length > 0) {
      for (const entry of entries) {
        await readEntry(entry, '');
      }
      if (collected.length > 0) {
        await performUpload(
          collected.map((c) => c.file),
          collected.map((c) => c.path)
        );
      }
    } else {
      const files = Array.from(e.dataTransfer.files || []);
      await performUpload(files);
    }
  };

  const handleRename = async (node: NodeItem) => {
    const newName = prompt('Novo nome:', node.name);
    if (!newName || !newName.trim() || newName.trim() === node.name) return;
    try {
      await api.updateNode(node.id, { name: newName.trim() });
      await loadNodes();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao renomear');
    }
  };

  const handleDeleteNodes = async (ids: number[]) => {
    if (ids.length === 0) return;
    const msg =
      ids.length === 1 ? 'Excluir o item selecionado?' : `Excluir os ${ids.length} itens selecionados?`;
    if (!confirm(msg)) return;
    try {
      for (const id of ids) {
        await api.deleteNode(id);
      }
      await loadNodes();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao excluir');
    }
  };

  const handleCopyConfirm = async () => {
    if (!copyModalNode || !copyTargetWsId) return;
    try {
      await api.copyNode(copyModalNode.id, Number(copyTargetWsId), null);
      setCopyModalNode(null);
      setCopyTargetWsId('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao copiar item');
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const selectedTabularNodes = items.filter((i) => selectedIds.has(i.id) && i.is_tabular);

  const openSelectedInStudio = () => {
    if (selectedTabularNodes.length === 0) return;
    const ids = selectedTabularNodes.map((n) => n.id).join(',');
    navigate(`/studio?nodes=${ids}`);
  };

  const homeWs = workspaces.find((w) => w.kind === 'private');
  const sharedWorkspaces = workspaces.filter((w) => w.kind === 'shared');

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Workspace switcher column */}
      <div className="w-[248px] shrink-0 bg-white border-r border-[#DCE3EB] flex flex-col">
        <div className="p-3 border-b border-[#DCE3EB]">
          <div className="text-xs font-semibold text-[#475569] mb-2">Espaço pessoal</div>
          {homeWs && (
            <button
              onClick={() => handleSelectWorkspace(homeWs.id)}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-sm text-left cursor-pointer ${
                activeWsId === homeWs.id
                  ? 'bg-[#ECFEFF] text-[#0E7490] font-medium'
                  : 'text-[#334155] hover:bg-slate-100'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span className="truncate">Minha Home</span>
            </button>
          )}
        </div>

        <div className="p-3 flex-1 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#475569]">Diretórios compartilhados</span>
            <button
              onClick={() => setShareModal({ open: true, ws: null })}
              className="p-1 rounded hover:bg-slate-100 text-[#0E7490] cursor-pointer"
              title="Criar diretório compartilhado"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {sharedWorkspaces.length === 0 ? (
            <button
              onClick={() => setShareModal({ open: true, ws: null })}
              className="w-full text-left text-xs text-[#64748B] border border-dashed border-[#CBD5E1] rounded-md p-2.5 hover:border-[#0E7490] hover:text-[#0E7490] cursor-pointer"
            >
              Criar pasta compartilhada com colegas do grupo
            </button>
          ) : (
            <div className="space-y-1">
              {sharedWorkspaces.map((ws) => (
                <div
                  key={ws.id}
                  className={`group flex items-center justify-between rounded-md px-2.5 py-2 text-sm ${
                    activeWsId === ws.id
                      ? 'bg-[#ECFEFF] text-[#0E7490] font-medium'
                      : 'text-[#334155] hover:bg-slate-100'
                  }`}
                >
                  <button
                    onClick={() => handleSelectWorkspace(ws.id)}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                  >
                    <Users className="w-4 h-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate">{ws.name}</div>
                      <div className="text-[10px] text-[#64748B] font-normal">
                        {ws.my_role === 'owner'
                          ? `Dono · ${ws.members.length} membro(s)`
                          : ws.my_role === 'editor'
                            ? `Editor · de ${ws.owner_name}`
                            : `Leitor · de ${ws.owner_name}`}
                      </div>
                    </div>
                  </button>
                  {ws.my_role === 'owner' && (
                    <button
                      onClick={() => setShareModal({ open: true, ws })}
                      className="p-1 rounded hover:bg-white/70 text-slate-500 cursor-pointer"
                      title="Gerenciar membros"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main explorer pane */}
      <div
        className={`flex-1 flex flex-col min-w-0 relative ${dragOver ? 'ring-2 ring-inset ring-[#0E7490] bg-cyan-50/30' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (canWrite) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        {/* Top bar */}
        <header className="h-14 px-5 bg-white border-b border-[#DCE3EB] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 text-sm">
            <button
              onClick={() => {
                navigateFolder(activeWsId, null);
                setSearch('');
              }}
              className="font-semibold text-[#0F172A] hover:text-[#0E7490] truncate cursor-pointer"
            >
              {activeWs?.name || 'Arquivos'}
            </button>
            {!search &&
              breadcrumbs.map((crumb) => (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  <button
                    onClick={() => navigateFolder(activeWsId, crumb.id)}
                    className="text-[#334155] hover:text-[#0E7490] truncate cursor-pointer"
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            {search && <span className="text-xs text-[#64748B] ml-2">Busca recursiva</span>}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar ex.: rmsd.dat..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#0E7490]"
              />
            </div>

            {canWrite && (
              <>
                <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileInput} />
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                  className="hidden"
                  onChange={handleFolderInput}
                />
                <label
                  className="flex items-center gap-1 text-xs text-[#475569]"
                  title="Desmarcado: arquivo repetido é salvo como nome (2). Marcado: o conteúdo antigo é apagado."
                >
                  <input type="checkbox" checked={replaceSameName} onChange={(e) => setReplaceSameName(e.target.checked)} />
                  Substituir repetidos
                </label>
                <button
                  onClick={handleCreateFolder}
                  className="px-2.5 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>Nova pasta</span>
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="px-3 py-1.5 text-xs font-medium bg-[#0E7490] hover:bg-[#155E75] text-white rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Enviando...' : 'Enviar arquivos'}</span>
                </button>
                <button
                  onClick={() => folderInputRef.current?.click()}
                  disabled={uploading}
                  className="px-2.5 py-1.5 text-xs font-medium border border-[#0E7490] text-[#0E7490] hover:bg-[#ECFEFF] rounded-md flex items-center gap-1.5 cursor-pointer"
                  title="Enviar pasta inteira mantendo subpastas (ex.: 300K/rep1/rmsd.dat)"
                >
                  <FolderUp className="w-3.5 h-3.5" />
                  <span>Enviar pasta</span>
                </button>
              </>
            )}
          </div>
        </header>

        {uploadNotice && (
          <div className="px-5 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex justify-between gap-3">
            <span>{uploadNotice}</span>
            <button onClick={() => setUploadNotice(null)} className="underline cursor-pointer">
              Fechar
            </button>
          </div>
        )}

        {/* Selection action bar */}
        {selectedIds.size > 0 && (
          <div className="px-5 py-2 bg-[#ECFEFF] border-b border-cyan-200 flex items-center justify-between text-xs">
            <span className="font-medium text-[#0E7490]">
              {selectedIds.size} item(ns) selecionado(s)
              {selectedTabularNodes.length > 0 && ` (${selectedTabularNodes.length} tabular(es))`}
            </span>
            <div className="flex items-center gap-2">
              {selectedTabularNodes.length > 0 && (
                <button
                  onClick={openSelectedInStudio}
                  className="px-3 py-1 rounded bg-[#0E7490] text-white font-medium hover:bg-[#155E75] flex items-center gap-1.5 cursor-pointer"
                >
                  <LineChart className="w-3.5 h-3.5" />
                  <span>Abrir no Estúdio de Gráficos</span>
                </button>
              )}
              <button
                onClick={() => api.downloadZip(Array.from(selectedIds))}
                className="px-2.5 py-1 rounded bg-white border border-cyan-300 text-[#0F172A] hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar ZIP</span>
              </button>
              {canWrite && (
                <button
                  onClick={() => handleDeleteNodes(Array.from(selectedIds))}
                  className="px-2.5 py-1 rounded bg-white border border-rose-300 text-[#BE123C] hover:bg-rose-50 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Excluir</span>
                </button>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="mx-5 mt-3 text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
            {error}
          </div>
        )}

        {/* File list */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="text-sm text-[#64748B] py-12 text-center">Carregando arquivos...</div>
          ) : items.length === 0 ? (
            <div className="bg-white border border-dashed border-[#CBD5E1] rounded-lg p-12 text-center">
              <div className="text-sm font-medium text-[#0F172A]">
                {search ? 'Nenhum arquivo encontrado nessa busca.' : 'Esta pasta está vazia.'}
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                {canWrite
                  ? 'Arraste arquivos ou pastas de simulação (ex.: 300K/rep1/rmsd.dat) para cá ou use os botões acima.'
                  : 'Você tem acesso somente leitura neste diretório.'}
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#DCE3EB] rounded-lg overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-[#DCE3EB] text-xs text-[#475569]">
                  <tr>
                    <th className="w-10 py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={items.length > 0 && selectedIds.size === items.length}
                        onChange={toggleSelectAll}
                      />
                    </th>
                    <th className="py-2.5 px-3 font-medium">Nome</th>
                    <th className="py-2.5 px-3 font-medium w-28">Tamanho</th>
                    <th className="py-2.5 px-3 font-medium w-40">Atualizado</th>
                    <th className="py-2.5 px-3 font-medium text-right w-56">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EB]">
                  {parentId !== null && !search && (
                    <tr className="hover:bg-slate-50/70">
                      <td className="py-2 px-3" />
                      <td colSpan={4} className="py-2 px-3">
                        <button
                          onClick={handleGoUpFolder}
                          className="flex items-center gap-2 text-xs text-[#475569] hover:text-[#0E7490] cursor-pointer"
                        >
                          <CornerLeftUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>.. (pasta anterior)</span>
                        </button>
                      </td>
                    </tr>
                  )}
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleSelect(item.id)}
                        />
                      </td>
                      <td className="py-2 px-3">
                        <button
                          onClick={() => {
                            if (item.node_type === 'folder') {
                              navigateFolder(activeWsId, item.id);
                              setSearch('');
                            } else if (item.is_tabular) {
                              navigate(`/table/${item.id}`);
                            } else {
                              window.open(api.downloadNodeUrl(item.id), '_blank');
                            }
                          }}
                          className="flex items-center gap-2.5 text-left group cursor-pointer"
                        >
                          {item.node_type === 'folder' ? (
                            <Folder className="w-4 h-4 text-amber-600 shrink-0" />
                          ) : item.is_tabular ? (
                            <FileSpreadsheet className="w-4 h-4 text-[#0E7490] shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                          )}
                          <div>
                            <div className="font-medium text-[#0F172A] group-hover:text-[#0E7490]">
                              {search ? item.path : item.name}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td className="py-2 px-3 mono-data text-xs text-[#64748B]">
                        {item.node_type === 'folder' ? '—' : formatBytes(item.size_bytes)}
                      </td>
                      <td className="py-2 px-3 tabular-nums text-xs text-[#64748B]">
                        {new Date(item.updated_at).toLocaleString('pt-BR', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-2 px-3 text-right space-x-1">
                        {item.is_tabular && (
                          <>
                            <button
                              onClick={() => navigate(`/table/${item.id}`)}
                              className="px-2 py-1 text-xs font-medium text-[#0E7490] bg-[#ECFEFF] border border-cyan-200 rounded hover:bg-cyan-100 cursor-pointer"
                            >
                              Tabela
                            </button>
                            <button
                              onClick={() => navigate(`/studio?nodes=${item.id}`)}
                              className="px-2 py-1 text-xs font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer"
                            >
                              Gráfico
                            </button>
                          </>
                        )}
                        {item.node_type === 'file' ? (
                          <a
                            href={api.downloadNodeUrl(item.id)}
                            className="inline-flex items-center p-1.5 text-slate-500 hover:text-[#0F172A] rounded hover:bg-slate-100"
                            title="Baixar arquivo"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        ) : (
                          <button
                            onClick={() => api.downloadZip([item.id])}
                            className="inline-flex items-center p-1.5 text-slate-500 hover:text-[#0F172A] rounded hover:bg-slate-100 cursor-pointer"
                            title="Baixar pasta (ZIP)"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setCopyModalNode(item);
                            setCopyTargetWsId(workspaces[0]?.id ?? '');
                          }}
                          className="inline-flex items-center p-1.5 text-slate-500 hover:text-[#0F172A] rounded hover:bg-slate-100 cursor-pointer"
                          title="Copiar para outro diretório"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {canWrite && (
                          <>
                            <button
                              onClick={() => handleRename(item)}
                              className="inline-flex items-center p-1.5 text-slate-500 hover:text-[#0F172A] rounded hover:bg-slate-100 cursor-pointer"
                              title="Renomear"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteNodes([item.id])}
                              className="inline-flex items-center p-1.5 text-slate-400 hover:text-[#BE123C] rounded hover:bg-rose-50 cursor-pointer"
                              title="Excluir"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {shareModal.open && (
        <ShareWorkspaceModal
          workspace={shareModal.ws}
          onClose={() => setShareModal({ open: false, ws: null })}
          onSaved={(saved) => {
            setShareModal({ open: false, ws: null });
            loadWorkspaces(saved.id);
          }}
          onDeleted={() => {
            setShareModal({ open: false, ws: null });
            loadWorkspaces();
          }}
        />
      )}

      {copyModalNode && (
        <Modal onClose={() => setCopyModalNode(null)} className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-sm p-5 space-y-4">
            <h3 className="text-sm font-semibold">Copiar "{copyModalNode.name}"</h3>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Diretório de destino</label>
              <select
                value={copyTargetWsId}
                onChange={(e) => setCopyTargetWsId(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white"
              >
                {workspaces
                  .filter((w) => w.my_role === 'owner' || w.my_role === 'editor')
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.kind === 'private' ? 'Minha Home' : w.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setCopyModalNode(null)}
                className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded-md cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleCopyConfirm}
                className="px-3 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded-md cursor-pointer"
              >
                Copiar
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
