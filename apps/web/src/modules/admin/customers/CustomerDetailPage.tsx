import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { InvoiceForm } from '@/components/BillingForms';
import { ConnectionCard } from '@/components/ConnectionCard';
import { CutDialog } from '@/components/CutDialog';
import { Icon, type IconName } from '@/components/Icon';
import { CustomerForm, PaymentForm, ServiceForm } from '@/components/RecordForms';
import { TaskBoard } from '@/components/TaskBoard';
import { Avatar, Badge, CustomerStatusBadge, DataTable, EmptyState, InfoList, Panel } from '@/components/ui';
import { customerStatus, invoiceStatus } from '@/lib/labels';
import { formatDate, formatPeriod, money, whatsappUrl } from '@/lib/format';
import { useAccounts } from '@/lib/insights';
import { useAppData } from '@/lib/useAppData';
import { formatLatLng } from '@/lib/geo';
import { DocumentsSection, PhotosSection } from '@/modules/admin/customers/profile/AttachmentsSection';
import { HistorySection } from '@/modules/admin/customers/profile/HistorySection';
import { LocationSection } from '@/modules/admin/customers/profile/LocationSection';
import { NotesSection } from '@/modules/admin/customers/profile/NotesSection';
import type { CutEventType, Invoice, Payment, Service } from '@/types';

type CustomerTab = 'resumen' | 'informacion' | 'fotos' | 'documentos' | 'ubicacion' | 'cobros' | 'tareas' | 'historial';
const tabs: { id: CustomerTab; label: string; icon: IconName }[] = [
  { id: 'resumen', label: 'Resumen', icon: 'user' },
  { id: 'informacion', label: 'Información adicional', icon: 'note' },
  { id: 'fotos', label: 'Fotografías', icon: 'image' },
  { id: 'documentos', label: 'Documentos', icon: 'file' },
  { id: 'ubicacion', label: 'Ubicación', icon: 'mapPin' },
  { id: 'cobros', label: 'Facturas y pagos', icon: 'wallet' },
  { id: 'tareas', label: 'Tareas', icon: 'calendar' },
  { id: 'historial', label: 'Historial', icon: 'history' },
];
const isTab = (value: string | null): value is CustomerTab => tabs.some(item => item.id === value);

