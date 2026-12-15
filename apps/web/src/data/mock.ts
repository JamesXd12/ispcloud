/**
 * Datos ficticios para la demo. Las fechas se calculan respecto al día actual
 * para que la agenda, los vencimientos y los cortes siempre tengan casos visibles.
 */
import { addDays, localDateInput } from '@/lib/format';
import type { CashClosure, Customer, CustomerNote, CustomerStatus, CutEvent, ExpenseCategory, FinancialExpense, Invoice, NetworkDevice, Payment, Plan, Service, Task } from '@/types';

const day = (offset: number) => localDateInput(addDays(new Date(), offset));
const monthOffset = (offset: number) => {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  return localDateInput(date).slice(0, 7);
};

export const plans: Plan[] = [
  { id: 'p1', name: 'Hogar 50', downMbps: 50, upMbps: 25, price: 18 },
  { id: 'p2', name: 'Hogar 100', downMbps: 100, upMbps: 50, price: 25 },
  { id: 'p3', name: 'Hogar 200', downMbps: 200, upMbps: 100, price: 32 },
  { id: 'p4', name: 'Negocio 300', downMbps: 300, upMbps: 150, price: 55 },
];

export const networkDevices: NetworkDevice[] = [
  { id: 'rb-core', name: 'Router núcleo', kind: 'router', vendor: 'MikroTik', host: '10.0.0.1', location: 'Nodo Rocafuerte' },
  { id: 'olt-centro', name: 'OLT Centro', kind: 'olt', vendor: 'Huawei', host: '10.0.0.10', location: 'Nodo Rocafuerte' },
  { id: 'olt-norte', name: 'OLT Norte', kind: 'olt', vendor: 'VSOL', host: '10.0.0.11', location: 'Nodo Portoviejo' },
  { id: 'rb-radio', name: 'Torre sector rural', kind: 'router', vendor: 'MikroTik', host: '10.0.0.20', location: 'Cerro Jaboncillo' },
];

/** Situación de cobro de cada cliente en la demo. */
type Billing = 'al-dia' | 'pendiente' | 'vencida' | 'vencida2' | 'sin-facturas';

type Seed = [name: string, phone: string, city: string, planId: string, status: CustomerStatus, billing: Billing, identification: string, address: string, tags?: string[]];

const seeds: Seed[] = [
  ['María Zambrano', '0991234567', 'Rocafuerte', 'p2', 'activo', 'al-dia', '1301234561', 'Av. 6 de Diciembre y Bolívar', ['VIP']],
  ['Luis Cedeño', '0987654321', 'Portoviejo', 'p1', 'activo', 'pendiente', '1302345671', 'Cdla. Los Olivos, Mz. 4'],
  ['Ana Mendoza', '0975551122', 'Manta', 'p4', 'suspendido', 'vencida2', '1303456782', 'Barrio Central, calle 12'],
  ['Carlos Intriago', '0968887766', 'Rocafuerte', 'p1', 'activo', 'vencida', '1304567892', 'Calle Sucre, centro'],
  ['Tienda La Esquina', '0955443322', 'Portoviejo', 'p4', 'activo', 'al-dia', '1390012345001', 'Av. Manabí y Chile', ['negocio']],
  ['Jorge Vera', '0981122334', 'Rocafuerte', 'p2', 'activo', 'vencida', '1305678903', 'Sitio El Blanco, vía a Charapotó'],
  ['Gabriela Loor', '0992233445', 'Portoviejo', 'p3', 'activo', 'al-dia', '1306789014', 'Cdla. Universitaria, calle B'],
  ['Pedro Macías', '0963344556', 'Rocafuerte', 'p1', 'suspendido', 'vencida', '1307890125', 'Barrio San José'],
  ['Rosa Alcívar', '0974455667', 'Manta', 'p2', 'activo', 'pendiente', '1308901236', 'Urb. Manta 2000, villa 18'],
  ['Ferretería El Clavo', '0985566778', 'Rocafuerte', 'p4', 'activo', 'al-dia', '1390023456001', 'Calle 10 de Agosto', ['negocio']],
  ['Diana Moreira', '0996677889', 'Portoviejo', 'p2', 'pendiente', 'sin-facturas', '1309012347', 'Cdla. Forestal, Mz. 9'],
  ['Héctor Bravo', '0957788990', 'Rocafuerte', 'p1', 'activo', 'vencida2', '1310123458', 'Sitio Las Jaguas'],
  ['Silvia Pinargote', '0968899001', 'Manta', 'p3', 'activo', 'al-dia', '1311234569', 'Barrio Jocay'],
  ['Andrés Cevallos', '0979900112', 'Portoviejo', 'p2', 'activo', 'pendiente', '1312345670', 'Av. Reales Tamarindos'],
  ['Cyber Café Net', '0980011223', 'Rocafuerte', 'p4', 'suspendido', 'vencida', '1390034567001', 'Frente al parque central', ['negocio']],
  ['Valeria Chávez', '0991112233', 'Rocafuerte', 'p1', 'activo', 'al-dia', '1313456781', 'Calle Olmedo y Rocafuerte'],
  ['Miguel Párraga', '0962223344', 'Portoviejo', 'p3', 'pendiente', 'sin-facturas', '1314567892', 'Cdla. Primero de Mayo'],
  ['Lucía Ponce', '0973334455', 'Manta', 'p2', 'activo', 'al-dia', '1315678903', 'Barrio Córdova'],
  ['Ramón Villacís', '0984445566', 'Rocafuerte', 'p1', 'activo', 'pendiente', '1316789014', 'Sitio Resbalón'],
  ['Escuela Nuevos Horizontes', '0995556677', 'Portoviejo', 'p4', 'activo', 'al-dia', '1390045678001', 'Calle Pedro Gual', ['institución']],
  ['Patricia Delgado', '0956667788', 'Rocafuerte', 'p2', 'activo', 'vencida', '1317890125', 'Barrio Las Palmas'],
  ['Fernando Solórzano', '0967778899', 'Manta', 'p3', 'activo', 'al-dia', '1318901236', 'Urb. Altos de Manta'],
];

