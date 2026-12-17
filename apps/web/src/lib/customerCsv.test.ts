import { describe, expect, it } from 'vitest';
import { parseCsv, toCsv } from '@/lib/csv';
import { customersToCsv, readCustomersCsv } from '@/lib/customerCsv';
import type { Customer, Plan } from '@/types';

const plans: Plan[] = [{ id: 'p1', name: 'Hogar Básico', downMbps: 50, upMbps: 25, price: 20, customers: 0 }];
const read = (text: string, existing: Customer[] = []) => readCustomersCsv(text, plans, existing);

describe('parseCsv', () => {
  it('respeta comillas, separadores y saltos dentro de una celda', () => {
    expect(parseCsv('a;b\r\n"x;1";"dijo ""hola""\nchao"\n\n c ;d')).toEqual([
      { line: 1, cells: ['a', 'b'] }, { line: 2, cells: ['x;1', 'dijo "hola"\nchao'] }, { line: 5, cells: ['c', 'd'] },
    ]);
    expect(parseCsv('a,b\n1,2')[1].cells).toEqual(['1', '2']);
  });
});

describe('importar clientes', () => {
  it('lee las filas correctas y explica las que no', () => {
    const result = read('Nombre;Teléfono;Plan;Día de corte;Estado\nRosa;991234567;hogar basico;15;\n;123;Otro;40;raro\nROSA;0991234567;;;');
    expect(result.customers).toEqual([{ name: 'Rosa', phone: '0991234567', planId: 'p1', cutDay: 15, status: 'activo', address: null, reference: null, notes: null, lat: null, lng: null }]);
    expect(result.errors).toEqual([
      { line: 3, message: 'Sin nombre: falta el nombre, el teléfono no es válido, no existe el plan «Otro», el estado debe ser activo o cortado, el día de corte debe ir de 1 a 31.' },
      { line: 4, message: 'ROSA: ya existe ese cliente.' },
    ]);
  });

  it('acepta archivos de la versión anterior sin perder columnas', () => {
    const [customer] = read('Nombre;Celular;Cédula o RUC;Correo;Ciudad;Dirección;Sector;Estado;Fecha límite\nLuis;0987654321;1710034065;l@x.test;Manta;Calle 1;Centro;suspendido;28/12/2026').customers;
    expect(customer).toMatchObject({ status: 'cortado', cutDay: 28, address: 'Calle 1, Centro, Manta', notes: 'Cédula/RUC: 1710034065\nCorreo: l@x.test' });
  });

  it('pide las columnas obligatorias', () => {
    expect(read('Cliente\nRosa').errors[0].message).toContain('Teléfono');
    expect(read('').errors[0].message).toContain('vacío');
  });

  it('lo exportado se puede volver a importar', () => {
    const [input] = read('Nombre;Teléfono;Plan;Dirección\nRosa;0991234567;Hogar Básico;"Calle 1; casa 2"').customers;
    const customer: Customer = { ...input, id: 'c', code: 'CL-0001', planName: 'Hogar Básico', price: 20, cutAt: null, balance: 0, overdue: 0, overdueSince: null };
    expect(read(toCsv(customersToCsv([customer]))).customers).toEqual([input]);
    expect(read(toCsv(customersToCsv([customer])), [customer]).errors[0].message).toContain('ya existe');
  });
});
