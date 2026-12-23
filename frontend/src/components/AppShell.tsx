import React, { useState } from 'react';
import { Modal } from './Modal';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  BookmarkCheck,
  FolderOpen,
  KeyRound,
  LineChart,
  LogOut,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../api/client';
import { hasUnsaved, UNSAVED_MESSAGE } from '../lib/unsaved';
import { ThemeToggle } from './ThemeToggle';

export const AppShell: React.FC = () => {
  const { user, logout } = useAuth();
  const [pwOpen, setPwOpen] = useState(false);
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleChangePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    try {
      await api.changePassword(currPw, newPw);
      setPwMsg({ kind: 'ok', text: 'Senha alterada com sucesso.' });
      setCurrPw('');
      setNewPw('');
    } catch (err) {
      setPwMsg({ kind: 'err', text: err instanceof ApiError ? err.message : 'Erro ao alterar senha' });
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#ECFEFF] text-[#0E7490] border-l-2 border-[#0E7490]'
        : 'text-[#334155] hover:bg-slate-100'
    }`;

  return (
    <div className="h-screen flex overflow-hidden bg-[#F6F8FA]">
      <aside className="w-[228px] shrink-0 bg-white border-r border-[#DCE3EB] flex flex-col justify-between">
        <div>
          <div className="h-14 px-4 flex items-center gap-2.5 border-b border-[#DCE3EB]">
            <div className="w-8 h-8 rounded-md bg-[#0E7490] flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#0F172A] truncate">MD Data Hub</div>
              <div className="text-[11px] text-[#64748B] truncate">Repositório & Gráficos</div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            <NavLink to="/files" className={navLinkClass}>
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>Arquivos</span>
            </NavLink>
            <NavLink to="/studio" className={navLinkClass}>
              <LineChart className="w-4 h-4 shrink-0" />
              <span>Estúdio de Gráficos</span>
            </NavLink>
            <NavLink to="/projects" className={navLinkClass}>
              <BookmarkCheck className="w-4 h-4 shrink-0" />
              <span>Projetos Salvos</span>
            </NavLink>
            {user?.role === 'admin' && (
              <NavLink to="/admin/users" className={navLinkClass}>
                <Users className="w-4 h-4 shrink-0" />
                <span>Usuários</span>
              </NavLink>
            )}
          </nav>
        </div>

        <div className="p-3 border-t border-[#DCE3EB] space-y-2">
          <div className="px-2 py-1">
            <div className="text-xs font-semibold text-[#0F172A] truncate">{user?.display_name}</div>
            <div className="text-[11px] text-[#64748B] mono-data truncate">
              @{user?.username} {user?.role === 'admin' ? '(admin)' : ''}
            </div>
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={() => {
                setPwMsg(null);
                setPwOpen(true);
              }}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#334155] border border-[#DCE3EB] rounded-md hover:bg-slate-50 cursor-pointer"
              title="Alterar senha"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Senha</span>
            </button>
            <button
              onClick={() => {
                if (!hasUnsaved() || window.confirm(UNSAVED_MESSAGE)) logout();
              }}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#BE123C] border border-rose-200 rounded-md hover:bg-rose-50 cursor-pointer"
              title="Sair"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>
          <ThemeToggle withLabel className="w-full" />
        </div>
      </aside>

      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <Outlet />
      </main>

      {pwOpen && (
        <Modal onClose={() => setPwOpen(false)} className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold">Alterar senha</h3>
              <button aria-label="Fechar" onClick={() => setPwOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleChangePw} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Senha atual</label>
                <input
                  type="password"
                  required
                  value={currPw}
                  onChange={(e) => setCurrPw(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Nova senha</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
                />
              </div>
              {pwMsg && (
                <div
                  className={`text-xs px-3 py-2 rounded-md border ${
                    pwMsg.kind === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-[#BE123C] border-rose-200'
                  }`}
                >
                  {pwMsg.text}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded-md hover:bg-[#155E75] cursor-pointer"
                >
                  Salvar nova senha
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
};
