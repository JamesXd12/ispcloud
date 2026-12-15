import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Icon } from '@/components/Icon';

/** Mantiene el foco dentro del panel, cierra con Escape y devuelve el foco al cerrar. */
function useFocusTrap(ref: RefObject<HTMLElement>, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus], input:not([type=hidden]), select, textarea');
    (first ?? ref.current)?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (!ref.current || !ref.current.contains(document.activeElement) && document.activeElement !== document.body) return;
      if (event.key === 'Escape') { event.stopPropagation(); closeRef.current(); }
      if (event.key === 'Tab') {
        const focusable = Array.from(ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]'));
        const firstItem = focusable[0]; const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === firstItem) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); firstItem?.focus(); }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => { window.removeEventListener('keydown', handleKey); previousFocus?.focus(); };
  }, [ref]);
}

export function Modal({ title, subtitle, onClose, children, size = 'md' }: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode; size?: 'sm' | 'md' }) {
  const ref = useRef<HTMLElement>(null);
  useFocusTrap(ref, onClose);
  return <div className="overlay modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={ref} className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby="modal-title" tabIndex={-1}>
      <header className="modal-header">
        <div><h2 id="modal-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Cerrar"><Icon name="x" /></button>
      </header>
      {children}
    </section>
  </div>;
}

/** Confirmación antes de una acción destructiva (eliminar). */
export function ConfirmDialog({ title, text, confirmLabel = 'Eliminar', onConfirm, onClose }: { title: string; text: ReactNode; confirmLabel?: string; onConfirm: () => void; onClose: () => void }) {
  return <Modal title={title} onClose={onClose} size="sm">
    <div className="confirm-body">
      <span className="confirm-icon" aria-hidden="true"><Icon name="trash" size={20} /></span>
      <p>{text}</p>
    </div>
    <footer className="form-footer confirm-footer">
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
      <button type="button" className="btn btn-danger" data-autofocus onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
    </footer>
  </Modal>;
}

/** Panel lateral para ver detalles sin salir del listado. */
export function Drawer({ title, header, onClose, children, footer }: { title: string; header?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useFocusTrap(ref, onClose);
  return <div className="overlay drawer-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside ref={ref} className="drawer" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
      <header className="drawer-header">
        {header ?? <h2>{title}</h2>}
        <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Cerrar panel"><Icon name="x" /></button>
      </header>
      <div className="drawer-body">{children}</div>
      {footer && <footer className="drawer-footer">{footer}</footer>}
    </aside>
  </div>;
}
