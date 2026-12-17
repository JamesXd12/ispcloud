import { expect, it } from 'vitest';
import { createTestD1 } from './sqliteD1';

const payload = {
  plans: [{ id: 'p1', name: 'Hogar', downMbps: 100, upMbps: 50, price: 20.1 }],
  customers: [
    { id: 'c1', code: 'CL-0001', name: 'Rosa', phone: '0991234567', email: 'rosa@correo.test', city: 'Manta', sector: 'Centro', address: 'Calle 1', reference: 'Casa verde', planId: 'p1', status: 'suspendido', identification: '1710034065', tags: ['vip', 'centro'], nextCutDate: '2026-12-28', lat: -0.9, lng: -80.4 },
    { id: 'c2', code: 'CL-0002', name: 'Luis', phone: '0987654321', city: 'Quito', planId: 'borrado', status: 'pendiente' },
    { id: 'c3', code: 'CL-0003', name: 'Eva', phone: '0987654322', city: '', planId: 'p1', status: 'activo', nextCutDate: '' },
  ],
  services: [{ id: 's1', customerId: 'c1', type: 'Fibra', ip: '10.0.0.2', onu: 'ONU-1', installedAt: '2026-01-01', pppoeUser: 'rosa' }],
  invoices: [
    { id: 'F1', customerId: 'c1', period: '2026-11', amount: 20.1, status: 'vencida', dueDate: '2026-11-05' },
    { id: 'F2', customerId: 'c1', period: '2026-10', amount: 20.1, status: 'pagada' },
    { id: 'F3', customerId: 'c1', period: '2026-10', amount: 20.1, status: 'pendiente', dueDate: '2026-10-08' },
    { id: 'F4', customerId: 'c3', period: '2026-11', amount: 15, status: 'pendiente', dueDate: '2026-11-09', concept: 'Equipo' },
  ],
  payments: [
    { id: 'P1', invoiceId: 'F1', customerId: 'c1', method: 'Efectivo', amount: 5.05, date: '2026-11-04', user: 'Ana' },
    { id: 'P2', invoiceId: 'F2', customerId: 'c1', method: 'Tarjeta', amount: 20.1, date: '2026-10-03T10:00' },
  ],
  tasks: [
    { id: 't1', title: 'Instalar', description: '', category: 'instalacion', status: 'en_progreso', priority: 'alta', dueDate: '2026-12-10', dueTime: '10:30', customerId: 'c1', assignee: 'Téc' },
    { id: 't2', title: 'Cortar', description: 'Poste', category: 'corte', status: 'completada', priority: 'media', dueDate: '2026-12-01', customerId: 'no-existe' },
  ],
  cutEvents: [{ id: 'e1', customerId: 'c1', type: 'suspension', date: '2026-11-20T09:00', reason: 'Mora', user: 'Ana', source: 'manual' }],
  customerNotes: [{ id: 'n1', customerId: 'c1', category: 'general', text: 'Llamar por la tarde', createdAt: '2026-11-01T10:00', author: 'Ana' }],
  networkDevices: [], expenses: [{ id: 'g1', amount: 3 }], cashClosures: [], attachments: [], customerActivity: [],
};

it('la migración pasa el JSON anterior a tablas sin perder registros ni mezclar empresas', () => {
  const { sqlite, migrateFrom } = createTestD1('0006');
  const save = sqlite.prepare('INSERT INTO tenant_app_data (tenant_id, payload, version, updated_at) VALUES (?, ?, 3, 0)');
  const empty = Object.fromEntries(Object.keys(payload).map(key => [key, []]));
  for (const tenant of ['a', 'b', 'vacia']) {
    sqlite.prepare("INSERT INTO tenants (id, name, slug, status, created_at) VALUES (?, ?, ?, 'active', 0)").run(tenant, tenant, tenant);
    save.run(tenant, JSON.stringify(tenant === 'vacia' ? empty : payload));
  }
  const archive = sqlite.prepare('SELECT * FROM tenant_app_data').all();
  migrateFrom('0006');

  // Dos empresas con los mismos identificadores conservan cada una lo suyo.
  for (const table of ['plans', 'customers', 'invoices', 'payments', 'tasks'] as const) {
    expect(sqlite.prepare(`SELECT tenant_id, COUNT(*) AS total FROM ${table} GROUP BY tenant_id`).all()).toEqual(['a', 'b'].map(tenant_id => ({ tenant_id, total: payload[table].length })));
  }
  expect(sqlite.prepare('SELECT * FROM tenant_app_data').all()).toEqual(archive);
  expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);

  const all = (sql: string) => sqlite.prepare(sql).all();
  expect(all("SELECT price_cents FROM plans WHERE tenant_id = 'a'")).toEqual([{ price_cents: 2010 }]);
  expect(all("SELECT code, address, reference, lat, plan_id, cut_day, status, cut_at FROM customers WHERE tenant_id = 'a' ORDER BY id")).toEqual([
    { code: 'CL-0001', address: 'Calle 1, Centro, Manta', reference: 'Casa verde', lat: -0.9, plan_id: 'p1', cut_day: 28, status: 'cortado', cut_at: '2026-11-20' },
    { code: 'CL-0002', address: 'Quito', reference: null, lat: null, plan_id: null, cut_day: 5, status: 'cortado', cut_at: null },
    { code: 'CL-0003', address: null, reference: null, lat: null, plan_id: 'p1', cut_day: 5, status: 'activo', cut_at: null },
  ]);
  expect(all("SELECT notes FROM customers WHERE tenant_id = 'a' ORDER BY id").map(row => row.notes)).toEqual([
    'Cédula/RUC: 1710034065\nCorreo: rosa@correo.test\nEtiquetas: vip, centro\nConexión: Fibra · IP 10.0.0.2 · ONU ONU-1 · PPPoE rosa\n2026-11-01 · Ana: Llamar por la tarde',
    'Pendiente de instalación', null,
  ]);
  expect(all("SELECT id, concept, amount_cents, paid_cents, due_date FROM invoices WHERE tenant_id = 'a' ORDER BY id")).toEqual([
    { id: 'F1', concept: null, amount_cents: 2010, paid_cents: 505, due_date: '2026-11-05' },
    { id: 'F2', concept: null, amount_cents: 2010, paid_cents: 2010, due_date: '2026-10-05' },
    { id: 'F3', concept: 'Mensualidad repetida', amount_cents: 2010, paid_cents: 0, due_date: '2026-10-08' },
    { id: 'F4', concept: 'Equipo', amount_cents: 1500, paid_cents: 0, due_date: '2026-11-09' },
  ]);
  expect(all("SELECT id, receipt_id, amount_cents, method, date FROM payments WHERE tenant_id = 'a' ORDER BY id")).toEqual([
    { id: 'P1', receipt_id: 'P1', amount_cents: 505, method: 'efectivo', date: '2026-11-04' }, { id: 'P2', receipt_id: 'P2', amount_cents: 2010, method: 'tarjeta', date: '2026-10-03' },
  ]);
  expect(all("SELECT kind, status, customer_id, description, completed_at FROM tasks WHERE tenant_id = 'a' ORDER BY id")).toEqual([
    { kind: 'instalacion', status: 'en_proceso', customer_id: 'c1', description: 'Hora: 10:30\nPrioridad alta', completed_at: null },
    { kind: 'otra', status: 'completada', customer_id: null, description: 'Poste', completed_at: '2026-12-01' },
  ]);
});
