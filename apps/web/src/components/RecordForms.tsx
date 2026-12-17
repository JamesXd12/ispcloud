import { useState, type FormEvent, type ReactNode } from 'react';
import { Modal } from '@/components/overlays';
import { notify } from '@/components/Toast';
import { invoiceBalance, paidByInvoice } from '@/lib/billing';
import { useAppData } from '@/lib/useAppData';
import { isValidEcuadorId, isValidEcuadorPhone, isValidEcuadorRuc, isValidIp } from '@/lib/validation';
import { getCurrentUserName, newId, nextCustomerCode, saveCustomer, savePayment, saveService } from '@/lib/repository';
import { localDateInput, money } from '@/lib/format';
import type { Customer, CustomerStatus, Invoice, Payment, PaymentMethod, Service, ServiceType } from '@/types';

/** Modal con formulario y aviso de demo. Se mantiene el nombre por compatibilidad. */
export function FormDialog({ title, subtitle, onClose, children }: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode }) {
  return <Modal title={title} subtitle={subtitle} onClose={onClose}>
    {children}
    <p className="demo-notice">{import.meta.env.PROD ? 'Los cambios se guardan en la nube de tu empresa.' : 'Modo local: los cambios se guardan solo en este navegador.'}</p>
  </Modal>;
}

export function FormFooter({ onCancel, submitLabel, disabled }: { onCancel: () => void; submitLabel: string; disabled?: boolean }) {
  return <footer className="form-footer">
    <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancelar</button>
    <button className="btn btn-primary" type="submit" disabled={disabled}>{submitLabel}</button>
  </footer>;
}

export function CustomerForm({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved?: (customer: Customer) => void }) {
  const { plans } = useAppData();
  const [error, setError] = useState('');
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [email, setEmail] = useState(customer?.email ?? '');
  const [identification, setIdentification] = useState(customer?.identification ?? '');
  const [city, setCity] = useState(customer?.city ?? '');
  const [address, setAddress] = useState(customer?.address ?? '');
  const [planId, setPlanId] = useState(customer?.planId ?? plans[0]?.id ?? '');
  const [status, setStatus] = useState<CustomerStatus>(customer?.status ?? 'pendiente');
  const [nextCutDate, setNextCutDate] = useState(customer?.nextCutDate ?? '');
  const [tags, setTags] = useState(customer?.tags?.join(', ') ?? '');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    const idValue = identification.trim();
    if (!isValidEcuadorPhone(phone)) return setError('Ingresa un celular ecuatoriano válido, por ejemplo 0991234567.');
    if (idValue && !(isValidEcuadorId(idValue) || isValidEcuadorRuc(idValue))) return setError('La cédula o RUC no tiene un formato o dígito verificador válido.');
    const saved: Customer = {
      ...customer, // conserva sector, referencia y coordenadas, que se editan en la pestaña Ubicación
      id: customer?.id ?? newId('c'), code: customer?.code ?? nextCustomerCode(), name: name.trim(), phone: phone.trim(),
      email: email.trim() || undefined, identification: idValue || undefined, city: city.trim(), address: address.trim() || undefined,
      planId, status, nextCutDate: nextCutDate || undefined, tags: tags.split(',').map(tag => tag.trim()).filter(Boolean),
    };
    saveCustomer(saved);
    notify(customer ? 'Cliente actualizado' : `Cliente ${saved.code} creado`);
    onSaved?.(saved);
    onClose();
  }
  return <FormDialog title={customer ? 'Editar cliente' : 'Nuevo cliente'} subtitle={customer?.code} onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <label>Nombre o razón social<input required value={name} onChange={event => setName(event.target.value)} autoComplete="off" /></label>
      <div className="form-grid">
        <label>Celular<input required inputMode="tel" value={phone} onChange={event => setPhone(event.target.value)} placeholder="0991234567" /></label>
        <label>Cédula o RUC<input inputMode="numeric" value={identification} onChange={event => setIdentification(event.target.value)} /></label>
      </div>
      <div className="form-grid">
        <label>Correo <span className="optional">opcional</span><input type="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label>Ciudad<input required value={city} onChange={event => setCity(event.target.value)} /></label>
      </div>
      <label>Dirección<input value={address} onChange={event => setAddress(event.target.value)} placeholder="Calle, barrio, referencia" /></label>
      <div className="form-grid">
        <label>Plan<select value={planId} onChange={event => setPlanId(event.target.value)}><option value="">Sin plan</option>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name} · {money(plan.price)}</option>)}</select></label>
        <label>Estado<select value={status} onChange={event => setStatus(event.target.value as CustomerStatus)}><option value="pendiente">Pendiente de instalación</option><option value="activo">Activo</option><option value="suspendido">Suspendido</option></select></label>
      </div>
      <div className="form-grid">
        <label>Fecha límite de pago<input type="date" value={nextCutDate} onChange={event => setNextCutDate(event.target.value)} /></label>
        <label>Etiquetas<input value={tags} onChange={event => setTags(event.target.value)} placeholder="VIP, negocio" /></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <FormFooter onCancel={onClose} submitLabel="Guardar cliente" />
    </form>
  </FormDialog>;
}

