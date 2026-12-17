import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { customersApi } from '@/api/resources';
import { useApi } from '@/api/useApi';
import { CustomerForm } from '@/components/CustomerForm';
import { CustomerRow } from '@/components/CustomerRow';
import { Icon } from '@/components/Icon';
import { LoadState } from '@/components/LoadState';
import { EmptyState, LimitedList, PageHeader, SearchInput, Segmented } from '@/components/ui';
import { downloadCsv } from '@/lib/csv';
import { customersToCsv } from '@/lib/customerCsv';
import { localDateInput, normalize } from '@/lib/format';
import { ImportCustomers } from '@/modules/admin/customers/ImportCustomers';
import type { Customer } from '@/types';

type Filter = 'todos' | 'activo' | 'cortado' | 'deuda';
const matches: Record<Filter, (customer: Customer) => boolean> = {
  todos: () => true, activo: customer => customer.status === 'activo', cortado: customer => customer.status === 'cortado', deuda: customer => customer.balance > 0,
};

export default function CustomersPage() {
  const { data, error, reload } = useApi(() => customersApi.list(), [], { refreshMs: 60_000 });
  const [params, setParams] = useSearchParams();
  const requested = params.get('ver') as Filter | null;
  const filter: Filter = requested && Object.keys(matches).includes(requested) ? requested : 'todos';
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<'new' | 'import' | null>(null);
  const navigate = useNavigate();
  const customers = data ?? [];
  const text = normalize(query);
  const visible = customers.filter(customer => matches[filter](customer)
    && (!text || [customer.name, customer.code, customer.phone, customer.address, customer.reference, customer.planName, customer.notes].some(value => value && normalize(value).includes(text))));
  const count = (key: Filter) => customers.filter(matches[key]).length;

  return <>
    <PageHeader title="Clientes" actions={<>
      {customers.length > 0 && <button className="btn btn-ghost" onClick={() => downloadCsv(customersToCsv(customers), `clientes-${localDateInput()}.csv`)}><Icon name="download" size={16} />Exportar</button>}
      <button data-write className="btn btn-ghost" onClick={() => setDialog('import')} disabled={!data}><Icon name="upload" size={16} />Importar</button>
      <button data-write className="btn btn-primary" onClick={() => setDialog('new')}><Icon name="plus" size={16} />Nuevo cliente</button>
    </>} />
    {!data ? <LoadState error={error} onRetry={reload} /> : !customers.length ? <EmptyState icon="users" title="Aún no hay clientes" text="Crea el primero o importa tu lista desde Excel." /> : <>
      <div className="toolbar">
        <SearchInput value={query} onChange={setQuery} placeholder="Nombre, teléfono o dirección" label="Buscar clientes" />
        <Segmented label="Filtrar clientes" value={filter} onChange={value => setParams(value === 'todos' ? {} : { ver: value }, { replace: true })} options={[
          { value: 'todos', label: 'Todos', count: customers.length }, { value: 'activo', label: 'Activos', count: count('activo') },
          { value: 'cortado', label: 'Cortados', count: count('cortado') }, { value: 'deuda', label: 'Con deuda', count: count('deuda') },
        ]} />
      </div>
      {visible.length ? <LimitedList key={`${filter}|${text}`} rows={visible} render={customer => <CustomerRow key={customer.id} customer={customer} />} />
        : <EmptyState icon="search" title="Ningún cliente coincide" text="Prueba con otro texto o filtro." />}
    </>}
    {dialog === 'new' && <CustomerForm onClose={() => setDialog(null)} onSaved={customer => navigate(`/admin/clientes/${customer.id}`)} />}
    {dialog === 'import' && <ImportCustomers customers={customers} onClose={() => setDialog(null)} onSaved={() => void reload()} />}
  </>;
}
