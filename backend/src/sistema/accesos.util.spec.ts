import { describe, expect, it } from 'vitest';
import { construirAccesos, limiteValido, type MapaAcciones } from './accesos.util.js';

const mapa: MapaAcciones = { login_ok: 'ok', login_fallido: 'fallido', cuenta_bloqueada: 'bloqueo', ip_no_permitida: 'denegado' };
const fila = (accion: string, o: object = {}) => ({ id: '1', creadoEn: '2026-10-29T18:00:00.000Z', accion, usuario: 'a@x.cr', ip: '1.2.3.4', detalle: 'd', ...o });

describe('limiteValido', () => {
  it('usa el valor pedido dentro de 1..200', () => {
    expect(limiteValido('30')).toBe(30);
    expect(limiteValido(200)).toBe(200);
  });
  it('acota el máximo y cae al valor por defecto si no es válido', () => {
    expect(limiteValido('5000')).toBe(200);
    for (const mal of [undefined, null, '', 'abc', 0, -3, Number.NaN]) expect(limiteValido(mal)).toBe(50);
    expect(limiteValido('12.9')).toBe(12);
  });
});

describe('construirAccesos', () => {
  it('traduce las acciones del sistema al resultado común y descarta las que no son ingresos', () => {
    const r = construirAccesos({ mapa, conteos24h: [], filas: [fila('login_ok'), fila('login_fallido'), fila('clave_cambiada'), fila('cuenta_bloqueada'), fila('ip_no_permitida')] });
    expect(r.eventos.map((e) => e.resultado)).toEqual(['ok', 'fallido', 'bloqueo', 'denegado']);
  });

  it('suma el resumen de 24 h por resultado, aunque el conteo llegue como texto (como lo entrega Postgres)', () => {
    const r = construirAccesos({
      mapa,
      conteos24h: [{ accion: 'login_ok', n: '12' }, { accion: 'login_fallido', n: 3 }, { accion: 'cuenta_bloqueada', n: 1 }, { accion: 'ip_no_permitida', n: '2' }, { accion: 'clave_cambiada', n: 99 }],
      filas: [],
    });
    expect(r.resumen24h).toEqual({ correctos: 12, fallidos: 3, bloqueos: 1, denegados: 2 });
  });

  it('varias acciones del sistema pueden contar como un mismo resultado', () => {
    const m: MapaAcciones = { login_fallido: 'fallido', dos_pasos_fallido: 'fallido' };
    const r = construirAccesos({ mapa: m, conteos24h: [{ accion: 'login_fallido', n: 2 }, { accion: 'dos_pasos_fallido', n: 3 }], filas: [] });
    expect(r.resumen24h.fallidos).toBe(5);
  });

  it('normaliza fechas a ISO, y vacíos a null o texto vacío', () => {
    const r = construirAccesos({ mapa, conteos24h: [], filas: [fila('login_ok', { creadoEn: new Date('2026-10-29T12:00:00-06:00'), usuario: '', ip: null, detalle: null })] });
    expect(r.eventos[0]).toMatchObject({ creadoEn: '2026-10-29T18:00:00.000Z', usuario: null, ip: null, detalle: '' });
  });

  it('mantiene el orden que entregó la consulta (el más reciente primero)', () => {
    const r = construirAccesos({ mapa, conteos24h: [], filas: [fila('login_ok', { id: 'b' }), fila('login_fallido', { id: 'a' })] });
    expect(r.eventos.map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('sin eventos devuelve ceros y lista vacía', () => {
    expect(construirAccesos({ mapa, conteos24h: [], filas: [] })).toEqual({ resumen24h: { correctos: 0, fallidos: 0, bloqueos: 0, denegados: 0 }, eventos: [] });
  });
});
