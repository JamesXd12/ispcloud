import { beforeEach, describe, expect, it } from 'vitest';
import type { Customer, CustomerDetail, Invoice, Payment } from '@isp-cloud/shared-types';
import { today } from '../src/http';
import { createHarness, PASSWORD } from './harness';

let harness: Awaited<ReturnType<typeof createHarness>>;
/** Cliente de la API con la sesión y la empresa de una persona. */
type Api = (method: string, path: string, body?: unknown) => ReturnType<typeof harness.call>;
let ana: Api;

const DAY = today();
const MONTH = DAY.slice(0, 7);
const PLAN = { name: 'Hogar 100', downMbps: 100, upMbps: 50, price: 20.1 };

async function as(cookie: string): Promise<Api> {
  const tenant = (await harness.call('GET', '/api/auth/me', { cookie })).body.company.id;
  return (method, path, body) => harness.call(method, `/api${path}`, { cookie, tenant, body });
}
async function member(email: string, role: string) {
  await ana('POST', '/users', { name: 'Persona', email, role, password: PASSWORD });
  return as((await harness.login(email)).cookie);
}
/** Segunda empresa con su propia sesión. */
async function otherCompany() {
  await ana('POST', '/platform/companies', { companyName: 'Otra red', name: 'Beto', email: 'beto@prueba.test', password: PASSWORD });
  const { cookie } = await harness.login('beto@prueba.test');
  await harness.call('POST', '/api/auth/password', { cookie, body: { currentPassword: PASSWORD, newPassword: 'clave-propia-de-beto' } });
  return as(cookie);
}
const addPlan = async (api: Api, changes: object = {}) => (await api('POST', '/plans', { ...PLAN, ...changes })).body.id as string;
const addCustomer = async (api: Api, changes: object = {}) => (await api('POST', '/customers', { name: 'Rosa Vera', phone: '0991234567', ...changes })).body as Customer;
const charge = async (api: Api, customerId: string, amount: number, dueDate = DAY, concept = 'Instalación') => (await api('POST', '/invoices', { customerId, concept, amount, dueDate })).body as Invoice;
const pay = (api: Api, customerId: string, amount: number, id: string = crypto.randomUUID()) => api('POST', '/payments', { id, customerId, amount, method: 'efectivo', date: DAY });
const detail = async (api: Api, id: string) => (await api('GET', `/customers/${id}`)).body as CustomerDetail;

beforeEach(async () => {
  harness = await createHarness();
  ana = await as(harness.owner);
});

describe('recorrido completo', () => {
  it('plan → cliente → factura → pago → resumen → tarea', async () => {
    const planId = await addPlan(ana);
    const customer = await addCustomer(ana, { planId, cutDay: 31 });
    expect(customer).toMatchObject({ code: 'CL-0001', planName: 'Hogar 100', price: 20.1, status: 'activo', balance: 0 });

    expect((await ana('GET', `/invoices/monthly?period=${MONTH}`)).body).toMatchObject({ count: 1, total: 20.1, alreadyBilled: 0 });
    expect((await ana('POST', '/invoices/monthly', { period: MONTH })).body.count).toBe(1);
    const [invoice] = (await ana('GET', `/invoices?period=${MONTH}`)).body as Invoice[];
    expect(invoice).toMatchObject({ customerId: customer.id, amount: 20.1, balance: 20.1, concept: null, status: 'pendiente' });

    expect((await pay(ana, customer.id, 20.1)).body).toEqual({ amount: 20.1, balance: 0, customerStatus: 'activo' });
    const task = (await ana('POST', '/tasks', { title: 'Revisar señal', kind: 'soporte', dueDate: DAY, customerId: customer.id })).body;
    expect((await ana('GET', '/dashboard')).body).toMatchObject({ activeCustomers: 1, cutCustomers: 0, collectedToday: 20.1, collectedMonth: 20.1, overdueInvoices: 0, openTasks: 1 });

    expect((await ana('PATCH', `/tasks/${task.id}`, { status: 'en_proceso' })).body).toMatchObject({ status: 'en_proceso', completedAt: null });
    expect((await ana('PATCH', `/tasks/${task.id}`, { status: 'completada' })).body).toMatchObject({ status: 'completada', completedAt: DAY, customerName: 'Rosa Vera' });
    expect((await ana('GET', '/dashboard')).body.openTasks).toBe(0);
    expect((await detail(ana, customer.id))).toMatchObject({ invoices: [{ status: 'pagada' }], payments: [{ amount: 20.1, user: 'Ana' }], tasks: [{ title: 'Revisar señal' }] });
  });
});

