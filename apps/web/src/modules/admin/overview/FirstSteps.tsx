import { Link } from 'react-router-dom';
import { Icon } from '@/components/Icon';
import { Panel } from '@/components/ui';
import { useAppData } from '@/lib/useAppData';

/** Guía para una empresa recién creada. Cada paso se marca con los datos reales y el panel desaparece al completarlos. */
export function FirstSteps() {
  const { plans, customers, services, invoices } = useAppData();
  const steps = [
    { label: 'Crea tus planes', text: 'Velocidad y precio mensual.', to: '/admin/planes', done: plans.length > 0 },
    { label: 'Registra a tus clientes', text: 'Uno por uno o importando un archivo CSV.', to: '/admin/clientes', done: customers.length > 0 },
    { label: 'Agrega equipos y conexiones', text: 'Router u OLT, IP y ONU de cada cliente.', to: '/admin/conexiones', done: services.length > 0 },
    { label: 'Genera las facturas del mes', text: 'Con ellas funcionan cobros, saldos y cortes.', to: '/admin/cobros', done: invoices.length > 0 },
  ];
  if (steps.every(step => step.done)) return null;
  return <Panel title="Primeros pasos" icon="check" className="first-steps">
    <ol>{steps.map(step => <li key={step.to} className={step.done ? 'done' : undefined}>
      <span className="step-mark" aria-hidden="true">{step.done && <Icon name="check" size={13} />}</span>
      <Link to={step.to}><strong>{step.label}</strong><span>{step.done ? 'Listo' : step.text}</span></Link>
    </li>)}</ol>
  </Panel>;
}
