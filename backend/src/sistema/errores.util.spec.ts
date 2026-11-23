import { describe, expect, it } from 'vitest';
import { normalizarRuta, RegistroErrores } from './errores.util.js';

describe('normalizarRuta', () => {
  it('quita la consulta y cambia identificadores por :id', () => {
    expect(normalizarRuta('/clientes/123/facturas?token=secreto')).toBe('/clientes/:id/facturas');
    expect(normalizarRuta('/x/3f2b8c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f')).toBe('/x/:id');
    expect(normalizarRuta('/x/0123456789abcdef0123')).toBe('/x/:id');
  });
  it('acota el largo y no deja vacío', () => {
    expect(normalizarRuta('/a'.repeat(200)).length).toBeLessThanOrEqual(120);
    expect(normalizarRuta('')).toBe('/');
  });
});

describe('RegistroErrores', () => {
  const nuevo = (t = { v: Date.UTC(2026, 9, 29, 12) }) => ({ r: new RegistroErrores(3, 2, () => t.v), t });

  it('solo cuenta respuestas 5xx', () => {
    const { r } = nuevo();
    r.registrar(200, 'GET', '/a', 5);
    r.registrar(404, 'GET', '/a', 5);
    r.registrar(500, 'get', '/a/1', 12.6);
    expect(r.resumen().total).toBe(1);
    expect(r.resumen().recientes[0]).toMatchObject({ metodo: 'GET', ruta: '/a/:id', estado: 500, duracionMs: 13 });
  });

  it('agrupa por método, ruta y estado, con los más frecuentes primero', () => {
    const { r, t } = nuevo();
    r.registrar(500, 'GET', '/a/1', 1);
    r.registrar(500, 'GET', '/b', 1);
    t.v += 1000;
    r.registrar(500, 'GET', '/b', 1);
    r.registrar(502, 'GET', '/b', 1);
    const g = r.resumen().grupos;
    expect(g[0]).toMatchObject({ ruta: '/b', estado: 500, cantidad: 2 });
    expect(g[0].ultimo).toBe(new Date(t.v).toISOString());
  });

  it('guarda solo los últimos N y limita los grupos distintos', () => {
    const { r } = nuevo();
    for (let i = 0; i < 5; i++) r.registrar(500, 'GET', `/r${i}`, 1);
    const s = r.resumen();
    expect(s.total).toBe(5);
    expect(s.recientes.map((e) => e.ruta)).toEqual(['/r4', '/r3', '/r2']);
    expect(s.grupos).toHaveLength(2);
  });

  it('respeta el límite pedido y informa desde cuándo cuenta', () => {
    const { r } = nuevo();
    r.registrar(500, 'GET', '/a', 1);
    r.registrar(500, 'GET', '/b', 1);
    expect(r.resumen(1).recientes).toHaveLength(1);
    expect(r.resumen().desde).toBe('2026-10-29T12:00:00.000Z');
  });
});
