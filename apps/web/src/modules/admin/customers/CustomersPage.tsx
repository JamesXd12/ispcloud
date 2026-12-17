import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CustomerDrawer } from '@/components/CustomerDrawer';
import { Icon } from '@/components/Icon';
import { ImportCustomers } from '@/components/ImportCustomers';
import { CustomerForm } from '@/components/RecordForms';
import { Avatar, CustomerStatusBadge, DataTable, PageHeader, SearchInput, Segmented } from '@/components/ui';
import { accountMatches, useAccounts, type CustomerAccount } from '@/lib/insights';
import { downloadCsv } from '@/lib/csv';
import { customersToCsv } from '@/lib/customerCsv';
import { customerStatus } from '@/lib/labels';
import { localDateInput, money, normalize } from '@/lib/format';
import { useAppData } from '@/lib/useAppData';

type Filter = 'todos' | 'activo' | 'suspendido' | 'pendiente' | 'por-cortar' | 'deuda' | 'vencida';
const connectionFilterKeys = ['ip', 'equipo', 'router', 'tipo', 'identificador'];

function serviceMatchesFilters(service: CustomerAccount['services'][number], params: URLSearchParams) {
  const ip = params.get('ip');
  const identifier = params.get('identificador');
  const device = params.get('equipo');
  return (!ip || normalize(service.ip).includes(normalize(ip)))
    && (!identifier || [service.onu, service.serial ?? '', service.mac ?? '', service.pppoeUser ?? '', service.port ?? ''].some(value => normalize(value).includes(normalize(identifier))))
    && (!device || (device === 'sin-equipo' ? !service.deviceId : service.deviceId === device))
    && (!params.get('router') || service.routerModel === params.get('router'))
    && (!params.get('tipo') || service.type === params.get('tipo'));
}

const filterTest: Record<Filter, (account: CustomerAccount) => boolean> = {
  todos: () => true,
  activo: account => account.customer.status === 'activo',
  suspendido: account => account.customer.status === 'suspendido',
  pendiente: account => account.customer.status === 'pendiente',
  'por-cortar': account => account.pendingCut,
  deuda: account => account.hasPendingPayment,
  vencida: account => account.overdueInvoices > 0,
};

