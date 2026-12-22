import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';

const dirtySources = new Set<symbol>();

export const UNSAVED_MESSAGE = 'Há alterações não salvas. Sair e descartá-las?';

/** Usado por quem sai da página sem passar pelo roteador (ex.: botão Sair). */
export const hasUnsaved = () => dirtySources.size > 0;

/** Avisa antes de recarregar, fechar a aba ou navegar para outra página com trabalho não salvo. */
export function useUnsavedGuard(dirty: boolean): void {
  const id = useRef(Symbol('unsaved'));

  useEffect(() => {
    if (!dirty) return;
    const key = id.current;
    dirtySources.add(key);
    const warn = (e: BeforeUnloadEvent) => {
      if (!dirtySources.has(key)) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      dirtySources.delete(key);
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);

  // Só bloqueia troca de página: mudar apenas a query (?project=) mantém o que está na tela
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(UNSAVED_MESSAGE)) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
}