const devicesFor = (city: string, index: number) => {
  if (index % 7 === 3) return { type: 'Radio' as const, deviceId: 'rb-radio', port: `sector-${(index % 3) + 1}` };
  return { type: 'Fibra GPON' as const, deviceId: city === 'Portoviejo' ? 'olt-norte' : 'olt-centro', port: `0/1/${(index % 8) + 1}` };
};

const cityCenters: Record<string, [number, number]> = {
  Rocafuerte: [-0.9226, -80.4486], Portoviejo: [-1.0546, -80.4545], Manta: [-0.9677, -80.7089],
};

const hex = (value: number) => value.toString(16).padStart(2, '0').toUpperCase();

export const customers: Customer[] = [];
export const services: Service[] = [];
export const invoices: Invoice[] = [];
export const payments: Payment[] = [];
export const expenses: FinancialExpense[] = [];
export const cashClosures: CashClosure[] = [];

let invoiceNumber = 1001;
let paymentNumber = 501;

seeds.forEach(([name, phone, city, planId, status, billing, identification, address, tags], index) => {
  const n = index + 1;
  const id = `c${n}`;
  const price = plans.find(plan => plan.id === planId)?.price ?? 0;
  const overdue = billing === 'vencida' || billing === 'vencida2';
  const center = cityCenters[city];
  // Coordenadas ficticias cerca del centro de cada ciudad; un cliente pendiente queda sin ubicar para mostrar ese caso.
  const located = center && id !== 'c17';
  customers.push({
    id, code: `CL-${String(n).padStart(4, '0')}`, name, phone, city, planId, status, identification, address, tags,
    nextCutDate: billing === 'sin-facturas' ? undefined : overdue ? day(-(n % 5) - 1) : day(5 + (n % 10)),
    sector: /^(Cdla\.|Barrio|Sitio|Urb\.)/.test(address) ? address.split(',')[0].replace(/^(Cdla\.|Barrio|Sitio|Urb\.)\s*/, '') : 'Centro',
    lat: located ? +(center[0] + ((n * 37) % 41 - 20) / 2400).toFixed(6) : undefined,
    lng: located ? +(center[1] + ((n * 53) % 43 - 21) / 2400).toFixed(6) : undefined,
  });

  if (status !== 'pendiente') {
    const link = devicesFor(city, index);
    services.push({
      id: `s${n}`, customerId: id, type: link.type, ip: `10.10.${Math.floor(index / 10) + 1}.${20 + index}`,
      onu: link.type === 'Radio' ? '-' : `ONU-${String(n).padStart(4, '0')}`,
      installedAt: day(-90 - n * 23), serial: link.type === 'Radio' ? `UBNT-LB${4000 + n}` : `VSOL-MB0${12300 + n}`,
      mac: `A4:5E:60:${hex(n)}:${hex(n * 7 % 255)}:${hex(n * 13 % 255)}`,
      pppoeUser: name.split(' ')[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') + n,
      deviceId: link.deviceId, port: link.port, routerModel: link.type === 'Radio' ? 'LiteBeam 5AC' : 'Router WiFi 6',
    });
  }

  if (billing === 'sin-facturas') return;
  const addInvoice = (period: string, invoiceStatus: Invoice['status'], dueDate: string, paidOn?: string) => {
    const invoiceId = `F-${invoiceNumber++}`;
    invoices.push({ id: invoiceId, customerId: id, period, amount: price, status: invoiceStatus, dueDate });
    if (paidOn) payments.push({ id: `P-${paymentNumber++}`, invoiceId, customerId: id, method: n % 3 === 0 ? 'Efectivo' : n % 3 === 1 ? 'Transferencia' : 'Tarjeta', amount: price, date: paidOn });
  };
  if (billing === 'vencida2') addInvoice(monthOffset(-2), 'vencida', day(-40));
  addInvoice(monthOffset(-1), overdue ? 'vencida' : 'pagada', day(-10), overdue ? undefined : day(-12 - (n % 6)));
  addInvoice(monthOffset(0), billing === 'al-dia' ? 'pagada' : 'pendiente', day(5 + (n % 10)), billing === 'al-dia' ? day(-(n % 5)) : undefined);
});

const expenseSeeds: Array<[number, ExpenseCategory, string, number, FinancialExpense['method'], string]> = [
  [-1, 'transporte', 'Combustible para visitas técnicas', 28.5, 'Efectivo', 'Movilidad'],
  [-3, 'infraestructura', 'Materiales para reparación de fibra', 74.2, 'Transferencia', 'Factura proveedor 204'],
  [-6, 'servicios', 'Internet y energía de oficina', 46.8, 'Transferencia', 'Servicios básicos'],
  [-11, 'equipos', 'Conectores y patch cords', 62, 'Tarjeta', 'Insumos de red'],
  [-17, 'personal', 'Pago de jornada técnica', 85, 'Efectivo', 'Apoyo técnico'],
  [-24, 'otros', 'Papelería y suministros', 18.75, 'Efectivo', 'Administración'],
  [-35, 'infraestructura', 'Repuestos para nodo principal', 119.4, 'Transferencia', 'Mantenimiento'],
  [-47, 'transporte', 'Movilidad de instalaciones', 32, 'Efectivo', 'Rutas rurales'],
];

expenseSeeds.forEach(([offset, category, description, amount, method, reference], index) => expenses.push({
  id: `eg-${index + 1}`, kind: 'egreso', date: day(offset), category, description, amount, method, reference, responsible: index % 2 ? 'Administrador' : 'Caja',
}));

/** Otros ingresos: dinero que no viene de facturas mensuales. */
const incomeSeeds: Array<[number, ExpenseCategory, string, number, FinancialExpense['method']]> = [
  [0, 'instalacion', 'Instalación Diana Moreira', 30, 'Efectivo'],
  [-4, 'venta', 'Venta de router WiFi 6', 45, 'Transferencia'],
  [-9, 'instalacion', 'Instalación plan negocio', 50, 'Efectivo'],
  [-33, 'venta', 'Repetidor WiFi', 25, 'Efectivo'],
];

incomeSeeds.forEach(([offset, category, description, amount, method], index) => expenses.push({
  id: `in-${index + 1}`, kind: 'ingreso', date: day(offset), category, description, amount, method, responsible: 'Caja',
}));

export const cutEvents: CutEvent[] = [
  { id: 'k1', customerId: 'c3', type: 'suspension', date: `${day(-6)}T09:20`, reason: 'Falta de pago', user: 'Administrador', source: 'manual' },
  { id: 'k2', customerId: 'c8', type: 'suspension', date: `${day(-3)}T10:05`, reason: 'Falta de pago', user: 'Administrador', source: 'manual' },
  { id: 'k3', customerId: 'c15', type: 'suspension', date: `${day(-1)}T16:40`, reason: 'Falta de pago', note: 'Se notificó por WhatsApp.', user: 'Caja', source: 'manual' },
  { id: 'k4', customerId: 'c1', type: 'suspension', date: `${day(-48)}T08:30`, reason: 'Falta de pago', user: 'Administrador', source: 'manual' },
  { id: 'k5', customerId: 'c1', type: 'reconexion', date: `${day(-47)}T12:10`, reason: 'Pago registrado', user: 'Caja', source: 'manual' },
  { id: 'k6', customerId: 'c13', type: 'suspension', date: `${day(-20)}T09:00`, reason: 'Solicitud del cliente', note: 'Viaje por un mes.', user: 'Administrador', source: 'manual' },
  { id: 'k7', customerId: 'c13', type: 'reconexion', date: `${day(-9)}T15:30`, reason: 'Solicitud del cliente', user: 'Administrador', source: 'manual' },
];

export const tasks: Task[] = [
  { id: 't1', title: 'Revisar señal de fibra', description: 'El cliente reporta lentitud. Verificar potencia óptica y conectores.', category: 'soporte', status: 'pendiente', priority: 'alta', dueDate: day(0), dueTime: '09:00', customerId: 'c7', assignee: 'Técnico 1' },
  { id: 't2', title: 'Instalación nueva', description: 'Llevar ONU, router y 150 m de acometida.', category: 'instalacion', status: 'en_progreso', priority: 'alta', dueDate: day(0), dueTime: '10:30', customerId: 'c11', assignee: 'Técnico 2' },
  { id: 't3', title: 'Corte por falta de pago', description: 'Dos facturas vencidas. Confirmar antes con caja.', category: 'corte', status: 'pendiente', priority: 'media', dueDate: day(0), dueTime: '14:00', customerId: 'c12', assignee: 'Técnico 1' },
  { id: 't4', title: 'Llamar para confirmar pago', description: 'Cliente prometió transferir hoy.', category: 'otra', status: 'pendiente', priority: 'media', dueDate: day(0), dueTime: '16:00', customerId: 'c4', assignee: 'Caja' },
  { id: 't5', title: 'Reconexión tras pago', description: 'Pagó en oficina, reconectar y verificar navegación.', category: 'reconexion', status: 'completada', priority: 'alta', dueDate: day(0), dueTime: '08:15', customerId: 'c13', assignee: 'Técnico 2' },
  { id: 't6', title: 'Cambio de conector en caja NAP', description: 'Caja NAP 14, puerto 3 con atenuación alta.', category: 'mantenimiento', status: 'pendiente', priority: 'alta', dueDate: day(-1), dueTime: '11:00', assignee: 'Técnico 1' },
  { id: 't7', title: 'Instalación de plan negocio', description: 'Coordinar con el encargado del local.', category: 'instalacion', status: 'pendiente', priority: 'media', dueDate: day(1), dueTime: '09:30', customerId: 'c17', assignee: 'Técnico 2' },
  { id: 't8', title: 'Mantenimiento preventivo torre', description: 'Revisar alineación de antenas del sector rural.', category: 'mantenimiento', status: 'pendiente', priority: 'baja', dueDate: day(2), dueTime: '08:00', assignee: 'Técnico 1' },
  { id: 't9', title: 'Router se reinicia solo', description: 'Posible fuente dañada; llevar reemplazo.', category: 'soporte', status: 'pendiente', priority: 'media', dueDate: day(1), dueTime: '15:00', customerId: 'c18', assignee: 'Técnico 2' },
  { id: 't10', title: 'Revisar inventario de ONUs', description: 'Contar equipos disponibles para instalaciones de la semana.', category: 'otra', status: 'pendiente', priority: 'baja', dueDate: day(3), assignee: 'Administrador' },
  { id: 't11', title: 'Corte programado', description: 'Factura vencida, sin respuesta del cliente.', category: 'corte', status: 'pendiente', priority: 'media', dueDate: day(1), dueTime: '10:00', customerId: 'c21', assignee: 'Técnico 1' },
  { id: 't12', title: 'Actualizar firmware OLT Norte', description: 'Ventana de mantenimiento nocturna.', category: 'mantenimiento', status: 'completada', priority: 'media', dueDate: day(-2), dueTime: '23:00', assignee: 'Administrador' },
];

/** Notas de ejemplo del expediente de algunos clientes. */
export const customerNotes: CustomerNote[] = [
  { id: 'note-1', customerId: 'c1', category: 'instalacion', text: 'ONU instalada en la sala, junto al televisor. Cable de acometida por el poste de la esquina (caja NAP-03, puerto 5).', createdAt: `${day(-120)}T10:30:00`, author: 'Técnico Juan' },
  { id: 'note-2', customerId: 'c1', category: 'administrativa', text: 'Cliente prefiere que le escriban por WhatsApp antes de visitar. Paga siempre por transferencia.', createdAt: `${day(-40)}T16:05:00`, author: 'Administrador' },
  { id: 'note-3', customerId: 'c1', category: 'tecnica', text: 'Señal RX estable en -19 dBm. Router reemplazado por modelo WiFi 6 en la última visita.', createdAt: `${day(-8)}T11:20:00`, author: 'Técnico Juan' },
  { id: 'note-4', customerId: 'c4', category: 'interna', text: 'Ha pedido prórroga dos veces este año. Confirmar pago antes de reconectar.', createdAt: `${day(-15)}T09:10:00`, author: 'Administrador' },
  { id: 'note-5', customerId: 'c5', category: 'general', text: 'Local comercial; horario de atención de 8:00 a 19:00. Pedir por el encargado Don Ramiro.', createdAt: `${day(-60)}T12:00:00`, author: 'Administrador' },
];
