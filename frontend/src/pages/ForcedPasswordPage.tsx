import React, { useState } from 'react';
import { api, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

/** Tela obrigatória após um administrador redefinir a senha (ou no primeiro acesso com a senha padrão). */
export const ForcedPasswordPage: React.FC = () => {
  const { user, refresh, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== repeat) {
      setError('As duas senhas novas não são iguais.');
      return;
    }
    setError(null);
    try {
      await api.changePassword(current, next);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao alterar senha');
    }
  };

  const fields: [string, string, (v: string) => void][] = [
    ['Senha atual (provisória)', current, setCurrent],
    ['Nova senha (mín. 4 caracteres)', next, setNext],
    ['Repita a nova senha', repeat, setRepeat],
  ];

  return (
    <div className="h-screen flex items-center justify-center bg-[#F6F8FA] p-4">
      <form onSubmit={submit} className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-sm p-5 space-y-3">
        <h1 className="text-sm font-semibold text-[#0F172A]">Escolha uma nova senha</h1>
        <p className="text-xs text-[#475569]">
          A senha de @{user?.username} é provisória (padrão ou redefinida por um administrador).
        </p>
        {fields.map(([label, value, set]) => (
          <label key={label} className="block text-xs font-medium text-[#334155]">
            {label}
            <input
              type="password"
              required
              minLength={label.startsWith('Senha atual') ? 1 : 4}
              value={value}
              onChange={(e) => set(e.target.value)}
              className="mt-1 w-full px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
            />
          </label>
        ))}
        {error && (
          <div className="text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{error}</div>
        )}
        <div className="flex justify-between">
          <button type="button" onClick={logout} className="text-xs text-[#475569] underline cursor-pointer">
            Sair
          </button>
          <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded-md cursor-pointer">
            Salvar
          </button>
        </div>
      </form>
    </div>
  );
};
