import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, CustomerStatusBadge } from '@/components/ui';
import { daysFromToday, money } from '@/lib/format';
import type { Customer } from '@/types';

/** Cliente en una lista: quién es, qué plan tiene y cuánto debe. */
export function CustomerRow({ customer, actions }: { customer: Customer; actions?: ReactNode }) {
  const late = customer.overdueSince ? -daysFromToday(customer.overdueSince) : 0;
  return <li className="record">
    <Avatar name={customer.name} tone={customer.status === 'cortado' ? 'bad' : 'neutral'} />
    <div className="record-main">
      <Link className="record-link" to={`/admin/clientes/${customer.id}`}><strong>{customer.name}</strong></Link>
      <span>{customer.phone} · {customer.planName ?? 'Sin plan'}</span>
    </div>
    <CustomerStatusBadge status={customer.status} />
    <div className="record-amount">
      <b className={customer.overdue > 0 ? 'late-text' : customer.balance > 0 ? undefined : 'muted'}>{customer.balance > 0 ? money(customer.balance) : 'Al día'}</b>
      <span>{customer.overdue > 0 ? `${late} ${late === 1 ? 'día' : 'días'} de atraso` : customer.balance > 0 ? 'por vencer' : `corte el ${customer.cutDay}`}</span>
    </div>
    {actions && <div className="record-actions">{actions}</div>}
  </li>;
}
