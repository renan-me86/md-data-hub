import React, { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select, textarea, a[href]';

interface Props extends React.HTMLAttributes<HTMLDivElement> {
  onClose?: () => void;
}

/** Fundo de janela: foco inicial dentro dela, Tab preso nela, Escape fecha e o foco volta ao sair. */
export const Modal: React.FC<Props> = ({ onClose, children, ...props }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = ref.current;
    // autoFocus do conteúdo tem prioridade; senão o primeiro campo, senão o primeiro botão
    if (root && !root.contains(document.activeElement)) {
      (root.querySelector<HTMLElement>('input, select, textarea') ?? root.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    }
    return () => previous?.focus?.();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && onClose) {
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Tab' && ref.current) {
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    }
  };

  return (
    <div {...props} ref={ref} role="dialog" aria-modal="true" tabIndex={-1} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
};
