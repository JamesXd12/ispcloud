import { Icon } from '@/components/Icon';
import { InfoList, Panel } from '@/components/ui';
import { downloadText } from '@/lib/csv';
import { localDateInput } from '@/lib/format';
import { STORAGE_LIMIT_BYTES } from '@/lib/runtime';
import { useAppData } from '@/lib/useAppData';

/** Respaldo descargable y espacio usado por los datos de la empresa (solo administradores, en la nube). */
export function DataSection() {
  const data = useAppData();
  const json = JSON.stringify(data);
  const used = new TextEncoder().encode(json).byteLength / STORAGE_LIMIT_BYTES * 100;
  return <div className="dash-grid notif-grid">
    <Panel title="Datos de la empresa" icon="layers">
      <InfoList items={[
        ['Clientes', data.customers.length], ['Conexiones', data.services.length], ['Facturas', data.invoices.length],
        ['Pagos', data.payments.length], ['Tareas', data.tasks.length],
        ['Espacio usado', <span key="used" className={used >= 80 ? 'warn-text' : undefined}>{used < 1 ? 'menos de 1' : Math.round(used)} %</span>],
      ]} />
      <p className="muted small panel-note">{used >= 80 ? 'Queda poco espacio: al llegar al 100 % no se podrán guardar cambios.' : 'La versión actual guarda hasta 800 KB de registros por empresa.'}</p>
    </Panel>
    <Panel title="Respaldo" icon="download">
      <p className="muted small">Descarga una copia de todos los registros. Contiene datos personales de tus clientes: guárdala en un lugar seguro. No incluye fotografías ni documentos, y el panel todavía no puede restaurarla por sí solo.</p>
      <footer className="form-footer">
        <button className="btn btn-primary" onClick={() => downloadText(JSON.stringify(data, null, 2), `respaldo-isp-cloud-${localDateInput()}.json`, 'application/json')}><Icon name="download" size={15} />Descargar respaldo</button>
      </footer>
    </Panel>
  </div>;
}
