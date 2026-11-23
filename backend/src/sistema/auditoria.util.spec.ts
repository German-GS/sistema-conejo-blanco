import { describe, expect, it } from 'vitest';
import { describirPeticion, filtroValido, paraLike } from './auditoria.util.js';

const AHORA = Date.UTC(2026, 9, 30, 20, 0); // 30/10/2026 14:00 en Costa Rica

describe('filtroValido', () => {
  it('sin fechas: los últimos 7 días hasta hoy (hora de Costa Rica)', () => {
    const f = filtroValido({}, AHORA);
    expect(f).toMatchObject({ desde: '2026-10-24', hasta: '2026-10-30', pagina: 1, limite: 50 });
    expect(f.desdeTs).toBe('2026-10-24T06:00:00.000Z');
    expect(f.hastaTs).toBe('2026-10-31T06:00:00.000Z');
  });
  it('de madrugada en Costa Rica el «hoy» sigue siendo el de allá, no el de UTC', () => {
    expect(filtroValido({}, Date.UTC(2026, 9, 31, 3, 0)).hasta).toBe('2026-10-30');
  });
  it('acepta fechas válidas, no deja pasar el futuro ni invertir el rango, y limita a 366 días', () => {
    expect(filtroValido({ desde: '2026-10-01', hasta: '2026-10-10' }, AHORA)).toMatchObject({ desde: '2026-10-01', hasta: '2026-10-10' });
    expect(filtroValido({ hasta: '2027-01-01' }, AHORA).hasta).toBe('2026-10-30');
    expect(filtroValido({ desde: '2026-10-20', hasta: '2026-10-10' }, AHORA).desde).toBe('2026-10-10');
    expect(filtroValido({ desde: '2020-01-01' }, AHORA).desde).toBe('2025-10-30');
  });
  it('fechas malas se ignoran', () => {
    expect(filtroValido({ desde: 'ayer', hasta: '2026-13-45' }, AHORA)).toMatchObject({ desde: '2026-10-24', hasta: '2026-10-30' });
  });
  it('acota el límite y la página, y solo acepta áreas simples y resultados conocidos', () => {
    expect(filtroValido({ limite: '9999', pagina: '-3' }, AHORA)).toMatchObject({ limite: 500, pagina: 1 });
    expect(filtroValido({ limite: 'x' }, AHORA).limite).toBe(50);
    expect(filtroValido({ area: 'ventas', resultado: 'error' }, AHORA)).toMatchObject({ area: 'ventas', resultado: 'error' });
    expect(filtroValido({ area: "x'; DROP", resultado: 'raro' }, AHORA)).toMatchObject({ area: undefined, resultado: undefined });
  });
  it('recorta los textos de búsqueda', () => {
    expect(filtroValido({ texto: '  hola  ', usuario: 'a'.repeat(200) }, AHORA)).toMatchObject({ texto: 'hola', usuario: 'a'.repeat(80) });
    expect(filtroValido({ texto: '   ' }, AHORA).texto).toBeUndefined();
  });
});

describe('paraLike', () => {
  it('escapa los comodines', () => {
    expect(paraLike('50%_a\\b')).toBe('50\\%\\_a\\\\b');
  });
});

describe('describirPeticion', () => {
  it('redacta en lenguaje claro y no muestra identificadores', () => {
    expect(describirPeticion('POST', '/facturas')).toBe('Creó · facturas');
    expect(describirPeticion('PATCH', '/clientes/9?x=1')).toBe('Modificó · clientes');
    expect(describirPeticion('DELETE', '/inventario/3f2b8c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f')).toBe('Eliminó · inventario');
  });
  it('reconoce acciones al final de la ruta', () => {
    expect(describirPeticion('POST', '/facturas/12/anular')).toBe('Anuló · facturas');
    expect(describirPeticion('POST', '/contabilidad/cierres/4/reabrir')).toBe('Reabrió · contabilidad › cierres');
  });
  it('los accesos tienen frases propias', () => {
    expect(describirPeticion('POST', '/auth/login')).toBe('Inició sesión');
    expect(describirPeticion('POST', '/auth/change-password')).toBe('Cambió su contraseña');
    expect(describirPeticion('GET', '/auth/login')).toBe('Consultó · auth › login');
  });
  it('rutas largas y vacías', () => {
    expect(describirPeticion('GET', '/cuentas-bancarias/exportar')).toBe('Exportó · cuentas bancarias');
    expect(describirPeticion('POST', '/')).toBe('Creó · sistema');
  });
});
