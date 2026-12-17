import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { ServiceForm } from '@/components/RecordForms';
import { CustomerStatusBadge, DataTable, PageHeader, Panel, SearchInput } from '@/components/ui';
import { notify } from '@/components/Toast';
import { resetDemoData } from '@/lib/repository';
import { normalize } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';
import { EquipmentPanel } from '@/modules/admin/connections/EquipmentPanel';
import type { Service } from '@/types';

/**
 * Conexiones de clientes y equipos de red a los que se asignan (registro administrativo).
 * El inventario monitoreado está en Dispositivos (backend opcional).
 */
export default function ConnectionsPage() {
  const { networkDevices, services, customers } = useAppData();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Service | null>(null);
  const [creating, setCreating] = useState(false);
  const ownerOf = (service: Service) => customers.find(customer => customer.id === service.customerId);
  const rows = services.filter(service => {
    const q = normalize(query);
    return !q || normalize(`${ownerOf(service)?.name ?? ''} ${service.ip} ${service.onu} ${service.serial ?? ''} ${service.mac ?? ''} ${service.pppoeUser ?? ''}`).includes(q);
  });

  return <>
    <PageHeader title="Conexiones de clientes" note="IP, ONU, PPPoE y puerto de cada servicio contratado."
      actions={<button data-write className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />Nueva conexión</button>} />

    <div className="network-layout">
      <div>
        <div className="toolbar">
          <SearchInput value={query} onChange={setQuery} placeholder="Cliente, IP, ONU, serial, MAC o PPPoE" label="Buscar conexiones" />
        </div>
        <DataTable<Service> rows={rows} pageSize={12} emptyMessage="Sin conexiones que coincidan." columns={[
          { header: 'Cliente', sortValue: service => ownerOf(service)?.name ?? '', render: service => { const owner = ownerOf(service); return owner ? <Link className="strong" to={`/admin/clientes?ver=${owner.id}`}>{owner.name}</Link> : '—'; } },
          { header: 'IP', sortValue: service => service.ip, render: service => <span className="mono">{service.ip}</span> },
          { header: 'Tipo', className: 'hide-md', render: service => service.type },
          { header: 'Equipo / puerto', className: 'hide-lg', render: service => <div className="cell-stack"><span>{networkDevices.find(device => device.id === service.deviceId)?.name ?? '—'}</span><span>{service.port ?? ''}</span></div> },
          { header: 'ONU', className: 'hide-md', render: service => service.onu === '-' ? '—' : service.onu },
          { header: 'Estado', render: service => { const owner = ownerOf(service); return owner ? <CustomerStatusBadge status={owner.status} /> : '—'; } },
          { header: '', align: 'right', render: service => <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing(service)} aria-label="Editar conexión"><Icon name="edit" size={15} /></button> },
        ]} />
      </div>
      <div className="stack">
        <EquipmentPanel />
        {!import.meta.env.PROD && <Panel title="Datos de ejemplo" icon="plug">
          <p className="muted small">En modo local las conexiones y equipos son de ejemplo y se guardan en este navegador. El inventario monitoreado está en <Link to="/admin/dispositivos">Dispositivos</Link>.</p>
          <button className="btn btn-ghost btn-sm reset-demo" onClick={() => { if (window.confirm('¿Restablecer todos los datos de ejemplo? Se perderán los cambios hechos en este navegador.')) { resetDemoData(); notify('Datos de ejemplo restablecidos'); } }}>
            <Icon name="refresh" size={14} />Restablecer datos de ejemplo
          </button>
        </Panel>}
      </div>
    </div>

    {(creating || editing) && <ServiceForm service={editing ?? undefined} onClose={() => { setCreating(false); setEditing(null); }} />}
  </>;
}
