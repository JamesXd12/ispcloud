import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConnectionCard } from '@/components/ConnectionCard';
import { CutDialog } from '@/components/CutDialog';
import { Icon } from '@/components/Icon';
import { Drawer } from '@/components/overlays';
import { CustomerForm, PaymentForm, ServiceForm } from '@/components/RecordForms';
import { Avatar, CustomerStatusBadge, InfoList } from '@/components/ui';
import { customerStatus } from '@/lib/labels';
import { formatDate, formatDateTime, money, relativeDay, whatsappUrl } from '@/lib/format';
import { useAccounts } from '@/lib/insights';
import { useAppData } from '@/lib/useAppData';
import type { CutEventType, Service } from '@/types';

/** Vista rápida del cliente sin salir del listado. */
export function CustomerDrawer({ customerId, onClose }: { customerId: string; onClose: () => void }) {
  const account = useAccounts().find(item => item.customer.id === customerId);
  const { cutEvents } = useAppData();
  const [dialog, setDialog] = useState<'edit' | 'pay' | 'service' | CutEventType | null>(null);
  const [editingService, setEditingService] = useState<Service | null>(null);
  if (!account) return null;
  const { customer, plan, services, debt, overdueInvoices, pendingCut } = account;
  const history = cutEvents.filter(event => event.customerId === customer.id).slice(0, 3);
  const canSuspend = customer.status === 'activo';

  return <>
    <Drawer title={customer.name} onClose={onClose}
      header={<div className="drawer-identity">
        <Avatar name={customer.name} tone={customerStatus[customer.status]?.tone} />
        <div><h2>{customer.name}</h2><span>{customer.code}{customer.identification ? ` · ${customer.identification}` : ''}</span></div>
        <CustomerStatusBadge status={customer.status} />
      </div>}
      footer={<>
        <Link className="btn btn-ghost" to={`/admin/clientes/${customer.id}`}>Ficha completa <Icon name="chevronRight" size={15} /></Link>
        {customer.status === 'suspendido' && <button data-write className="btn btn-primary" onClick={() => setDialog('reconexion')}><Icon name="plug" size={16} />Reconectar</button>}
        {canSuspend && <button data-write className="btn btn-danger-soft" onClick={() => setDialog('suspension')}><Icon name="power" size={16} />Suspender</button>}
      </>}>

      <div className="quick-actions">
        <a className="quick-action" href={`tel:${customer.phone}`}><Icon name="phone" />Llamar</a>
        <a className="quick-action" href={whatsappUrl(customer.phone)} target="_blank" rel="noreferrer"><Icon name="message" />WhatsApp</a>
        <button data-write className="quick-action" onClick={() => setDialog('pay')}><Icon name="wallet" />Cobrar</button>
        <button data-write className="quick-action" onClick={() => setDialog('edit')}><Icon name="edit" />Editar</button>
      </div>

      {debt > 0 && <div className={`callout ${pendingCut ? 'warn' : 'info'}`}>
        <Icon name={pendingCut ? 'alert' : 'wallet'} size={18} />
        <div>
          <strong>Saldo pendiente {money(debt)}</strong>
          <span>{overdueInvoices ? `${overdueInvoices} ${overdueInvoices === 1 ? 'factura vencida' : 'facturas vencidas'}` : 'Factura del mes por pagar'}{customer.nextCutDate ? ` · límite ${relativeDay(customer.nextCutDate).toLowerCase()}` : ''}</span>
        </div>
        {pendingCut && <span className="badge warn">Por cortar</span>}
      </div>}

      <section className="drawer-section">
        <h3>Plan contratado</h3>
        <div className="plan-line">
          <div><strong>{plan?.name ?? 'Sin plan'}</strong>{plan && <span>{plan.downMbps}/{plan.upMbps} Mbps</span>}</div>
          <b>{plan ? `${money(plan.price)}` : '—'}<small>/mes</small></b>
        </div>
      </section>

      <section className="drawer-section">
        <h3>Contacto</h3>
        <InfoList items={[
          ['Teléfono', <a href={`tel:${customer.phone}`}>{customer.phone}</a>],
          ['Correo', customer.email ?? '—'],
          ['Dirección', customer.address ?? '—'],
          ['Ciudad', customer.city],
          ['Fecha límite de pago', formatDate(customer.nextCutDate)],
        ]} />
      </section>

      <section className="drawer-section">
        <div className="section-title-row"><h3>Conexión y equipos</h3><button data-write className="btn btn-ghost btn-sm" onClick={() => setDialog('service')}><Icon name="plus" size={14} />Agregar</button></div>
        {services.length === 0 ? <p className="muted">{customer.status === 'pendiente' ? 'Instalación pendiente: aún no hay equipos registrados.' : 'Sin conexiones registradas.'}</p> :
          services.map(service => <ConnectionCard key={service.id} service={service} onEdit={() => setEditingService(service)} />)}
      </section>

      {history.length > 0 && <section className="drawer-section">
        <h3>Últimos cortes</h3>
        <ul className="mini-timeline">{history.map(event => <li key={event.id} className={event.type}>
          <span className="dot" /><div><strong>{event.type === 'suspension' ? 'Suspensión' : 'Reconexión'}</strong> · {event.reason}<span>{formatDateTime(event.date)} · {event.user}</span></div>
        </li>)}</ul>
      </section>}
    </Drawer>

    {dialog === 'edit' && <CustomerForm customer={customer} onClose={() => setDialog(null)} />}
    {dialog === 'pay' && <PaymentForm customerId={customer.id} onClose={() => setDialog(null)} />}
    {dialog === 'service' && <ServiceForm customerId={customer.id} onClose={() => setDialog(null)} />}
    {editingService && <ServiceForm service={editingService} customerId={customer.id} onClose={() => setEditingService(null)} />}
    {(dialog === 'suspension' || dialog === 'reconexion') && <CutDialog customerId={customer.id} type={dialog} onClose={() => setDialog(null)} />}
  </>;
}
