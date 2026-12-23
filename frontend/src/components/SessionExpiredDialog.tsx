import React, { useState } from 'react';
import { Modal } from './Modal';
import { ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

/** Login por cima da tela atual, para a sessão vencida não descartar o que estava aberto. */
export const SessionExpiredDialog: React.FC = () => {
  const { user, login } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await login(user!.username, password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao entrar');
    }
  };

  return (
    <Modal className="fixed inset-0 bg-slate-900/60 z-[100] flex items-center justify-center p-4">
      <form onSubmit={submit} className="bg-white border border-[#DCE3EB] rounded-lg w-full max-w-sm p-5 space-y-3">
        <h3 className="text-sm font-semibold">Sessão expirada</h3>
        <p className="text-xs text-[#475569]">
          Digite a senha de @{user?.username} para continuar de onde parou. Depois, repita a última ação.
        </p>
        <input
          type="password"
          required
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
        />
        {error && (
          <div className="text-xs text-[#BE123C] bg-rose-50 border border-rose-200 rounded-md px-3 py-2">{error}</div>
        )}
        <div className="flex justify-between">
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="text-xs text-[#475569] underline cursor-pointer"
          >
            Entrar com outra conta
          </button>
          <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-[#0E7490] text-white rounded-md cursor-pointer">
            Entrar
          </button>
        </div>
      </form>
    </Modal>
  );
};
