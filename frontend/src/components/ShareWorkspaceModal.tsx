import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { Trash2, UserPlus, X } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { UserDirectoryItem, WorkspaceItem } from '../types';
import { useAuth } from '../context/AuthContext';

interface Props {
  workspace: WorkspaceItem | null; // null = creating new shared workspace
  onClose: () => void;
  onSaved: (ws: WorkspaceItem) => void;
  onDeleted?: (workspaceId: number) => void;
}

export const ShareWorkspaceModal: React.FC<Props> = ({ workspace, onClose, onSaved, onDeleted }) => {
  const { user } = useAuth();
  const [name, setName] = useState(workspace?.name ?? '');
  const [directory, setDirectory] = useState<UserDirectoryItem[]>([]);
  const [members, setMembers] = useState<{ user_id: number; role: 'viewer' | 'editor' }[]>(
    workspace?.members.map((m) => ({ user_id: m.user_id, role: m.role })) ?? []
  );
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<'viewer' | 'editor'>('editor');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.userDirectory().then(setDirectory).catch(() => {});
  }, []);

  const ownerId = workspace ? workspace.owner_id : user?.id;
  const availableUsers = directory.filter(
    (u) => u.id !== ownerId && !members.some((m) => m.user_id === u.id)
  );

  const addMember = () => {
    const uid = Number(selectedUserId);
    if (!uid) return;
    setMembers((prev) => [...prev, { user_id: uid, role: selectedRole }]);
    setSelectedUserId('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      let saved: WorkspaceItem;
      if (workspace) {
        if (name.trim() !== workspace.name) {
          await api.renameWorkspace(workspace.id, name.trim());
        }
        saved = await api.replaceWorkspaceMembers(workspace.id, members);
      } else {
        saved = await api.createWorkspace(name.trim(), members);
      }
      onSaved(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao salvar diretorio compartilhado');
    } finally {
      setSaving(false);
    }
  };

  const makeOwner = async (userId: number) => {
    if (!workspace) return;
    const who = directory.find((u) => u.id === userId)?.display_name ?? `usuário #${userId}`;
    if (!confirm(`Passar a posse de "${workspace.name}" para ${who}? O dono atual passa a ser editor.`)) return;
    setError(null);
    setSaving(true);
    try {
      await api.transferWorkspace(workspace.id, userId);
      onSaved(workspace);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao transferir a posse');
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!workspace || !confirm(`Excluir o diretorio "${workspace.name}" e todos os seus arquivos?`)) return;
    setSaving(true);
    try {
      await api.deleteWorkspace(workspace.id);
      onDeleted?.(workspace.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao excluir diretorio');
      setSaving(false);
    }
  };

  return (
    <Modal onClose={() => onClose()} className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-lg p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">
            {workspace ? 'Gerenciar diretório compartilhado' : 'Novo diretório compartilhado'}
          </h3>
          <button aria-label="Fechar" onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">Nome do diretório</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ex.: Dinâmica Proteína Spike 300-400K"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1.5">Adicionar membros</label>
            <div className="flex gap-2">
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white"
              >
                <option value="">Selecionar usuário...</option>
                {availableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.display_name} (@{u.username})
                  </option>
                ))}
              </select>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as 'viewer' | 'editor')}
                className="w-32 px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white"
              >
                <option value="editor">Editor</option>
                <option value="viewer">Leitor</option>
              </select>
              <button
                type="button"
                onClick={addMember}
                disabled={!selectedUserId}
                className="px-3 py-1.5 text-xs font-medium bg-slate-800 text-white rounded-md hover:bg-slate-700 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Incluir</span>
              </button>
            </div>
          </div>

          <div className="border border-[#DCE3EB] rounded-md divide-y divide-[#DCE3EB] max-h-48 overflow-y-auto">
            {members.length === 0 ? (
              <div className="p-3 text-xs text-[#64748B]">
                Nenhum membro selecionado ainda. Você pode adicionar colegas agora ou depois.
              </div>
            ) : (
              members.map((m) => {
                const info = directory.find((u) => u.id === m.user_id);
                return (
                  <div key={m.user_id} className="px-3 py-2 flex items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium text-xs truncate">
                        {info ? info.display_name : `Usuário #${m.user_id}`}
                      </div>
                      {info && <div className="text-[11px] text-[#64748B] mono-data">@{info.username}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={m.role}
                        onChange={(e) =>
                          setMembers((prev) =>
                            prev.map((x) =>
                              x.user_id === m.user_id ? { ...x, role: e.target.value as 'viewer' | 'editor' } : x
                            )
                          )
                        }
                        className="px-2 py-1 text-xs border border-[#CBD5E1] rounded bg-white"
                      >
                        <option value="editor">Editor (ler + enviar)</option>
                        <option value="viewer">Leitor (somente ler)</option>
                      </select>
                      {user?.id === ownerId && workspace?.members.some((x) => x.user_id === m.user_id) && (
                        <button
                          type="button"
                          onClick={() => makeOwner(m.user_id)}
                          disabled={saving}
                          className="text-[11px] text-[#0E7490] underline cursor-pointer"
                        >
                          Tornar dono
                        </button>
                      )}
                      <button aria-label="Remover membro"
                        type="button"
                        onClick={() => setMembers((prev) => prev.filter((x) => x.user_id !== m.user_id))}
                        className="text-slate-400 hover:text-[#BE123C] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {error && (
            <div className="text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{error}</div>
          )}

          <div className="flex items-center justify-between pt-2">
            {workspace ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#BE123C] border border-rose-200 rounded-md hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir diretório</span>
              </button>
            ) : (
              <div />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded-md hover:bg-[#155E75] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Salvando...' : workspace ? 'Salvar alterações' : 'Criar diretório'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
};