describe('facturas del mes', () => {
  it('repetir o generar a la vez no duplica, y omite cortados y sin plan', async () => {
    const planId = await addPlan(ana);
    await addCustomer(ana, { planId });
    await addCustomer(ana, { planId, status: 'cortado' });
    await addCustomer(ana);
    const results = await Promise.all([1, 2].map(() => ana('POST', '/invoices/monthly', { period: MONTH })));
    expect(results.map(result => result.status)).toEqual([201, 201]);
    expect((await ana('POST', '/invoices/monthly', { period: MONTH })).body).toMatchObject({ count: 0, alreadyBilled: 1, withoutPlan: 1 });
    expect((await ana('GET', `/invoices?period=${MONTH}`)).body).toHaveLength(1);
  });

  it('en meses cortos vence el último día y rechaza meses lejanos', async () => {
    const customer = await addCustomer(ana, { planId: await addPlan(ana), cutDay: 31 });
    expect((await ana('POST', '/invoices/monthly', { period: '2026-02' })).status).toBe(201);
    expect((await detail(ana, customer.id)).invoices[0]).toMatchObject({ dueDate: '2026-02-28', status: 'vencida' });
    for (const period of ['2099-01', '2026-13', null]) expect((await ana('POST', '/invoices/monthly', { period })).status).toBe(400);
  });

  it('cambiar el precio del plan no altera lo ya facturado', async () => {
    const planId = await addPlan(ana);
    await addCustomer(ana, { planId });
    await ana('POST', '/invoices/monthly', { period: MONTH });
    await ana('PUT', `/plans/${planId}`, { ...PLAN, price: 35 });
    expect((await ana('GET', `/invoices?period=${MONTH}`)).body[0].amount).toBe(20.1);
  });
});

describe('pagos', () => {
  it('reparte del más antiguo al más nuevo sin errores de centavos', async () => {
    const { id } = await addCustomer(ana);
    await charge(ana, id, 10.1, '2026-03-05', 'Nueva');
    await charge(ana, id, 10.2, '2026-01-05', 'Antigua');
    expect((await pay(ana, id, 10.3)).body).toMatchObject({ balance: 10 });
    const { invoices, customer } = await detail(ana, id);
    expect(invoices.map(invoice => [invoice.concept, invoice.balance])).toEqual([['Nueva', 10], ['Antigua', 0]]);
    expect(customer).toMatchObject({ overdue: 10, overdueSince: '2026-03-05' });
  });

  it('no acepta más del saldo ni registra dos veces el mismo cobro', async () => {
    const { id } = await addCustomer(ana);
    expect((await pay(ana, id, 5)).body.detail).toContain('no tiene saldo');
    await charge(ana, id, 20);
    const excess = await pay(ana, id, 20.01);
    expect(excess.status).toBe(409);
    expect(excess.body.detail).toContain('$20.00');
    expect((await pay(ana, id, 5, 'recibo-1')).status).toBe(201);
    expect((await pay(ana, id, 5, 'recibo-1')).body).toMatchObject({ amount: 5, balance: 15 });
    expect((await detail(ana, id)).payments).toHaveLength(1);
    const results = await Promise.all([15, 15].map(amount => pay(ana, id, amount)));
    expect(results.map(result => result.status).sort()).toEqual([201, 409]);
  });

  it('anular un pago devuelve el saldo; solo lo hace un administrador', async () => {
    const { id } = await addCustomer(ana);
    const invoice = await charge(ana, id, 20);
    const operator = await member('luis@prueba.test', 'operador');
    expect((await pay(operator, id, 20)).status).toBe(201);
    const [payment] = (await ana('GET', `/payments?month=${MONTH}`)).body as Payment[];
    expect(payment).toMatchObject({ amount: 20, method: 'efectivo', concept: 'Instalación' });
    expect((await ana('DELETE', `/invoices/${invoice.id}`)).status).toBe(409);
    expect((await operator('DELETE', `/payments/${payment.id}`)).status).toBe(403);
    expect((await ana('DELETE', `/payments/${payment.id}`)).status).toBe(204);
    expect((await detail(ana, id)).customer.balance).toBe(20);
    expect((await ana('DELETE', `/invoices/${invoice.id}`)).status).toBe(204);
  });

  it('valida monto, forma y fecha', async () => {
    const { id } = await addCustomer(ana);
    const result = await ana('POST', '/payments', { id: 'x', customerId: id, amount: 0, method: 'bitcoin', date: '2026-02-31' });
    expect(result.status).toBe(400);
    expect(Object.keys(result.body.fields).sort()).toEqual(['amount', 'date', 'method']);
    expect((await ana('POST', '/payments', { id: 'x', customerId: id, amount: 1, method: 'efectivo', date: '2090-01-01' })).body.fields).toHaveProperty('date');
  });
});

