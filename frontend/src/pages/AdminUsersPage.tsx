import React, { useEffect, useState } from 'react';
import { KeyRound, Shield, Trash2, UserCheck, UserPlus, UserX } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { OwnedWorkspace, UserAdminItem, UserDirectoryItem } from '../types';
import { TransferPanel } from '../components/TransferPanel';
import { useAuth } from '../context/AuthContext';

export const AdminUsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserAdminItem[]>([]);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [blocked, setBlocked] = useState<{ user: UserAdminItem; workspaces: OwnedWorkspace[] } | null>(null);
  const [directory, setDirectory] = useState<UserDirectoryItem[]>([]);

  const showOwned = async (u: UserAdminItem) => {
    const [workspaces, dir] = await Promise.all([api.ownedWorkspaces(u.id), api.userDirectory()]);
    setDirectory(dir);
    setBlocked(workspaces.length ? { user: u, workspaces } : null);
  };

  const transfer = async (workspaceId: number, userId: number) => {
    if (!blocked) return;
    setError(null);
    try {
      await api.transferWorkspace(workspaceId, userId);
      await showOwned(blocked.user);
      setNotice('Posse transferida.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao transferir a posse');
    }
  };

  const load = async () => {
    try {
      setUsers(await api.listUsers());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao listar usuarios');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.createUser({ username: username.trim(), display_name: displayName.trim(), password, role });
      setUsername('');
      setDisplayName('');
      setPassword('');
      setRole('user');
      setNotice('Usuário cadastrado com sua pasta Home pronta.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao criar usuario');
    }
  };

  const toggleActive = async (u: UserAdminItem) => {
    setError(null);
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao atualizar usuario');
    }
  };

  const resetPassword = async (u: UserAdminItem) => {
    const newPw = prompt(`Nova senha para ${u.display_name} (@${u.username}) (mínimo 4 caracteres):`);
    if (!newPw || newPw.length < 4) return;
    setError(null);
    try {
      await api.updateUser(u.id, { password: newPw });
      setNotice(`Senha de @${u.username} redefinida; será trocada no próximo acesso.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao redefinir senha');
    }
  };

  const removeUser = async (u: UserAdminItem) => {
    if (!confirm(`Remover permanentemente @${u.username} e sua pasta Home?`)) return;
    setError(null);
    try {
      await api.deleteUser(u.id);
      setBlocked(null);
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) await showOwned(u);
      setError(err instanceof ApiError ? err.message : 'Erro ao excluir usuario');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-[#0F172A]">Administração de Usuários</h1>
          <p className="text-sm text-[#475569]">
            Cadastre os usuários autorizados do laboratório. Cada conta recebe automaticamente sua pasta Home privada.
          </p>
        </div>

        <form
          onSubmit={handleCreate}
          className="bg-white border border-[#DCE3EB] rounded-lg p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">Usuário (login)</label>
            <input
              type="text"
              required
              pattern="[a-zA-Z0-9._-]+"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="maria.silva"
              className="w-full px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">Nome de exibição</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Maria Silva"
              className="w-full px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">Senha inicial</label>
            <input
              type="password"
              required
              minLength={4}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="mín. 4 caracteres"
              className="w-full px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1">Papel</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'user' | 'admin')}
              className="w-full px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded-md bg-white"
            >
              <option value="user">Pesquisador</option>
              <option value="admin">Administrador</option>
            </select>
          </div>
          <button
            type="submit"
            className="h-[34px] px-4 rounded-md bg-[#0E7490] hover:bg-[#155E75] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Cadastrar</span>
          </button>
        </form>

        {error && (
          <div className="text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{error}</div>
        )}
        {notice && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
            {notice}
          </div>
        )}

        {blocked && (
          <TransferPanel
            username={blocked.user.username}
            workspaces={blocked.workspaces}
            candidates={directory.filter((u) => u.id !== blocked.user.id && u.id !== currentUser?.id)}
            onTransfer={transfer}
            onClose={() => setBlocked(null)}
          />
        )}

        <div className="bg-white border border-[#DCE3EB] rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-[#DCE3EB] text-xs text-[#475569]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Nome</th>
                <th className="py-2.5 px-4 font-medium">Login</th>
                <th className="py-2.5 px-4 font-medium">Papel</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EB]">
              {users.map((u) => {
                const isSelf = u.id === currentUser?.id;
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-[#0F172A]">{u.display_name}</td>
                    <td className="py-2.5 px-4 mono-data text-xs text-[#475569]">@{u.username}</td>
                    <td className="py-2.5 px-4">
                      {u.role === 'admin' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded bg-cyan-50 text-[#0E7490] border border-cyan-200">
                          <Shield className="w-3 h-3" /> Admin
                        </span>
                      ) : (
                        <span className="text-xs text-[#475569]">Pesquisador</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      {u.is_active ? (
                        <span className="text-xs text-emerald-700 font-medium">Ativo</span>
                      ) : (
                        <span className="text-xs text-[#BE123C] font-medium">Desativado</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-1.5">
                      {!isSelf && <button
                        onClick={() => resetPassword(u)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-[#DCE3EB] rounded hover:bg-slate-100 cursor-pointer"
                        title="Redefinir senha"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Senha</span>
                      </button>}
                      {!isSelf && (
                        <>
                          <button
                            onClick={() => toggleActive(u)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-[#DCE3EB] rounded hover:bg-slate-100 cursor-pointer"
                            title={u.is_active ? 'Desativar' : 'Reativar'}
                          >
                            {u.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                            <span>{u.is_active ? 'Desativar' : 'Ativar'}</span>
                          </button>
                          <button
                            onClick={() => removeUser(u)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#BE123C] border border-rose-200 rounded hover:bg-rose-50 cursor-pointer"
                            title="Excluir"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
