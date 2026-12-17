import { Navigate, Route, Routes } from 'react-router-dom';
import AdminLayout from '@/layouts/AdminLayout';
import BillingPage from '@/modules/admin/billing/BillingPage';
import CustomerDetailPage from '@/modules/admin/customers/CustomerDetailPage';
import CustomersPage from '@/modules/admin/customers/CustomersPage';
import OverviewPage from '@/modules/admin/overview/OverviewPage';
import TasksPage from '@/modules/admin/tasks/TasksPage';
import LoginPage from '@/modules/auth/LoginPage';
import { RequireAuth } from '@/modules/auth/RequireAuth';
import SettingsPage from '@/modules/settings/SettingsPage';
import Landing from '@/pages/Landing';

/** Rutas de versiones anteriores: se conservan para enlaces guardados. */
const MOVED: Record<string, string> = { cobros: 'cobranza', cortes: 'cobranza', facturacion: 'cobranza', pagos: 'cobranza?ver=pagos', planes: 'configuracion' };

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/admin" element={<RequireAuth><AdminLayout /></RequireAuth>}>
        <Route index element={<OverviewPage />} />
        <Route path="clientes" element={<CustomersPage />} />
        <Route path="clientes/:customerId" element={<CustomerDetailPage />} />
        <Route path="cobranza" element={<BillingPage />} />
        <Route path="tareas" element={<TasksPage />} />
        <Route path="configuracion" element={<SettingsPage />} />
        {Object.entries(MOVED).map(([from, to]) => <Route key={from} path={from} element={<Navigate to={`/admin/${to}`} replace />} />)}
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
