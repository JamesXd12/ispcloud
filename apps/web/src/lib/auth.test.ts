import { describe, expect, it } from 'vitest';
import { ROLE_LEVEL, safeNext } from '@/lib/auth';

describe('safeNext', () => {
  it('acepta rutas del panel', () => {
    expect(safeNext('/admin/dispositivos?tipo=olt')).toBe('/admin/dispositivos?tipo=olt');
  });
  it('rechaza destinos externos o fuera del panel', () => {
    for (const next of [null, '', '/', '//evil.test/admin', 'https://evil.test/admin', '/login', 'javascript:alert(1)']) {
      expect(safeNext(next)).toBe('/admin');
    }
  });
});

describe('ROLE_LEVEL', () => {
  it('ordena los roles de menor a mayor permiso', () => {
    expect(ROLE_LEVEL.lectura).toBeLessThan(ROLE_LEVEL.operador);
    expect(ROLE_LEVEL.operador).toBeLessThan(ROLE_LEVEL.admin);
  });
});
