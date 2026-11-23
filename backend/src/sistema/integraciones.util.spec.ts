import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { createServer as tcp } from 'node:net';
import { aIntegracion, detalleAlmacenamiento, estadoPorTiempo, medirHttp, medirTcp, resumirArchivos } from './integraciones.util.js';

describe('estadoPorTiempo', () => {
  it('rápido = ok, 2 s o más = lento', () => {
    expect(estadoPorTiempo(120)).toBe('ok');
    expect(estadoPorTiempo(1999)).toBe('ok');
    expect(estadoPorTiempo(2000)).toBe('lento');
  });
});

describe('medirHttp', () => {
  const servidor = (estado: number, demora = 0) => new Promise<{ url: string; cerrar: () => void }>((ok) => {
    const s = createServer((_req, res) => setTimeout(() => { res.statusCode = estado; res.end('x'); }, demora));
    s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${(s.address() as { port: number }).port}/`, cerrar: () => s.close() }));
  });

  it('una respuesta 403 cuenta como «arriba» (Hacienda sin credenciales); un 500 es error', async () => {
    const a = await servidor(403);
    expect((await medirHttp(a.url)).ok).toBe(true);
    a.cerrar();
    const b = await servidor(500);
    const r = await medirHttp(b.url);
    expect(r.ok).toBe(false);
    expect(r.detalle).toContain('500');
    b.cerrar();
  });

  it('acepta un criterio propio (solo 200)', async () => {
    const a = await servidor(403);
    expect((await medirHttp(a.url, (e) => e === 200)).ok).toBe(false);
    a.cerrar();
  });

  it('si no responde a tiempo, error con el motivo', async () => {
    const a = await servidor(200, 400);
    const r = await medirHttp(a.url, undefined, 100);
    expect(r).toMatchObject({ ok: false });
    expect(r.detalle).toContain('No respondió');
    a.cerrar();
  });

  it('si no hay servidor, error de conexión', async () => {
    expect((await medirHttp('http://127.0.0.1:1/', undefined, 500)).ok).toBe(false);
  });
});

describe('medirTcp', () => {
  it('acepta un puerto abierto y rechaza uno cerrado', async () => {
    const s = tcp();
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
    const puerto = (s.address() as { port: number }).port;
    expect((await medirTcp('127.0.0.1', puerto)).ok).toBe(true);
    s.close();
    expect((await medirTcp('127.0.0.1', 1, 500)).ok).toBe(false);
  });
});

describe('aIntegracion y almacenamiento', () => {
  it('traduce la medida a estado', () => {
    const base = { id: 'x', grupo: 'correo' as const, nombre: 'X' };
    expect(aIntegracion(base, { ok: true, ms: 100, detalle: 'bien' })).toMatchObject({ estado: 'ok', latenciaMs: 100 });
    expect(aIntegracion(base, { ok: true, ms: 3000, detalle: 'bien' }).estado).toBe('lento');
    expect(aIntegracion(base, { ok: false, ms: 50, detalle: 'mal' }).estado).toBe('error');
  });
  it('resume el tamaño de los archivos y avisa si se cortó la cuenta', () => {
    const r = resumirArchivos([{ size: 1_048_576 }, { size: 524_288 }, { size: Number.NaN }], 3);
    expect(r).toEqual({ objetos: 3, megas: 1.5, truncado: true });
    expect(detalleAlmacenamiento(r)).toContain('Más de 3');
    expect(detalleAlmacenamiento({ objetos: 2, megas: 0.4, truncado: false })).toBe('2 archivos · 0,4 MB');
  });
});
