import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CashClosureForm, MovementForm } from '@/components/FinanceForms';
import { Icon } from '@/components/Icon';
import { notify } from '@/components/Toast';
import { Badge, DataTable, EmptyState, PageHeader, Panel, SearchInput, Segmented } from '@/components/ui';
import { buildMovements, downloadMovementsCsv, paymentMethods, totals, type Movement } from '@/lib/finance';
import { formatDate, formatPeriod, localDateInput, money, normalize } from '@/lib/format';
import { deleteExpense, newId, saveExpense } from '@/lib/repository';
import { useAppData } from '@/lib/useAppData';
import type { CashClosure, MovementKind, PaymentMethod } from '@/types';

type FinanceView = 'resumen' | 'movimientos' | 'caja';
type KindFilter = 'todos' | MovementKind;

const shiftMonth = (period: string, offset: number) => {
  const [year, month] = period.split('-').map(Number);
  return localDateInput(new Date(year, month - 1 + offset, 1)).slice(0, 7);
};

/** Variación porcentual contra el mes anterior, o null si no hay base. */
const change = (current: number, previous: number) => previous > 0 ? Math.round((current - previous) / previous * 100) : null;

function Delta({ value, goodWhenUp = true }: { value: number | null; goodWhenUp?: boolean }) {
  if (value === null) return <small>Sin datos del mes anterior</small>;
  const good = value === 0 ? null : (value > 0) === goodWhenUp;
  return <small className={good === null ? '' : good ? 'delta-good' : 'delta-bad'}>{value > 0 ? '▲' : value < 0 ? '▼' : '='} {Math.abs(value)}% vs. mes anterior</small>;
}

