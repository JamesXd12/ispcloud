import { useState } from 'react';
import { DropZone } from '@/components/DropZone';
import { FormDialog } from '@/components/RecordForms';
import { Icon } from '@/components/Icon';
import { notify } from '@/components/Toast';
import { CUSTOMER_COLUMNS, readCustomersCsv, type ImportResult } from '@/lib/customerCsv';
import { decodeText, downloadCsv } from '@/lib/csv';
import { importCustomers } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';

const MAX_BYTES = 2_000_000;
const SHOWN_ERRORS = 8;

/** Carga clientes desde un CSV: primero muestra qué se va a importar y solo guarda al confirmar. */
export function ImportCustomers({ onClose }: { onClose: () => void }) {
  const { plans, customers } = useAppData();
  const [result, setResult] = useState<ImportResult & { fileName: string } | null>(null);

  async function read([file]: File[]) {
    if (file.size > MAX_BYTES) { notify('El archivo supera los 2 MB.', 'bad'); return; }
    if (/\.xlsx?$/i.test(file.name)) { notify('Ese es un libro de Excel. Guárdalo como CSV e inténtalo de nuevo.', 'bad'); return; }
    setResult({ ...readCustomersCsv(decodeText(await file.arrayBuffer()), plans, customers), fileName: file.name });
  }

  function confirm() {
    if (!result?.customers.length) return;
    importCustomers(result.customers);
    notify(`${result.customers.length} ${result.customers.length === 1 ? 'cliente importado' : 'clientes importados'}`);
    onClose();
  }

  return <FormDialog title="Importar clientes" subtitle="Desde Excel: Guardar como → CSV." onClose={onClose}>
    <div className="record-form">
      <p className="muted small">La primera fila lleva los títulos. Son obligatorios Nombre, Celular y Ciudad. El plan debe llamarse igual que en Planes. Nada se guarda hasta que confirmes.</p>
      <DropZone title={result ? result.fileName : 'Arrastra el archivo aquí'} hint={result ? 'Puedes elegir otro archivo' : 'Archivo .csv de hasta 2 MB'} accept=".csv,text/csv" onFiles={files => void read(files)} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadCsv([CUSTOMER_COLUMNS], 'plantilla-clientes.csv')}><Icon name="download" size={14} />Descargar plantilla</button>
      {result && <p className="form-hint" role="status"><Icon name={result.customers.length ? 'check' : 'alert'} size={15} />{result.customers.length} {result.customers.length === 1 ? 'cliente listo' : 'clientes listos'} para importar{result.errors.length ? ` · ${result.errors.length} con problemas` : ''}</p>}
      {result && result.errors.length > 0 && <div className="upload-errors" role="alert"><Icon name="alert" size={16} /><ul>
        {result.errors.slice(0, SHOWN_ERRORS).map(error => <li key={`${error.line}-${error.message}`}>Fila {error.line} — {error.message}</li>)}
        {result.errors.length > SHOWN_ERRORS && <li>y {result.errors.length - SHOWN_ERRORS} más…</li>}
      </ul></div>}
      <footer className="form-footer">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn-primary" disabled={!result?.customers.length} onClick={confirm}>{result?.customers.length ? `Importar ${result.customers.length}` : 'Importar'}</button>
      </footer>
    </div>
  </FormDialog>;
}
