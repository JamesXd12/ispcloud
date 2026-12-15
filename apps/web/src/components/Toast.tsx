import { useSyncExternalStore } from 'react';
import { Icon } from '@/components/Icon';

interface ToastItem { id: number; message: string; tone: 'ok' | 'bad' }

let toasts: ToastItem[] = [];
let counter = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

/** Muestra un aviso breve en la esquina inferior. */
export function notify(message: string, tone: ToastItem['tone'] = 'ok') {
  const id = ++counter;
  toasts = [...toasts, { id, message, tone }];
  emit();
  setTimeout(() => { toasts = toasts.filter(toast => toast.id !== id); emit(); }, 3800);
}

export function ToastViewport() {
  const items = useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, () => toasts);
  return <div className="toast-viewport" role="status" aria-live="polite">
    {items.map(toast => <div key={toast.id} className={`toast ${toast.tone}`}><Icon name={toast.tone === 'ok' ? 'check' : 'alert'} size={16} />{toast.message}</div>)}
  </div>;
}