export default function FinancePage() {
  const data = useAppData();
  const [params, setParams] = useSearchParams();
  const legacy = params.get('vista');
  const view: FinanceView = legacy === 'ingresos' || legacy === 'egresos' ? 'movimientos' : (legacy as FinanceView | null) ?? 'resumen';
  const [month, setMonth] = useState(localDateInput().slice(0, 7));
  const [kind, setKind] = useState<KindFilter>(legacy === 'ingresos' ? 'ingreso' : legacy === 'egresos' ? 'egreso' : 'todos');
  const [method, setMethod] = useState<'todos' | PaymentMethod>('todos');
  const [query, setQuery] = useState('');
  const [cashDate, setCashDate] = useState(localDateInput());
  const [form, setForm] = useState<{ kind: MovementKind; movement?: Movement } | null>(null);
  const [closing, setClosing] = useState(false);

  const movements = useMemo(() => buildMovements(data), [data]);
  const inMonth = (period: string) => movements.filter(item => item.date.startsWith(period));
  const monthMovements = inMonth(month);
  const current = totals(monthMovements);
  const previous = totals(inMonth(shiftMonth(month, -1)));
  const internetIncome = monthMovements.filter(item => item.source === 'pago').reduce((sum, item) => sum + item.amount, 0);

  function changeView(next: FinanceView) {
    const updated = new URLSearchParams(params);
    if (next === 'resumen') updated.delete('vista'); else updated.set('vista', next);
    setParams(updated, { replace: true });
  }

  // ---- Resumen ----
  const trend = Array.from({ length: 6 }, (_, index) => shiftMonth(month, index - 5)).map(period => ({ period, ...totals(inMonth(period)) }));
  const chartMax = Math.max(1, ...trend.flatMap(item => [item.income, item.expense]));
  const byMethod = paymentMethods.map(item => ({ method: item, ...totals(monthMovements.filter(entry => entry.method === item)) }));
  const byCategory = Object.entries(monthMovements.filter(item => item.kind === 'egreso')
    .reduce<Record<string, number>>((acc, item) => ({ ...acc, [item.category]: (acc[item.category] ?? 0) + item.amount }), {}))
    .sort((a, b) => b[1] - a[1]);

  // ---- Movimientos ----
  const q = normalize(query);
  const rows = monthMovements.filter(item => (kind === 'todos' || item.kind === kind) && (method === 'todos' || item.method === method)
    && (!q || normalize(`${item.concept} ${item.category} ${item.record?.reference ?? ''}`).includes(q)));
  const filtered = totals(rows);

  // ---- Caja ----
  const closure = data.cashClosures.find(item => item.date === cashDate);
  const previousClosure = data.cashClosures.filter(item => item.date < cashDate).sort((a, b) => b.date.localeCompare(a.date))[0];
  const openingCash = closure?.openingCash ?? previousClosure?.countedCash ?? 0;
  const cashMovements = movements.filter(item => item.date === cashDate && item.method === 'Efectivo');
  const cash = totals(cashMovements);
  const expectedCash = openingCash + cash.net;
  const difference = closure ? closure.countedCash - expectedCash : null;
  const closureRows = data.cashClosures.map(item => {
    const expected = item.openingCash + totals(movements.filter(entry => entry.date === item.date && entry.method === 'Efectivo')).net;
    return { ...item, expected, difference: item.countedCash - expected };
  }).sort((a, b) => b.date.localeCompare(a.date));

  function remove(movement: Movement) {
    if (movement.record && window.confirm(`¿Eliminar "${movement.concept}"?`)) { deleteExpense(movement.record.id); notify('Movimiento eliminado'); }
  }
  function repeat(movement: Movement) {
    if (!movement.record) return;
    saveExpense({ ...movement.record, id: newId(movement.kind === 'ingreso' ? 'in' : 'eg'), date: localDateInput() });
    notify(`"${movement.concept}" registrado de nuevo con fecha de hoy`);
  }

  const periodSelect = <label className="finance-month"><span className="sr-only">Periodo</span><select className="select" value={month} onChange={event => setMonth(event.target.value)}>
    {Array.from({ length: 12 }, (_, index) => shiftMonth(localDateInput().slice(0, 7), -index)).map(value => <option key={value} value={value}>{formatPeriod(value)}</option>)}
  </select></label>;

  return <>
    <PageHeader title="Finanzas" note="Registra gastos y revisa el flujo de dinero y la caja. Facturas y pagos se gestionan en su sección."
      actions={<>
        {view === 'movimientos' && <button className="btn btn-secondary" onClick={() => downloadMovementsCsv(rows, `movimientos-${month}.csv`)} disabled={rows.length === 0}><Icon name="external" size={15} />Exportar</button>}
        {view === 'caja'
          ? <button data-write className="btn btn-primary" onClick={() => setClosing(true)}><Icon name="check" size={16} />{closure ? 'Actualizar cierre' : 'Cerrar caja'}</button>
          : <button data-write className="btn btn-primary" onClick={() => setForm({ kind: 'egreso' })}><Icon name="plus" size={16} />Registrar gasto o ingreso</button>}
      </>} />

    <div className="toolbar finance-toolbar">
      <Segmented label="Sección de finanzas" value={view} onChange={changeView} options={[
        { value: 'resumen', label: 'Resumen' }, { value: 'movimientos', label: 'Movimientos' }, { value: 'caja', label: 'Caja del día' },
      ]} />
      {view === 'caja'
        ? <label className="finance-month"><span className="sr-only">Día</span><input className="select" type="date" value={cashDate} max={localDateInput()} onChange={event => setCashDate(event.target.value)} /></label>
        : periodSelect}
    </div>

    {view === 'resumen' && <>
      <section className="summary-strip finance-totals" aria-label="Resumen del mes">
        <div className="summary-item tone-ok"><span>Cobrado y otros ingresos</span><b>{money(current.income)}</b><Delta value={change(current.income, previous.income)} /></div>
        <div className="summary-item tone-bad"><span>Gastos registrados</span><b>{money(current.expense)}</b><Delta value={change(current.expense, previous.expense)} goodWhenUp={false} /></div>
        <div className={`summary-item ${current.net >= 0 ? 'tone-info' : 'tone-bad'}`}><span>Flujo neto</span><b>{money(current.net)}</b>
          <small>Mensualidades {money(internetIncome)} · otros ingresos {money(current.income - internetIncome)}</small></div>
      </section>

      <div className="finance-dashboard-grid">
        <Panel title="Últimos 6 meses" icon="signal">
          <div className="finance-chart" role="img" aria-label="Gráfico de ingresos y egresos por mes">
            {trend.map(item => <div className={`finance-chart-month${item.period === month ? ' current' : ''}`} key={item.period}>
              <div className="finance-chart-bars">
                <span className="income" style={{ height: `${item.income ? Math.max(3, item.income / chartMax * 100) : 0}%` }} title={`Entró ${money(item.income)}`} />
                <span className="expense" style={{ height: `${item.expense ? Math.max(3, item.expense / chartMax * 100) : 0}%` }} title={`Salió ${money(item.expense)}`} />
              </div>
              <span>{formatPeriod(item.period).slice(0, 3)}</span>
            </div>)}
          </div>
          <div className="finance-chart-legend"><span><i className="income" />Entró</span><span><i className="expense" />Salió</span></div>
          <p className="sr-only">{trend.map(item => `${formatPeriod(item.period)}: entró ${money(item.income)}, salió ${money(item.expense)}.`).join(' ')}</p>
        </Panel>

        <div className="finance-side">
          <Panel title="Por forma de pago" icon="wallet">
            <div className="method-table">
              <div className="method-head"><span /><span>Entró</span><span>Salió</span><span>Neto</span></div>
              {byMethod.map(item => <div key={item.method}><span>{item.method}</span><span>{money(item.income)}</span><span className="muted">{money(item.expense)}</span><b>{money(item.net)}</b></div>)}
            </div>
          </Panel>
          <Panel title="En qué se gastó" icon="layers" action={<button className="panel-link link-button" onClick={() => { setKind('egreso'); changeView('movimientos'); }}>Ver gastos <Icon name="chevronRight" size={15} /></button>}>
            {byCategory.length === 0 ? <p className="muted small">Sin gastos en este mes.</p> : <div className="expense-breakdown">
              {byCategory.map(([label, amount]) => <div className="expense-breakdown-row" key={label}>
                <div><span>{label}</span><strong>{money(amount)}</strong></div>
                <div className="progress"><span style={{ width: `${current.expense ? amount / current.expense * 100 : 0}%` }} /></div>
              </div>)}
            </div>}
          </Panel>
        </div>
      </div>
    </>}

    {view === 'movimientos' && <>
      <div className="toolbar">
        <Segmented label="Tipo" value={kind} onChange={setKind} options={[
          { value: 'todos', label: 'Todos', count: monthMovements.length },
          { value: 'ingreso', label: 'Ingresos', count: monthMovements.filter(item => item.kind === 'ingreso').length },
          { value: 'egreso', label: 'Gastos', count: monthMovements.filter(item => item.kind === 'egreso').length },
        ]} />
        <select className="select" value={method} onChange={event => setMethod(event.target.value as 'todos' | PaymentMethod)} aria-label="Forma de pago">
          <option value="todos">Todas las formas de pago</option>{paymentMethods.map(item => <option key={item}>{item}</option>)}
        </select>
        <SearchInput value={query} onChange={setQuery} placeholder="Concepto, cliente o categoría" label="Buscar movimientos" />
      </div>
      <div className="inline-stats">
        <div className="tone-ok"><b>{money(filtered.income)}</b><span>entró</span></div>
        <div className="tone-bad"><b>{money(filtered.expense)}</b><span>salió</span></div>
        <div><b>{money(filtered.net)}</b><span>neto · {rows.length} movimientos</span></div>
      </div>
      <DataTable<Movement> rows={rows} pageSize={15} emptyMessage="No hay movimientos con estos filtros." columns={[
        { header: 'Fecha', sortValue: item => item.date, render: item => formatDate(item.date, { day: 'numeric', month: 'short' }) },
        { header: 'Concepto', sortValue: item => item.concept, render: item => <div className="cell-stack">
          {item.customerId ? <Link className="strong" to={`/admin/clientes?ver=${item.customerId}`}>{item.concept}</Link> : <span className="strong">{item.concept}</span>}
          <span>{item.category}{item.record?.reference ? ` · ${item.record.reference}` : ''}</span>
        </div> },
        { header: 'Forma de pago', className: 'hide-md', sortValue: item => item.method, render: item => item.method },
        { header: 'Monto', align: 'right', sortValue: item => item.kind === 'ingreso' ? item.amount : -item.amount,
          render: item => <span className={`amount ${item.kind === 'ingreso' ? 'ok' : 'bad'}`}>{item.kind === 'ingreso' ? '+' : '−'}{money(item.amount)}</span> },
        { header: '', align: 'right', render: item => item.source === 'pago'
          ? <span className="muted small" title="Se edita desde Cobros">Cobro</span>
          : <div className="row-buttons">
            <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => repeat(item)} aria-label={`Repetir ${item.concept} con fecha de hoy`} title="Repetir hoy"><Icon name="refresh" size={15} /></button>
            <button data-write className="btn btn-ghost btn-icon btn-sm" onClick={() => setForm({ kind: item.kind, movement: item })} aria-label={`Editar ${item.concept}`}><Icon name="edit" size={15} /></button>
            <button data-write className="btn btn-ghost btn-icon btn-sm danger-text" onClick={() => remove(item)} aria-label={`Eliminar ${item.concept}`}><Icon name="trash" size={15} /></button>
          </div> },
      ]} />
    </>}

    {view === 'caja' && <>
      <section className="summary-strip finance-totals" aria-label="Caja del día">
        <div className="summary-item tone-info"><span>Debería haber</span><b>{money(expectedCash)}</b><small>Fondo {money(openingCash)} + {money(cash.income)} − {money(cash.expense)}</small></div>
        <div className="summary-item tone-neutral"><span>Contaste</span><b>{closure ? money(closure.countedCash) : '—'}</b><small>{closure ? 'Caja cerrada' : 'Caja abierta'}</small></div>
        <div className={`summary-item ${difference === null ? 'tone-neutral' : Math.abs(difference) < 0.005 ? 'tone-ok' : 'tone-bad'}`}><span>Diferencia</span>
          <b>{difference === null ? '—' : money(difference)}</b>
          <small>{difference === null ? 'Cuenta el efectivo y cierra la caja' : Math.abs(difference) < 0.005 ? 'Cuadra exacto' : difference > 0 ? 'Sobrante' : 'Faltante'}</small></div>
      </section>

      <Panel title="Efectivo del día" icon="wallet" action={<Badge tone={closure ? 'ok' : 'warn'}>{closure ? 'Cerrada' : 'Abierta'}</Badge>}>
        {cashMovements.length === 0 ? <EmptyState icon="wallet" title="Sin movimientos en efectivo" text="Los cobros y gastos en efectivo de este día aparecerán aquí." /> :
          <ul className="cash-lines">
            <li className="opening"><span>Fondo inicial{!closure && previousClosure ? ` (cierre del ${formatDate(previousClosure.date, { day: 'numeric', month: 'short' })})` : ''}</span><b>{money(openingCash)}</b></li>
            {cashMovements.map(item => <li key={item.id}><span>{item.concept}<small>{item.category}</small></span>
              <b className={item.kind === 'ingreso' ? 'ok' : 'bad'}>{item.kind === 'ingreso' ? '+' : '−'}{money(item.amount)}</b></li>)}
            <li className="total"><span>Debería haber</span><b>{money(expectedCash)}</b></li>
          </ul>}
        {closure?.note && <p className="muted small">Nota: {closure.note}</p>}
      </Panel>

      <h3 className="subsection-title finance-history-title">Cierres anteriores</h3>
      <DataTable<CashClosure & { expected: number; difference: number }> rows={closureRows} pageSize={7} emptyMessage="Todavía no hay cierres de caja." columns={[
        { header: 'Fecha', sortValue: item => item.date, render: item => <button className="link-button strong" onClick={() => setCashDate(item.date)}>{formatDate(item.date)}</button> },
        { header: 'Debería haber', align: 'right', render: item => money(item.expected) },
        { header: 'Contado', align: 'right', render: item => money(item.countedCash) },
        { header: 'Diferencia', align: 'right', sortValue: item => item.difference, render: item => Math.abs(item.difference) < 0.005
          ? <Badge tone="ok">Cuadra</Badge> : <span className="amount bad">{money(item.difference)}</span> },
        { header: 'Nota', className: 'hide-md', render: item => item.note ?? '—' },
      ]} />
    </>}

    {form && <MovementForm movement={form.movement?.record} initialKind={form.kind} onClose={() => setForm(null)} />}
    {closing && <CashClosureForm date={cashDate} closure={closure} defaultOpeningCash={openingCash} cashIncome={cash.income} cashExpenses={cash.expense} onClose={() => setClosing(false)} />}
  </>;
}