describe('clientes', () => {
  it('edita solo lo enviado y recuerda desde cuándo está cortado', async () => {
    const { id } = await addCustomer(ana, { address: 'Calle 1', lat: -0.9, lng: -80.4 });
    expect((await ana('PATCH', `/customers/${id}`, { status: 'cortado' })).body).toMatchObject({ status: 'cortado', cutAt: DAY, address: 'Calle 1', lat: -0.9 });
    harness.db.sqlite.prepare("UPDATE customers SET cut_at = '2026-01-01'").run();
    expect((await ana('PATCH', `/customers/${id}`, { status: 'cortado', notes: 'Avisado' })).body).toMatchObject({ cutAt: '2026-01-01', notes: 'Avisado' });
    expect((await ana('PATCH', `/customers/${id}`, { status: 'activo' })).body).toMatchObject({ status: 'activo', cutAt: null, notes: 'Avisado' });
  });

  it('señala cada dato inválido', async () => {
    const result = await ana('POST', '/customers', { name: ' ', phone: 'abc', cutDay: 40, lat: 200, lng: 1, status: 'otro' });
    expect(result.status).toBe(400);
    expect(Object.keys(result.body.fields).sort()).toEqual(['cutDay', 'lat', 'name', 'phone', 'status']);
  });

  it('los códigos no se repiten aunque se creen a la vez', async () => {
    const created = await Promise.all(Array.from({ length: 5 }, () => addCustomer(ana)));
    expect(new Set(created.map(customer => customer.code)).size).toBe(5);
  });

  it('importa todos o ninguno', async () => {
    await addCustomer(ana);
    const rows = [{ name: 'A', phone: '0991111111' }, { name: 'B', phone: '0992222222', cutDay: 15 }];
    expect((await ana('POST', '/customers/import', { customers: [...rows, { name: 'C' }] })).body.detail).toContain('Cliente 3');
    expect((await ana('POST', '/customers/import', { customers: [...rows, { name: 'C', phone: '0993333333', planId: 'no-existe' }] })).status).toBe(400);
    expect((await ana('POST', '/customers/import', { customers: rows })).body).toEqual({ created: 2 });
    expect(((await ana('GET', '/customers')).body as Customer[]).map(customer => [customer.name, customer.code, customer.cutDay])).toEqual([['A', 'CL-0002', 5], ['B', 'CL-0003', 15], ['Rosa Vera', 'CL-0001', 5]]);
  });

  it('con facturas no se elimina; sin ellas sí, y sus tareas quedan sin cliente', async () => {
    const [billed, mistake] = [await addCustomer(ana), await addCustomer(ana)];
    await charge(ana, billed.id, 5);
    await ana('POST', '/tasks', { title: 'Instalar', kind: 'instalacion', dueDate: DAY, customerId: mistake.id });
    expect((await ana('DELETE', `/customers/${billed.id}`)).status).toBe(409);
    expect((await ana('DELETE', `/customers/${mistake.id}`)).status).toBe(204);
    expect((await ana('GET', '/tasks')).body).toMatchObject([{ title: 'Instalar', customerId: null }]);
  });

  it('un plan con clientes no se elimina', async () => {
    const planId = await addPlan(ana);
    const { id } = await addCustomer(ana, { planId });
    expect((await ana('DELETE', `/plans/${planId}`)).status).toBe(409);
    await ana('PATCH', `/customers/${id}`, { planId: null });
    expect((await ana('DELETE', `/plans/${planId}`)).status).toBe(204);
  });
});