export function ServiceForm({ service, customerId, onClose }: { service?: Service; customerId?: string; onClose: () => void }) {
  const { customers, networkDevices } = useAppData();
  const [error, setError] = useState('');
  const [owner, setOwner] = useState(service?.customerId ?? customerId ?? customers[0]?.id ?? '');
  const [type, setType] = useState<ServiceType>(service?.type ?? 'Fibra GPON');
  const [ip, setIp] = useState(service?.ip ?? '');
  const [pppoeUser, setPppoeUser] = useState(service?.pppoeUser ?? '');
  const [deviceId, setDeviceId] = useState(service?.deviceId ?? '');
  const [port, setPort] = useState(service?.port ?? '');
  const [onu, setOnu] = useState(service?.onu === '-' ? '' : service?.onu ?? '');
  const [serial, setSerial] = useState(service?.serial ?? '');
  const [mac, setMac] = useState(service?.mac ?? '');
  const [routerModel, setRouterModel] = useState(service?.routerModel ?? '');
  const [installedAt, setInstalledAt] = useState(service?.installedAt ?? localDateInput());
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    if (!isValidIp(ip)) return setError('Ingresa una dirección IPv4 válida.');
    saveService({
      id: service?.id ?? newId('s'), customerId: owner, type, ip: ip.trim(), onu: onu.trim() || '-', serial: serial.trim() || undefined,
      mac: mac.trim() || undefined, installedAt, pppoeUser: pppoeUser.trim() || undefined, deviceId: deviceId || undefined,
      port: port.trim() || undefined, routerModel: routerModel.trim() || undefined,
    });
    notify(service ? 'Conexión actualizada' : 'Conexión agregada');
    onClose();
  }
  return <FormDialog title={service ? 'Editar conexión' : 'Nueva conexión'} onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <label>Cliente<select required disabled={Boolean(customerId)} value={owner} onChange={event => setOwner(event.target.value)}>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.code} · {customer.name}</option>)}</select></label>
      <fieldset className="form-section"><legend>Conexión</legend>
        <div className="form-grid">
          <label>Tipo<select value={type} onChange={event => setType(event.target.value as ServiceType)}><option>Fibra GPON</option><option>Radio</option><option>IPTV</option></select></label>
          <label>Dirección IP<input required value={ip} onChange={event => setIp(event.target.value)} placeholder="10.10.1.20" inputMode="decimal" /></label>
        </div>
        <div className="form-grid">
          <label>Equipo de red<select value={deviceId} onChange={event => setDeviceId(event.target.value)}><option value="">Sin asignar</option>{networkDevices.map(device => <option key={device.id} value={device.id}>{device.name} ({device.vendor})</option>)}</select></label>
          <label>Puerto PON / sector<input value={port} onChange={event => setPort(event.target.value)} placeholder="0/1/3" /></label>
        </div>
        <label>Usuario PPPoE <span className="optional">opcional</span><input value={pppoeUser} onChange={event => setPppoeUser(event.target.value)} /></label>
      </fieldset>
      <fieldset className="form-section"><legend>Equipos en el cliente</legend>
        <div className="form-grid">
          <label>ONU<input value={onu} onChange={event => setOnu(event.target.value)} placeholder="ONU-0001" /></label>
          <label>Serial<input value={serial} onChange={event => setSerial(event.target.value)} /></label>
        </div>
        <div className="form-grid">
          <label>MAC<input value={mac} onChange={event => setMac(event.target.value)} placeholder="A4:5E:60:00:00:00" /></label>
          <label>Router / CPE<input value={routerModel} onChange={event => setRouterModel(event.target.value)} /></label>
        </div>
        <label>Fecha de instalación<input required type="date" value={installedAt} onChange={event => setInstalledAt(event.target.value)} /></label>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <FormFooter onCancel={onClose} submitLabel="Guardar conexión" />
    </form>
  </FormDialog>;
}

