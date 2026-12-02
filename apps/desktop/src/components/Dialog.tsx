import React, { useEffect } from 'react';

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Called when the form is submitted (Enter in a single-line field). */
  onSubmit?: () => void;
  width?: number;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

/** Light sheet dialog: grey title strip, white body, buttons bottom right. */
export const Dialog: React.FC<DialogProps> = ({ open, title, onClose, onSubmit, width, actions, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={width ? ({ '--dialog-w': `${width}px` } as React.CSSProperties) : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.();
        }}
      >
        <h2 className="dialog__title">{title}</h2>
        <div className="dialog__body">{children}</div>
        {actions && <div className="dialog__actions">{actions}</div>}
      </form>
    </div>
  );
};
