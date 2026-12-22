import React, { useState } from 'react';
import type { OwnedWorkspace, UserDirectoryItem } from '../types';

interface Props {
  username: string;
  workspaces: OwnedWorkspace[];
  candidates: UserDirectoryItem[]; // usuários ativos, sem o dono atual e sem o admin logado
  onTransfer: (workspaceId: number, userId: number) => void;
  onClose: () => void;
}

/** Aparece quando a exclusão é recusada porque o usuário ainda é dono de diretórios compartilhados. */
export const TransferPanel: React.FC<Props> = ({ username, workspaces, candidates, onTransfer, onClose }) => {
  const [chosen, setChosen] = useState<Record<number, string>>({});
  return (
    <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 space-y-2 text-xs text-amber-900">
      <div className="flex justify-between gap-2">
        <span>Transfira os diretórios de @{username} e depois clique em excluir de novo.</span>
        <button onClick={onClose} className="underline cursor-pointer">
          Fechar
        </button>
      </div>
      {workspaces.map((ws) => (
        <div key={ws.id} className="flex items-center gap-2">
          <span className="font-medium flex-1 truncate">{ws.name}</span>
          <select
            value={chosen[ws.id] ?? ''}
            onChange={(e) => setChosen((c) => ({ ...c, [ws.id]: e.target.value }))}
            className="px-2 py-1 border border-[#CBD5E1] rounded bg-white"
          >
            <option value="">Novo dono...</option>
            {candidates.map((u) => (
              <option key={u.id} value={u.id}>
                {u.display_name}
                {ws.members.some((m) => m.user_id === u.id) ? ' (membro)' : ''}
              </option>
            ))}
          </select>
          <button
            disabled={!chosen[ws.id]}
            onClick={() => onTransfer(ws.id, Number(chosen[ws.id]))}
            className="px-2 py-1 bg-slate-800 text-white rounded disabled:opacity-40 cursor-pointer"
          >
            Transferir
          </button>
        </div>
      ))}
    </div>
  );
};
