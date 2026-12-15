import { Navigate, Route, Routes } from 'react-router-dom';
import AdminLayout from '@/layouts/AdminLayout';
import Landing from '@/pages/Landing';
import LoginPage from '@/modules/auth/LoginPage';
import { RequireAuth } from '@/modules/auth/RequireAuth';
import SettingsPage from '@/modules/settings/SettingsPage';
import NetworkStatusPage from '@/modules/monitoring/NetworkStatusPage';
import DevicesPage from '@/modules/devices/DevicesPage';
import DeviceDetailPage from '@/modules/devices/DeviceDetailPage';
import EventsPage from '@/modules/events/EventsPage';
import NotificationsPage from '@/modules/notifications/NotificationsPage';
import AdminOverviewPage from '@/modules/admin/overview/AdminOverviewPage';
import CustomersPage from '@/modules/admin/customers/CustomersPage';
import CustomerDetailPage from '@/modules/admin/customers/CustomerDetailPage';
import ConnectionsPage from '@/modules/admin/connections/ConnectionsPage';
import CutsPage from '@/modules/admin/cuts/CutsPage';
import TasksPage from '@/modules/admin/tasks/TasksPage';
import CollectionsPage from '@/modules/admin/billing/CollectionsPage';
import PlansPage from '@/modules/admin/plans/PlansPage';
import FinancePage from '@/modules/admin/finance/FinancePage';
import { CloudDataGate } from '@/modules/auth/CloudDataGate';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/admin" element={<RequireAuth><CloudDataGate><AdminLayout /></CloudDataGate></RequireAuth>}>
        {/* Monitoreo */}
        <Route index element={<NetworkStatusPage />} />
        <Route path="dispositivos" element={<DevicesPage />} />
        <Route path="dispositivos/:deviceId" element={<DeviceDetailPage />} />
        <Route path="eventos" element={<EventsPage />} />
        <Route path="notificaciones" element={<NotificationsPage />} />
        {/* Administración ISP */}
        <Route path="operacion" element={<AdminOverviewPage />} />
        <Route path="clientes" element={<CustomersPage />} />
        <Route path="clientes/:customerId" element={<CustomerDetailPage />} />
        <Route path="conexiones" element={<ConnectionsPage />} />
        <Route path="cortes" element={<CutsPage />} />
        <Route path="tareas" element={<TasksPage />} />
        <Route path="cobros" element={<CollectionsPage />} />
        <Route path="finanzas" element={<FinancePage />} />
        <Route path="planes" element={<PlansPage />} />
        {/* Sistema */}
        <Route path="configuracion" element={<SettingsPage />} />
        {/* Rutas anteriores, se conservan para enlaces guardados. */}
        <Route path="red" element={<Navigate to="/admin/conexiones" replace />} />
        <Route path="servicios" element={<Navigate to="/admin/conexiones" replace />} />
        <Route path="facturacion" element={<Navigate to="/admin/cobros" replace />} />
        <Route path="pagos" element={<Navigate to="/admin/cobros?vista=pagos" replace />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