export default function CustomerDetailPage() {
  const { customerId = '' } = useParams();
  const { invoices, payments, tasks, customerNotes, attachments } = useAppData();
  const account = useAccounts().find(item => item.customer.id === customerId);
  // La pestaña vive en la URL (?seccion=fotos): recargar o volver atrás conserva dónde estabas.
  const [params, setParams] = useSearchParams();
  const requested = params.get('seccion');
  const tab: CustomerTab = isTab(requested) ? requested : 'resumen';
  const setTab = (next: CustomerTab) => setParams(next === 'resumen' ? {} : { seccion: next }, { replace: true });
  const [dialog, setDialog] = useState<'edit' | 'pay' | 'service' | 'invoice' | CutEventType | null>(null);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);

  if (!account) return <EmptyState icon="users" title="Cliente no encontrado" text="Puede que el registro ya no exista en este navegador." action={<Link className="btn btn-secondary" to="/admin/clientes">Volver a clientes</Link>} />;

  const { customer, plan, services, debt, pendingCut, overdueInvoices } = account;
  const customerInvoices = invoices.filter(item => item.customerId === customer.id).sort((a, b) => b.period.localeCompare(a.period));
  const customerPayments = payments.filter(item => item.customerId === customer.id).sort((a, b) => b.date.localeCompare(a.date));
  const activeTasks = tasks.filter(item => item.customerId === customer.id && item.status !== 'completada').length;
  const notes = customerNotes.filter(item => item.customerId === customer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const files = attachments.filter(item => item.customerId === customer.id);
  const photoCount = files.filter(item => item.kind === 'foto').length;
  const documentCount = files.length - photoCount;
  const located = customer.lat !== undefined && customer.lng !== undefined;
  const counts: Partial<Record<CustomerTab, number>> = { informacion: notes.length, fotos: photoCount, documentos: documentCount, tareas: activeTasks };

  return <>
    <Link className="back-link" to="/admin/clientes"><Icon name="chevronLeft" size={16} />Clientes</Link>
    <header className="profile-header">
      <Avatar name={customer.name} tone={customerStatus[customer.status]?.tone} />
      <div className="profile-title">
        <h1>{customer.name} <CustomerStatusBadge status={customer.status} />{pendingCut && <span className="badge warn">Por cortar</span>}</h1>
        <p>{customer.code} · {customer.identification ?? 'Sin cédula/RUC'} · {customer.city}</p>
      </div>
      <div className="page-actions">
        <a className="btn btn-ghost btn-icon" href={`tel:${customer.phone}`} aria-label="Llamar"><Icon name="phone" /></a>
        <a className="btn btn-ghost btn-icon" href={whatsappUrl(customer.phone)} target="_blank" rel="noreferrer" aria-label="WhatsApp"><Icon name="message" /></a>
        <button data-write className="btn btn-secondary" onClick={() => setDialog('edit')}><Icon name="edit" size={16} />Editar</button>
        {customer.status === 'activo' && <button data-write className="btn btn-danger-soft" onClick={() => setDialog('suspension')}><Icon name="power" size={16} />Suspender</button>}
        {customer.status === 'suspendido' && <button data-write className="btn btn-secondary" onClick={() => setDialog('reconexion')}><Icon name="plug" size={16} />Reconectar</button>}
        <button data-write className="btn btn-primary" onClick={() => setDialog('pay')}><Icon name="wallet" size={16} />Cobrar</button>
      </div>
    </header>

    <nav className="tabs" role="tablist" aria-label="Secciones de la ficha">
      {tabs.map(item => <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>
        <Icon name={item.icon} size={15} />{item.label}{(counts[item.id] ?? 0) > 0 && <span className="tab-count">{counts[item.id]}</span>}
        {item.id === 'ubicacion' && !located && <span className="tab-dot" title="Sin coordenadas" />}
      </button>)}
    </nav>

    <section className="tab-panel" role="tabpanel" key={tab}>
      {tab === 'resumen' && <div className="detail-grid">
        <Panel title="Cuenta" icon="wallet">
          <div className={`balance ${debt > 0 ? 'bad' : 'ok'}`}><span>Saldo pendiente</span><strong>{money(debt)}</strong>
            <small>{overdueInvoices ? `${overdueInvoices} ${overdueInvoices === 1 ? 'factura vencida' : 'facturas vencidas'}` : debt > 0 ? 'Factura del mes por pagar' : 'Al día'}</small></div>
          <InfoList items={[
            ['Plan', plan ? `${plan.name} · ${plan.downMbps}/${plan.upMbps} Mbps` : 'Sin plan'],
            ['Precio mensual', plan ? money(plan.price) : '—'],
            ['Fecha límite de pago', formatDate(customer.nextCutDate)],
            ['Etiquetas', customer.tags?.length ? <span className="tag-list">{customer.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</span> : '—'],
          ]} />
        </Panel>
        <Panel title="Contacto" icon="mapPin">
          <InfoList items={[
            ['Teléfono', <a href={`tel:${customer.phone}`}>{customer.phone}</a>],
            ['Correo', customer.email ?? '—'],
            ['Dirección', customer.address ?? '—'],
            ['Sector', customer.sector ? `${customer.sector}, ${customer.city}` : customer.city],
            ['Ubicación', located ? <button className="link-button link-accent" onClick={() => setTab('ubicacion')}>{formatLatLng({ lat: customer.lat!, lng: customer.lng! })}</button>
              : <button data-write className="link-button link-accent" onClick={() => setTab('ubicacion')}>Registrar coordenadas</button>],
          ]} />
        </Panel>
        <Panel title="Expediente" icon="layers" className="span-2">
          <div className="dossier-grid">
            <DossierCard icon="note" label="Notas" value={notes.length} onClick={() => setTab('informacion')} />
            <DossierCard icon="image" label="Fotografías" value={photoCount} onClick={() => setTab('fotos')} />
            <DossierCard icon="file" label="Documentos" value={documentCount} onClick={() => setTab('documentos')} />
            <DossierCard icon="mapPin" label="Ubicación" value={located ? 'Registrada' : 'Pendiente'} warn={!located} onClick={() => setTab('ubicacion')} />
          </div>
          {notes[0] && <button className="latest-note" onClick={() => setTab('informacion')}><span>Última nota</span>{notes[0].text}</button>}
        </Panel>
        <Panel title="Conexión" icon="router" className="span-2" action={services.length > 0 && <button data-write className="btn btn-ghost btn-sm" onClick={() => setDialog('service')}><Icon name="plus" size={14} />Agregar</button>}>
          {services.length === 0 ? <EmptyState icon="cable" title="Sin conexión registrada" text={customer.status === 'pendiente' ? 'La instalación está pendiente.' : undefined}
            action={<button data-write className="btn btn-secondary btn-sm" onClick={() => setDialog('service')}><Icon name="plus" size={14} />Agregar conexión</button>} /> :
            <div className="connection-grid">{services.map(service => <ConnectionCard key={service.id} service={service} onEdit={() => setEditingService(service)} />)}</div>}
        </Panel>
      </div>}

      {tab === 'informacion' && <NotesSection customerId={customer.id} />}
      {tab === 'fotos' && <PhotosSection customerId={customer.id} />}
      {tab === 'documentos' && <DocumentsSection customerId={customer.id} />}
      {tab === 'ubicacion' && <LocationSection customer={customer} />}

      {tab === 'cobros' && <div className="stack">
        <div className="section-title-row"><h3 className="subsection-title">Facturas</h3><button data-write className="btn btn-ghost btn-sm" onClick={() => setDialog('invoice')}><Icon name="plus" size={14} />Nueva factura</button></div>
        <DataTable<Invoice> rows={customerInvoices} emptyMessage="No hay facturas." columns={[
          { header: 'Factura', render: item => <div className="cell-stack"><span className="mono">{item.id}</span><span>{item.concept ?? 'Mensualidad'}</span></div> },
          { header: 'Periodo', render: item => <span className="capitalize">{formatPeriod(item.period)}</span> },
          { header: 'Vence', render: item => formatDate(item.dueDate) },
          { header: 'Estado', render: item => <Badge tone={invoiceStatus[item.status].tone}>{invoiceStatus[item.status].label}</Badge> },
          { header: 'Monto', align: 'right', render: item => money(item.amount) },
        ]} />
        <h3 className="subsection-title">Pagos</h3>
        <DataTable<Payment> rows={customerPayments} emptyMessage="Todavía no hay pagos registrados." columns={[
          { header: 'Fecha', render: item => formatDate(item.date) },
          { header: 'Factura', render: item => <span className="mono">{item.invoiceId}</span> },
          { header: 'Método', render: item => item.method },
          { header: 'Monto', align: 'right', render: item => money(item.amount) },
          { header: '', align: 'right', render: item => <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditingPayment(item)} aria-label="Editar pago"><Icon name="edit" size={15} /></button> },
        ]} />
      </div>}

      {tab === 'tareas' && <TaskBoard customerId={customer.id} showToolbar={false} />}

      {tab === 'historial' && <HistorySection customerId={customer.id} />}
    </section>

    {dialog === 'edit' && <CustomerForm customer={customer} onClose={() => setDialog(null)} />}
    {dialog === 'pay' && <PaymentForm customerId={customer.id} onClose={() => setDialog(null)} />}
    {dialog === 'invoice' && <InvoiceForm customerId={customer.id} onClose={() => setDialog(null)} />}
    {dialog === 'service' && <ServiceForm customerId={customer.id} onClose={() => setDialog(null)} />}
    {editingService && <ServiceForm service={editingService} customerId={customer.id} onClose={() => setEditingService(null)} />}
    {editingPayment && <PaymentForm payment={editingPayment} customerId={customer.id} onClose={() => setEditingPayment(null)} />}
    {(dialog === 'suspension' || dialog === 'reconexion') && <CutDialog customerId={customer.id} type={dialog} onClose={() => setDialog(null)} />}
  </>;
}

function DossierCard({ icon, label, value, warn, onClick }: { icon: IconName; label: string; value: number | string; warn?: boolean; onClick: () => void }) {
  return <button className={`dossier-card${warn ? ' warn' : ''}`} onClick={onClick}>
    <Icon name={icon} size={18} /><span>{label}</span><b>{value}</b>
  </button>;
}