export function PaymentForm({ customerId, invoiceId: requestedInvoice, payment, onClose }: { customerId?: string; invoiceId?: string; payment?: Payment; onClose: () => void }) {
  const { customers, invoices, payments } = useAppData();
  // Al editar, el propio pago no cuenta para calcular cuánto queda por cobrar.
  const paid = paidByInvoice(payments.filter(item => item.id !== payment?.id));
  const balanceOf = (invoice?: Invoice) => invoice ? invoiceBalance(invoice.id === payment?.invoiceId ? { ...invoice, status: 'pendiente' } : invoice, paid) : 0;
  const [owner, setOwner] = useState(payment?.customerId ?? customerId ?? customers[0]?.id ?? '');
  const unpaidInvoices = invoices.filter(invoice => invoice.customerId === owner && (invoice.status !== 'pagada' || invoice.id === payment?.invoiceId));
  const initialInvoice = unpaidInvoices.find(invoice => invoice.id === requestedInvoice) ?? unpaidInvoices[0];
  const [invoiceId, setInvoiceId] = useState(payment?.invoiceId ?? initialInvoice?.id ?? '');
  const [method, setMethod] = useState<PaymentMethod>(payment?.method ?? 'Efectivo');
  const [amount, setAmount] = useState(payment ? String(payment.amount) : String(balanceOf(initialInvoice) || ''));
  const [error, setError] = useState('');
  function changeOwner(id: string) {
    setOwner(id);
    const first = invoices.find(invoice => invoice.customerId === id && invoice.status !== 'pagada');
    setInvoiceId(first?.id ?? ''); setAmount(first ? String(balanceOf(first)) : '');
  }
  function changeInvoice(id: string) { setInvoiceId(id); setAmount(String(balanceOf(invoices.find(invoice => invoice.id === id)) || '')); }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    const numericAmount = Number(amount);
    if (!invoiceId || !unpaidInvoices.some(invoice => invoice.id === invoiceId)) return setError('Selecciona una factura pendiente o vencida del cliente.');
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return setError('El monto debe ser mayor a cero.');
    const balance = balanceOf(invoices.find(invoice => invoice.id === invoiceId));
    if (numericAmount > balance + 0.004) return setError(`El saldo de esta factura es ${money(balance)}. Registra como máximo ese monto.`);
    savePayment({ id: payment?.id ?? newId('P'), invoiceId, customerId: owner, method, amount: numericAmount, date: payment?.date ?? localDateInput(), user: payment ? payment.user : getCurrentUserName() });
    notify(payment ? 'Pago actualizado' : `Pago de ${money(numericAmount)} registrado`);
    onClose();
  }
  return <FormDialog title={payment ? 'Editar pago' : 'Registrar pago'} onClose={onClose}>
    <form className="record-form" onSubmit={submit}>
      <label>Cliente<select required disabled={Boolean(payment)} value={owner} onChange={event => changeOwner(event.target.value)}>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.code} · {customer.name}</option>)}</select></label>
      <label>Factura<select required disabled={Boolean(payment)} value={invoiceId} onChange={event => changeInvoice(event.target.value)}><option value="">Selecciona una factura</option>{unpaidInvoices.map(invoice => <option key={invoice.id} value={invoice.id}>{invoice.concept ?? invoice.period} · saldo {money(balanceOf(invoice))} · {invoice.status} · {invoice.id}</option>)}</select></label>
      {unpaidInvoices.length === 0 && <p className="form-hint">Este cliente no tiene facturas pendientes. Créalas en Facturas y pagos.</p>}
      <div className="form-grid">
        <label>Monto (USD)<input required type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} /></label>
        <label>Método<select value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option></select></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <FormFooter onCancel={onClose} submitLabel={payment ? 'Guardar cambios' : 'Registrar pago'} disabled={unpaidInvoices.length === 0} />
    </form>
  </FormDialog>;
}
