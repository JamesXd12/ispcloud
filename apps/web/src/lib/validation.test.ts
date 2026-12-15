import { describe, expect, it } from 'vitest';
import { isValidEcuadorId, isValidEcuadorPhone, isValidEcuadorRuc, isValidIp } from '@/lib/validation';

// Números sintéticos que cumplen el dígito verificador (no corresponden a personas reales a propósito).
const CEDULA = '1700000001';

describe('validación de datos ecuatorianos', () => {
  it('celular', () => {
    expect(isValidEcuadorPhone('099 123 4567')).toBe(true);
    expect(isValidEcuadorPhone('+593 99 123 4567')).toBe(true);
    expect(isValidEcuadorPhone('02 234 5678')).toBe(false); // fijo
    expect(isValidEcuadorPhone('09912345')).toBe(false);
  });

  it('cédula con dígito verificador', () => {
    expect(isValidEcuadorId(CEDULA)).toBe(true);
    expect(isValidEcuadorId('1700000002')).toBe(false);
    expect(isValidEcuadorId('3000000001')).toBe(false); // provincia inexistente
    expect(isValidEcuadorId('17000000')).toBe(false);
  });

  it('RUC de persona natural, sociedad privada y entidad pública', () => {
    expect(isValidEcuadorRuc(`${CEDULA}001`)).toBe(true);
    expect(isValidEcuadorRuc(`${CEDULA}000`)).toBe(false);
    expect(isValidEcuadorRuc('1790000001001')).toBe(true);
    expect(isValidEcuadorRuc('1790000002001')).toBe(false);
    expect(isValidEcuadorRuc('1760000070001')).toBe(true);
    expect(isValidEcuadorRuc('1760000080001')).toBe(false);
    expect(isValidEcuadorRuc('1780000001001')).toBe(false); // tercer dígito 8 no existe
  });
});

describe('isValidIp', () => {
  it('acepta IPv4 y rechaza el resto', () => {
    expect(isValidIp('192.168.1.1')).toBe(true);
    expect(isValidIp('10.0.0.256')).toBe(false);
    expect(isValidIp('10.0.0')).toBe(false);
    expect(isValidIp('10.0.0.a')).toBe(false);
  });
});
