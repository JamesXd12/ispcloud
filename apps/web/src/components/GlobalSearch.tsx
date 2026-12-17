import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { PaymentForm } from '@/components/RecordForms';
import { Avatar, CustomerStatusBadge } from '@/components/ui';
import { customerStatus } from '@/lib/labels';
import { normalize, whatsappUrl } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';

/** Búsqueda global (Ctrl+K) en clientes, datos de conexión y facturas. */
export default function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [collectFrom, setCollectFrom] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { customers, services, invoices } = useAppData();
  const q = normalize(query);
  const matches = useMemo(() => !q ? [] : customers.map(customer => {
    const customerServices = services.filter(service => service.customerId === customer.id);
    const searchable = [customer.name, customer.code, customer.phone, customer.city, customer.identification ?? '', customer.address ?? '',
      ...customerServices.flatMap(service => [service.ip, service.onu, service.serial ?? '', service.mac ?? '', service.pppoeUser ?? '']),
      ...invoices.filter(invoice => invoice.customerId === customer.id).map(invoice => invoice.id)];
    return { customer, customerServices, matched: searchable.some(value => normalize(value).includes(q)) };
  }).filter(item => item.matched).slice(0, 8), [customers, invoices, q, services]);

  useEffect(() => {
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setOpen(true); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);
  useEffect(() => { if (open) inputRef.current?.focus(); else { setQuery(''); setActive(0); } }, [open]);
  useEffect(() => setActive(0), [q]);

  function onInputKey(event: KeyboardEvent) {
    if (event.key === 'Escape') setOpen(false);
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(index + 1, matches.length - 1)); }
    if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(index - 1, 0)); }
    if (event.key === 'Enter' && matches[active]) { navigate(`/admin/clientes/${matches[active].customer.id}`); setOpen(false); }
  }

  return (
    <>
      <button className="search-trigger" onClick={() => setOpen(true)} aria-label="Abrir búsqueda global">
        <Icon name="search" size={17} /><span>Buscar cliente, IP, ONU o factura…</span><kbd>Ctrl K</kbd>
      </button>
      {open && <div className="overlay search-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
        <section className="search-dialog" role="dialog" aria-modal="true" aria-label="Búsqueda global">
          <label className="search-input-wrap"><Icon name="search" /><span className="sr-only">Buscar</span>
            <input ref={inputRef} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={onInputKey} placeholder="Nombre, código, cédula, teléfono, IP, ONU o factura" />
            <kbd>Esc</kbd>
          </label>
          <div className="search-results" aria-live="polite">
            {!q && <p className="search-hint">Escribe para buscar. Usa ↑ ↓ y Enter para abrir la ficha.</p>}
            {q && matches.length === 0 && <p className="search-hint">Sin coincidencias. Prueba con otro dato.</p>}
            {matches.map(({ customer, customerServices }, index) => (
              <article className={`search-result${index === active ? ' active' : ''}`} key={customer.id} onMouseEnter={() => setActive(index)}>
                <Avatar name={customer.name} tone={customerStatus[customer.status]?.tone} />
                <div className="search-result-main">
                  <strong>{customer.name}</strong> <CustomerStatusBadge status={customer.status} />
                  <p>{customer.code} · {customer.identification || customer.phone} · {customer.city}{customerServices[0] ? ` · ${customerServices[0].ip}` : ''}</p>
                </div>
                <div className="search-actions">
                  <Link className="btn btn-ghost btn-sm" to={`/admin/clientes/${customer.id}`} onClick={() => setOpen(false)}>Ficha</Link>
                  <a className="btn btn-ghost btn-icon btn-sm" href={`tel:${customer.phone}`} aria-label={`Llamar a ${customer.name}`}><Icon name="phone" size={16} /></a>
                  <a className="btn btn-ghost btn-icon btn-sm" href={whatsappUrl(customer.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${customer.name}`}><Icon name="message" size={16} /></a>
                  <button data-write className="btn btn-secondary btn-sm" onClick={() => { setCollectFrom(customer.id); setOpen(false); }}>Cobrar</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>}
      {collectFrom && <PaymentForm customerId={collectFrom} onClose={() => setCollectFrom(null)} />}
    </>
  );
}
