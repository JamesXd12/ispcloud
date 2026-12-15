import type { ReactNode } from 'react';

/** Etiqueta de formulario con ayuda opcional y el error del campo que devolvió la API. */
export function Field({ label, error, optional, hint, children }: { label: string; error?: string; optional?: boolean; hint?: ReactNode; children: ReactNode }) {
  return <label className={error ? 'has-error' : undefined}>
    {label}{optional && <span className="optional"> opcional</span>}
    {children}
    {hint && !error && <span className="field-hint">{hint}</span>}
    {error && <span className="field-error" role="alert">{error}</span>}
  </label>;
}

/** Errores de la API → mensaje general: si ya se ven junto a un campo, solo se pide revisarlos. */
export function formErrorMessage(fields: Record<string, string>, message: string) {
  return Object.keys(fields).some(key => key !== '_') ? 'Revisa los campos marcados.' : message;
}
