import React, { useState } from 'react';
import { Activity, Lock, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../api/client';
import { ThemeToggle } from '../components/ThemeToggle';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Nao foi possivel entrar no sistema');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F6F8FA] relative">
      <ThemeToggle className="absolute top-4 right-4 z-10 bg-white" />
      <div className="hidden lg:flex lg:w-[44%] bg-[#0F172A] text-slate-100 flex-col justify-between p-12 border-r border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0E7490] flex items-center justify-center">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-lg font-semibold tracking-tight">MD Data Hub</div>
              <div className="text-xs text-slate-400">Repositório & Estúdio de Gráficos</div>
            </div>
          </div>

          <h1 className="mt-14 text-3xl font-semibold leading-tight text-white">
            Dados de dinâmica molecular organizados e gráficos ajustados em tempo real.
          </h1>
          <p className="mt-5 text-sm leading-relaxed text-slate-300 max-w-md">
            Guarde réplicas e temperaturas na sua pasta pessoal ou compartilhe com colegas selecionados,
            inspecione arquivos <span className="mono-data text-cyan-300">.dat</span> e{' '}
            <span className="mono-data text-cyan-300">.xvg</span> em tabela e exporte figuras prontas
            para artigo sem reexecutar scripts.
          </p>
        </div>

        <div className="border-t border-slate-800 pt-6 grid grid-cols-3 gap-4 text-xs text-slate-400">
          <div>
            <div className="text-slate-200 font-medium">Acesso restrito</div>
            <div className="mt-1">Home privada e pastas compartilhadas por permissão</div>
          </div>
          <div>
            <div className="text-slate-200 font-medium">Tabela científica</div>
            <div className="mt-1">Leitura instantânea com Polars e AG Grid</div>
          </div>
          <div>
            <div className="text-slate-200 font-medium">Exportação vetorial</div>
            <div className="mt-1">PNG 600 DPI, SVG e PDF fiel ao preview</div>
          </div>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-[#DCE3EB] rounded-lg p-8">
          <div className="flex items-center gap-2.5 lg:hidden mb-6">
            <div className="w-8 h-8 rounded bg-[#0E7490] flex items-center justify-center">
              <Activity className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-base">MD Data Hub</span>
          </div>

          <h2 className="text-xl font-semibold text-[#0F172A]">Entrar</h2>
          <p className="mt-1 text-sm text-[#475569]">
            Use o usuário e a senha cadastrados pelo administrador do grupo.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">Usuário</label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ex.: admin"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/15"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">Senha</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:border-[#0E7490] focus:ring-2 focus:ring-[#0E7490]/15"
                />
              </div>
            </div>

            {error && (
              <div className="text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-md bg-[#0E7490] hover:bg-[#155E75] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {submitting ? 'Entrando...' : 'Entrar no repositório'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