describe('permisos', () => {
  it('lectura consulta todo y no guarda nada; operador no cambia planes ni empresa', async () => {
    const reader = await member('ver@prueba.test', 'lectura');
    const operator = await member('luis@prueba.test', 'operador');
    for (const path of ['/plans', '/customers', `/invoices?period=${MONTH}`, `/payments?month=${MONTH}`, '/tasks', '/dashboard', '/company']) expect((await reader('GET', path)).status).toBe(200);
    const writes: [string, string][] = [['POST', '/plans'], ['POST', '/customers'], ['POST', '/customers/import'], ['PATCH', '/customers/x'], ['DELETE', '/customers/x'], ['POST', '/invoices'], ['POST', '/invoices/monthly'],
      ['DELETE', '/invoices/x'], ['POST', '/payments'], ['DELETE', '/payments/x'], ['POST', '/tasks'], ['PATCH', '/tasks/x'], ['DELETE', '/tasks/x'], ['PUT', '/company']];
    for (const [method, path] of writes) expect([path, (await reader(method, path, {})).status]).toEqual([path, 403]);
    expect((await operator('POST', '/plans', PLAN)).status).toBe(403);
    expect((await operator('PUT', '/company', { name: 'X' })).status).toBe(403);
    expect((await operator('POST', '/customers', { name: 'Ok', phone: '0991234567' })).status).toBe(201);
  });

  it('sin sesión o desde otro origen no responde, y las rutas retiradas no existen', async () => {
    expect((await harness.call('GET', '/api/customers')).status).toBe(401);
    expect((await harness.call('POST', '/api/customers', { cookie: harness.owner, origin: 'http://otro.test', body: {} })).status).toBe(403);
    for (const path of ['/app-data', '/monitoring/status', '/events', '/devices']) expect((await ana('GET', path)).status).toBe(404);
  });

  it('el administrador guarda los datos de su empresa', async () => {
    expect((await ana('PUT', '/company', { name: 'Red Norte', phone: '0991234567', address: '', taxId: null })).body).toEqual({ name: 'Red Norte', phone: '0991234567', address: null, taxId: null });
    expect((await ana('GET', '/auth/me')).body.company.name).toBe('Red Norte');
  });
});

describe('separación entre empresas', () => {
  it('ninguna ruta lee, cambia ni enlaza registros de otra empresa', async () => {
    const beto = await otherCompany();
    const planId = await addPlan(ana);
    const customer = await addCustomer(ana, { planId });
    const invoice = await charge(ana, customer.id, 30, '2026-01-05');
    await pay(ana, customer.id, 10);
    const payment = (await ana('GET', `/payments?month=${MONTH}`)).body[0] as Payment;
    const task = (await ana('POST', '/tasks', { title: 'Privada', kind: 'otra', dueDate: DAY, customerId: customer.id })).body;
    const before = JSON.stringify([await detail(ana, customer.id), (await ana('GET', '/plans')).body]);

    for (const path of ['/plans', '/customers', `/invoices?period=${MONTH}`, `/payments?month=${MONTH}`, '/tasks']) expect((await beto('GET', path)).body).toEqual([]);
    expect((await beto('GET', '/dashboard')).body).toMatchObject({ activeCustomers: 0, collectedToday: 0, overdueInvoices: 0, openTasks: 0, debtors: [], nextTasks: [], hasPlans: false });
    expect((await beto('GET', '/company')).body.name).toBe('Otra red');

    const attempts: [string, string, unknown, number][] = [
      ['GET', `/customers/${customer.id}`, undefined, 404], ['PATCH', `/customers/${customer.id}`, { name: 'X' }, 404], ['DELETE', `/customers/${customer.id}`, undefined, 404],
      ['PUT', `/plans/${planId}`, PLAN, 404], ['DELETE', `/plans/${planId}`, undefined, 404], ['POST', '/customers', { name: 'X', phone: '0991234567', planId }, 400],
      ['POST', '/invoices', { customerId: customer.id, concept: 'X', amount: 1, dueDate: DAY }, 404], ['DELETE', `/invoices/${invoice.id}`, undefined, 404],
      ['POST', '/payments', { id: 'x', customerId: customer.id, amount: 1, method: 'efectivo', date: DAY }, 404], ['DELETE', `/payments/${payment.id}`, undefined, 404],
      ['PATCH', `/tasks/${task.id}`, { status: 'completada' }, 404], ['DELETE', `/tasks/${task.id}`, undefined, 404], ['POST', '/tasks', { title: 'X', kind: 'otra', dueDate: DAY, customerId: customer.id }, 400],
    ];
    for (const [method, path, body, status] of attempts) expect([method, path, (await beto(method, path, body)).status]).toEqual([method, path, status]);
    expect(JSON.stringify([await detail(ana, customer.id), (await ana('GET', '/plans')).body])).toBe(before);

    // Cada empresa numera sus clientes desde el principio y factura solo a los suyos.
    const own = await addCustomer(beto, { planId: await addPlan(beto) });
    expect(own.code).toBe('CL-0001');
    expect((await beto('POST', '/invoices/monthly', { period: MONTH })).body.count).toBe(1);
    expect((await detail(ana, customer.id)).invoices).toHaveLength(1);
  });
});
