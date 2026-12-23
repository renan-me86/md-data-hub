import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { Check, ChevronRight, CornerLeftUp, FileSpreadsheet, Folder, Home, Search, Users, X } from 'lucide-react';
import { api } from '../api/client';
import type { BreadcrumbItem, NodeItem, WorkspaceItem } from '../types';

interface Props {
  title?: string;
  multi?: boolean;
  onClose: () => void;
  onSelect: (nodes: NodeItem[]) => void;
}

export const FilePickerModal: React.FC<Props> = ({
  title = 'Adicionar arquivos ao Estúdio',
  multi = true,
  onClose,
  onSelect,
}) => {
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [activeWsId, setActiveWsId] = useState<number | null>(null);
  const [parentId, setParentId] = useState<number | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<NodeItem[]>([]);
  const [selected, setSelected] = useState<Map<number, NodeItem>>(new Map());

  const activeWs = workspaces.find((w) => w.id === activeWsId) ?? null;

  useEffect(() => {
    api.listWorkspaces().then((ws) => {
      setWorkspaces(ws);
      if (ws[0]) setActiveWsId(ws[0].id);
    });
  }, []);

  useEffect(() => {
    if (!activeWsId) return;
    api
      .listNodes(activeWsId, {
        parent_id: search.trim() ? undefined : parentId,
        q: search.trim() || undefined,
        tabular_only: true,
      })
      .then((res) => {
        setItems(res.items);
        setBreadcrumbs(res.breadcrumbs);
      })
      .catch(() => {});
  }, [activeWsId, parentId, search]);

  const goUpOneLevel = () => {
    if (breadcrumbs.length >= 2) {
      setParentId(breadcrumbs[breadcrumbs.length - 2].id);
    } else {
      setParentId(null);
    }
  };

  const toggleItem = (node: NodeItem) => {
    if (node.node_type === 'folder') {
      setParentId(node.id);
      setSearch('');
      return;
    }
    if (!multi) {
      onSelect([node]);
      return;
    }
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(node.id)) next.delete(node.id);
      else next.set(node.id, node);
      return next;
    });
  };

  return (
    <Modal onClose={() => onClose()} className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-2xl h-[74vh] flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#DCE3EB] flex items-center justify-between">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button aria-label="Fechar" onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="w-48 border-r border-[#DCE3EB] p-2 overflow-y-auto space-y-1 bg-slate-50">
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                onClick={() => {
                  setActiveWsId(ws.id);
                  setParentId(null);
                  setBreadcrumbs([]);
                  setSearch('');
                }}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs text-left cursor-pointer ${
                  activeWsId === ws.id
                    ? 'bg-[#ECFEFF] text-[#0E7490] font-medium'
                    : 'text-[#334155] hover:bg-slate-200/60'
                }`}
              >
                {ws.kind === 'private' ? (
                  <Home className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Users className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{ws.name}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 flex flex-col min-w-0">
            {/* Search toolbar */}
            <div className="p-2.5 border-b border-[#DCE3EB] flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome (ex.: rmsd, 300K, rmsf)..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-[#CBD5E1] rounded"
                />
              </div>
            </div>

            {/* Interactive breadcrumb bar */}
            {!search && (
              <div className="px-3 py-1.5 bg-slate-50 border-b border-[#DCE3EB] flex items-center gap-1 text-[11px] overflow-x-auto shrink-0">
                <button
                  onClick={() => setParentId(null)}
                  className={`hover:text-[#0E7490] shrink-0 cursor-pointer ${
                    parentId === null ? 'font-semibold text-[#0F172A]' : 'text-[#475569]'
                  }`}
                >
                  {activeWs?.name || 'Raiz'}
                </button>
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={crumb.id}>
                    <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                    <button
                      onClick={() => setParentId(crumb.id)}
                      className={`hover:text-[#0E7490] shrink-0 cursor-pointer ${
                        idx === breadcrumbs.length - 1 ? 'font-semibold text-[#0F172A]' : 'text-[#475569]'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-[#DCE3EB]">
              {parentId !== null && !search && (
                <button
                  onClick={goUpOneLevel}
                  className="w-full px-3 py-2 flex items-center gap-2 text-left text-xs text-[#475569] hover:bg-slate-50 cursor-pointer"
                >
                  <CornerLeftUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>.. (pasta anterior)</span>
                </button>
              )}
              {items.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">Nenhum arquivo tabular encontrado.</div>
              ) : (
                items.map((item) => {
                  const isSel = selected.has(item.id);
                  return (
                    <button
                      key={item.id}
                      onClick={() => toggleItem(item)}
                      className={`w-full px-3 py-2 flex items-center justify-between text-left text-xs hover:bg-slate-50 cursor-pointer ${
                        isSel ? 'bg-[#ECFEFF]/70' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {item.node_type === 'folder' ? (
                          <Folder className="w-4 h-4 text-amber-600 shrink-0" />
                        ) : (
                          <FileSpreadsheet className="w-4 h-4 text-[#0E7490] shrink-0" />
                        )}
                        <span className="truncate font-medium text-[#0F172A]">
                          {search ? item.path : item.name}
                        </span>
                      </div>
                      {isSel && <Check className="w-4 h-4 text-[#0E7490] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {multi && (
          <div className="px-4 py-3 border-t border-[#DCE3EB] flex items-center justify-between bg-slate-50">
            <span className="text-xs text-[#475569]">{selected.size} arquivo(s) selecionado(s)</span>
            <div className="flex gap-2">
              <button onClick={onClose} className="px-3 py-1.5 text-xs border border-[#CBD5E1] rounded bg-white cursor-pointer">
                Cancelar
              </button>
              <button
                disabled={selected.size === 0}
                onClick={() => onSelect(Array.from(selected.values()))}
                className="px-4 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded disabled:opacity-40 cursor-pointer"
              >
                Adicionar ao gráfico
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
