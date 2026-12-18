import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export const ThemeToggle: React.FC<{ className?: string; withLabel?: boolean }> = ({ className = '', withLabel }) => {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={dark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      aria-label={dark ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#334155] border border-[#DCE3EB] rounded-md hover:bg-slate-50 cursor-pointer ${className}`}
    >
      {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
      {withLabel && <span>{dark ? 'Claro' : 'Escuro'}</span>}
    </button>
  );
};
