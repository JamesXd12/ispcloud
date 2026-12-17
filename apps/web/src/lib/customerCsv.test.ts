import { describe, expect, it } from 'vitest';
import { decodeText, parseCsv, toCsv } from '@/lib/csv';
import { customersToCsv, readCustomersCsv } from '@/lib/customerCsv';
import type { Customer } from '@/types';

const plans = [{ id: 'p1', name: 'Hogar 100', downMbps: 100, upMbps: 50, price: 25 }];

describe('CSV', () => {
  it('respeta comillas, saltos de línea y el separador del archivo', () => {
    expect(parseCsv('a,b\r\n"uno, dos","di ""hola""\nya"\r\n\r\nfin,1')).toEqual([
      { line: 1, cells: ['a', 'b'] }, { line: 2, cells: ['uno, dos', 'di "hola"\nya'] }, { line: 5, cells: ['fin', '1'] }]);
    expect(parseCsv(toCsv([['x;y', 'ñ "z"']]))[0].cells).toEqual(['x;y', 'ñ "z"']);
  });

  it('lee la codificación de Windows que usa Excel', () => {
    expect(decodeText(new Uint8Array([0x50, 0xe9, 0x72, 0x65, 0x7a]).buffer)).toBe('Pérez');
  });
});

describe('importar clientes', () => {
  it('importa filas válidas, repone el cero que borra Excel y entiende fechas locales', () => {
    const { customers, errors } = readCustomersCsv('NOMBRE;Teléfono;Cedula;Ciudad;Plan;Estado;Fecha de corte\nAna Pérez;991234567;;Quito;hogar 100;;5/1/2027', plans, []);
    expect(errors).toEqual([]);
    expect(customers[0]).toMatchObject({ name: 'Ana Pérez', phone: '0991234567', city: 'Quito', planId: 'p1', status: 'activo', nextCutDate: '2027-01-05' });
  });

  it('señala la fila y el motivo de cada problema sin descartar las demás', () => {
    const csv = ['Nombre;Celular;Ciudad;Plan;Fecha límite', 'Ana;0991234567;Quito;;', 'Luis;123;;Otro;31/02/2026', 'ANA;0991234567;Quito;;'].join('\n');
    const { customers, errors } = readCustomersCsv(csv, plans, []);
    expect(customers.map(item => item.name)).toEqual(['Ana']);
    expect(errors.map(item => item.line)).toEqual([3, 4]);
    expect(errors[0].message).toContain('celular');
    expect(errors[0].message).toContain('«Otro»');
    expect(errors[0].message).toContain('fecha');
    expect(errors[1].message).toContain('ya existe');
  });

  it('avisa si faltan columnas obligatorias', () => {
    expect(readCustomersCsv('Nombre;Correo\nAna;a@prueba.test', plans, []).errors[0].message).toContain('Celular, Ciudad');
  });

  it('lo exportado se puede volver a importar, y no duplica a los que ya existen', () => {
    const ana: Customer = { id: 'c1', code: 'CL-0001', name: 'Ana; hija', phone: '0991234567', city: 'Quito', planId: 'p1', status: 'suspendido', tags: ['VIP', 'negocio'] };
    const csv = toCsv(customersToCsv([ana], plans));
    expect(readCustomersCsv(csv, plans, []).customers[0]).toMatchObject({ name: 'Ana; hija', planId: 'p1', status: 'suspendido', tags: ['VIP', 'negocio'] });
    expect(readCustomersCsv(csv, plans, [ana]).customers).toEqual([]);
  });
});
