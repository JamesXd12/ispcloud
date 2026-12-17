import { useState } from 'react';
import { customersApi, plansApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { FormDialog } from '@/components/FormDialog';
import { Field } from '@/components/FormField';
import { Icon } from '@/components/Icon';
import { notify } from '@/components/Toast';
import { decodeText, downloadCsv } from '@/lib/csv';
import { CUSTOMER_COLUMNS, readCustomersCsv, type ImportResult } from '@/lib/customerCsv';
import type { Customer } from '@/types';

const MAX_BYTES = 2_000_000;
const SHOWN_ERRORS = 8;

/** Carga clientes desde un CSV: primero muestra qué se va a importar y solo guarda al confirmar. */
export function ImportCustomers({ customers, onClose, onSaved }: { customers: Customer[]; onClose: () => void; onSaved: () => void }) {
  const { data: plans, error } = useApi(() => plansApi.list(), []);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function read(file?: File) {
    setResult(null);
    if (!file || !plans) return;
    if (file.size > MAX_BYTES) { notify('El archivo supera los 2 MB.', 'bad'); return; }
    if (/\.xlsx?$/i.test(file.name)) { notify('Ese es un libro de Excel. Guárdalo como CSV e inténtalo de nuevo.', 'bad'); return; }
    setResult(readCustomersCsv(decodeText(await file.arrayBuffer()), plans, customers));
  }

  async function save() {
    const { created } = await customersApi.import(result!.customers);
    notify(`${created} ${created === 1 ? 'cliente importado' : 'clientes importados'}`);
    onSaved();
  }

  const ready = result?.customers.length ?? 0;
  return <FormDialog title="Importar clientes" subtitle="En Excel: Guardar como → CSV." submitLabel={ready ? `Importar ${ready}` : 'Importar'} disabled={!ready} onSubmit={save} onClose={onClose}>
    {() => <>
      <p className="muted small dialog-text">La primera fila lleva los títulos; Nombre y Teléfono son obligatorios y el plan debe llamarse igual que en Configuración. Nada se guarda hasta que confirmes. Máximo 1000 clientes por archivo.</p>
      <Field label="Archivo CSV" error={error?.message}><input type="file" accept=".csv,text/csv" disabled={!plans} onChange={event => void read(event.target.files?.[0])} /></Field>
      <button type="button" className="btn btn-ghost btn-sm align-start" onClick={() => downloadCsv([CUSTOMER_COLUMNS], 'plantilla-clientes.csv')}><Icon name="download" size={14} />Descargar plantilla</button>
      {result && <div className="preview" role="status">
        <strong>{ready} {ready === 1 ? 'cliente listo' : 'clientes listos'}{result.errors.length ? ` · ${result.errors.length} con problemas` : ''}</strong>
        {result.errors.length > 0 && <ul>
          {result.errors.slice(0, SHOWN_ERRORS).map(item => <li key={`${item.line}-${item.message}`}>Fila {item.line}: {item.message}</li>)}
          {result.errors.length > SHOWN_ERRORS && <li>y {result.errors.length - SHOWN_ERRORS} más…</li>}
        </ul>}
      </div>}
    </>}
  </FormDialog>;
}