export default function CustomersPage() {
  const accounts = useAccounts();
  const { plans, networkDevices } = useAppData();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const advancedStatuses: Filter[] = ['pendiente', 'por-cortar', 'vencida'];
  const [showAdvanced, setShowAdvanced] = useState(() => ['ip', 'equipo', 'router', 'tipo', 'ciudad', 'plan', 'identificador', 'etiqueta'].some(key => params.has(key)) || advancedStatuses.includes(params.get('estado') as Filter));
  const filter = (params.get('estado') as Filter | null) ?? 'todos';
  const selectedId = params.get('ver');
  const advancedValues = ['ip', 'equipo', 'router', 'tipo', 'ciudad', 'plan', 'identificador', 'etiqueta'];
  const activeAdvancedCount = advancedValues.filter(key => params.has(key)).length + (advancedStatuses.includes(filter) ? 1 : 0);

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  }

  function clearFilters() {
    const next = new URLSearchParams(params);
    ['estado', 'ip', 'equipo', 'router', 'tipo', 'ciudad', 'plan', 'identificador', 'etiqueta', 'ver'].forEach(key => next.delete(key));
    setParams(next, { replace: true });
    setQuery('');
  }

  const rows = useMemo(() => accounts
    .filter(account => {
      const hasConnectionFilter = connectionFilterKeys.some(key => params.has(key));
      const matchesConnection = !hasConnectionFilter || account.services.some(service => serviceMatchesFilters(service, params));
      return (filterTest[filter] ?? filterTest.todos)(account)
        && accountMatches(account, query)
        && matchesConnection
        && (!params.get('ciudad') || account.customer.city === params.get('ciudad'))
        && (!params.get('plan') || account.customer.planId === params.get('plan'))
        && (!params.get('etiqueta') || account.customer.tags?.some(tag => normalize(tag) === normalize(params.get('etiqueta') ?? '')) === true);
    })
    .map(account => {
      const hasConnectionFilter = connectionFilterKeys.some(key => params.has(key));
      const search = normalize(query);
      const matchingQueryService = search ? account.services.find(service => [service.ip, service.onu, service.serial ?? '', service.mac ?? '', service.pppoeUser ?? '', service.port ?? ''].some(value => normalize(value).includes(search))) : undefined;
      return { ...account, id: account.customer.id, displayService: hasConnectionFilter ? account.services.find(service => serviceMatchesFilters(service, params)) : matchingQueryService ?? account.services[0] };
    }), [accounts, filter, params, query]);

  const count = (key: Filter) => accounts.filter(filterTest[key]).length;
  const hasAnyFilter = filter !== 'todos' || Boolean(query.trim()) || activeAdvancedCount > 0;
  const cities = [...new Set(accounts.map(account => account.customer.city))].sort((a, b) => a.localeCompare(b, 'es'));
  const routerModels = [...new Set(accounts.flatMap(account => account.services.map(service => service.routerModel).filter((model): model is string => Boolean(model))))].sort((a, b) => a.localeCompare(b, 'es'));
  const customerTags = [...new Set(accounts.flatMap(account => account.customer.tags ?? []))].sort((a, b) => a.localeCompare(b, 'es'));
  const options = [
    { value: 'todos' as const, label: 'Todos', count: accounts.length },
    { value: 'activo' as const, label: 'Activos', count: count('activo') },
    { value: 'suspendido' as const, label: 'Suspendidos', count: count('suspendido') },
    { value: 'deuda' as const, label: 'Con deuda', count: count('deuda') },
  ];

  return <>
    <PageHeader title="Clientes" note={`${accounts.length} clientes registrados`}
      actions={<>
        <button className="btn btn-ghost" disabled={rows.length === 0} onClick={() => downloadCsv(customersToCsv(rows.map(row => row.customer), plans), `clientes-${localDateInput()}.csv`)} title="Descarga los clientes del listado actual"><Icon name="download" size={16} />Exportar</button>
        <button data-write className="btn btn-secondary" onClick={() => setImporting(true)}><Icon name="upload" size={16} />Importar</button>
        <button data-write className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} />Nuevo cliente</button>
      </>} />

    <div className="toolbar">
      <SearchInput value={query} onChange={setQuery} placeholder="Nombre, código, cédula, teléfono o dirección" label="Buscar clientes" />
      <button type="button" className={`btn btn-ghost filter-toggle${showAdvanced ? ' active' : ''}`} aria-expanded={showAdvanced} aria-controls="advanced-customer-filters" onClick={() => setShowAdvanced(value => !value)}>
        Más filtros{activeAdvancedCount > 0 && <span className="filter-count">{activeAdvancedCount}</span>}
      </button>
      <span className="result-count" aria-live="polite">{rows.length} {rows.length === 1 ? 'resultado' : 'resultados'}</span>
    </div>
    <Segmented label="Filtrar por estado" options={options} value={advancedStatuses.includes(filter) ? 'todos' : filter} onChange={value => updateParam('estado', value === 'todos' ? null : value)} />

    {showAdvanced && <section className="customer-filter-panel" id="advanced-customer-filters" aria-label="Filtros avanzados de clientes">
      <div className="customer-filter-heading"><div><strong>Más filtros</strong><span>Situación del cliente y datos de conexión.</span></div>
        {hasAnyFilter && <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>Limpiar filtros</button>}</div>
      <div className="customer-filter-grid">
        <label className="filter-field">Situación<select className="select" value={advancedStatuses.includes(filter) ? filter : ''} onChange={event => updateParam('estado', event.target.value || null)}>
          <option value="">Cualquier situación</option><option value="pendiente">Pendiente de instalación ({count('pendiente')})</option><option value="por-cortar">Pendiente de corte ({count('por-cortar')})</option><option value="vencida">Con factura vencida ({count('vencida')})</option>
        </select></label>
        <label className="filter-field">Dirección IP<input value={params.get('ip') ?? ''} onChange={event => updateParam('ip', event.target.value || null)} placeholder="Completa o parcial, ej. 10.10.1" /></label>
        <label className="filter-field">Router / OLT<select className="select" value={params.get('equipo') ?? ''} onChange={event => updateParam('equipo', event.target.value || null)}>
          <option value="">Cualquier equipo</option><option value="sin-equipo">Sin equipo asignado</option>{networkDevices.map(device => <option key={device.id} value={device.id}>{device.name} · {device.vendor}</option>)}
        </select></label>
        <label className="filter-field">Router del cliente<select className="select" value={params.get('router') ?? ''} onChange={event => updateParam('router', event.target.value || null)}>
          <option value="">Cualquier modelo</option>{routerModels.map(model => <option key={model} value={model}>{model}</option>)}
        </select></label>
        <label className="filter-field">Tipo de conexión<select className="select" value={params.get('tipo') ?? ''} onChange={event => updateParam('tipo', event.target.value || null)}>
          <option value="">Todos los tipos</option><option value="Fibra GPON">Fibra GPON</option><option value="Radio">Radio</option><option value="IPTV">IPTV</option>
        </select></label>
        <label className="filter-field">Ciudad / zona<select className="select" value={params.get('ciudad') ?? ''} onChange={event => updateParam('ciudad', event.target.value || null)}>
          <option value="">Todas las zonas</option>{cities.map(city => <option key={city} value={city}>{city}</option>)}
        </select></label>
        <label className="filter-field">Plan<select className="select" value={params.get('plan') ?? ''} onChange={event => updateParam('plan', event.target.value || null)}>
          <option value="">Todos los planes</option>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
        </select></label>
        <label className="filter-field">ONU, serial, MAC o PPPoE<input value={params.get('identificador') ?? ''} onChange={event => updateParam('identificador', event.target.value || null)} placeholder="Buscar identificador de equipo" /></label>
        <label className="filter-field">Etiqueta del cliente<select className="select" value={params.get('etiqueta') ?? ''} onChange={event => updateParam('etiqueta', event.target.value || null)}>
          <option value="">Todas las etiquetas</option>{customerTags.map(tag => <option key={tag} value={tag}>{tag}</option>)}
        </select></label>
      </div>
      {hasAnyFilter && <div className="active-filter-summary"><span>Filtros activos: {rows.length} de {accounts.length} clientes</span></div>}
    </section>}

    <DataTable rows={rows} pageSize={12} selectedId={selectedId ?? undefined} onRowClick={row => updateParam('ver', row.id)}
      emptyMessage={hasAnyFilter ? 'No hay clientes que coincidan. Prueba quitando uno de los filtros.' : 'Aún no hay clientes registrados.'}
      columns={[
        { header: 'Cliente', sortValue: row => row.customer.name, render: row => <div className="cell-identity">
          <Avatar name={row.customer.name} tone={customerStatus[row.customer.status]?.tone} />
          <div><strong>{row.customer.name}</strong><span>{row.customer.code}{row.customer.identification ? ` · ${row.customer.identification}` : ''}</span></div>
        </div> },
        { header: 'Contacto', className: 'hide-md', render: row => <div className="cell-stack"><a href={`tel:${row.customer.phone}`}>{row.customer.phone}</a><span>{row.customer.city}</span></div> },
        { header: 'Plan', sortValue: row => row.plan?.price ?? 0, render: row => <div className="cell-stack"><span className="strong">{row.plan?.name ?? 'Sin plan'}</span><span>{row.plan ? `${money(row.plan.price)}/mes` : ''}</span></div> },
        { header: 'Conexión', className: 'hide-lg', render: row => row.displayService ? <div className="cell-stack"><span className="mono">{row.displayService.ip}</span><span>{row.displayService.type}</span></div> : <span className="muted">—</span> },
        { header: 'Estado', sortValue: row => row.customer.status, render: row => <div className="cell-badges"><CustomerStatusBadge status={row.customer.status} />{row.pendingCut && <span className="badge warn" title="Activo con facturas vencidas">Por cortar</span>}</div> },
        { header: 'Saldo', align: 'right', sortValue: row => row.debt, render: row => <span className={row.debt > 0 ? 'amount bad' : 'amount muted'}>{money(row.debt)}</span> },
        { header: '', className: 'cell-chevron', render: () => <Icon name="chevronRight" size={16} /> },
      ]} />

    {selectedId && <CustomerDrawer customerId={selectedId} onClose={() => updateParam('ver', null)} />}
    {importing && <ImportCustomers onClose={() => setImporting(false)} />}
    {creating && <CustomerForm onClose={() => setCreating(false)} onSaved={customer => updateParam('ver', customer.id)} />}
  </>;
}
