import { describe, expect, it } from 'vitest';
import { AccesosService } from './accesos.service.js';

describe('AccesosService (Blanco)', () => {
  const montar = (filas: unknown[] = [], conteos: unknown[] = []) => {
    const consultas: Array<{ sql: string; params: unknown[] }> = [];
    const bd = { query: async (sql: string, params: unknown[]) => { consultas.push({ sql, params }); return /GROUP BY/.test(sql) ? conteos : filas; } };
    return { servicio: new AccesosService(bd as never), consultas };
  };

  it('pide solo acciones de ingreso (no cambios de clave, permisos, planilla…) y respeta el límite', async () => {
    const { servicio, consultas } = montar();
    await servicio.listar(30);
    expect(consultas[0].params).toEqual([['login_ok', 'login_fallido', 'dos_pasos_fallido', 'login_bloqueado', 'cuenta_bloqueada', 'ip_no_permitida'], 30]);
  });

  it('excluye el perfil «sistema» en la lista y en el resumen', async () => {
    const { servicio, consultas } = montar();
    await servicio.listar(10);
    for (const c of consultas) expect(c.sql).toMatch(/u\.rol IS NULL OR u\.rol::text <> 'sistema'/);
  });

  it('el segundo paso fallido cuenta como fallo y el bloqueo de cuenta como bloqueo', async () => {
    const { servicio } = montar([], [{ accion: 'login_fallido', n: 2 }, { accion: 'dos_pasos_fallido', n: 1 }, { accion: 'cuenta_bloqueada', n: 1 }, { accion: 'login_ok', n: 7 }, { accion: 'ip_no_permitida', n: 1 }]);
    expect((await servicio.listar(50)).resumen24h).toEqual({ correctos: 7, fallidos: 3, bloqueos: 1, denegados: 1 });
  });

  it('entrega los eventos en la forma común', async () => {
    const { servicio } = montar([{ id: 'a', creadoEn: '2026-10-29T18:00:00Z', accion: 'login_ok', usuario: 'pedro@x.com', ip: '1.2.3.4', detalle: '' }]);
    const { eventos } = await servicio.listar(50);
    expect(eventos).toEqual([{ id: 'a', creadoEn: '2026-10-29T18:00:00.000Z', resultado: 'ok', usuario: 'pedro@x.com', ip: '1.2.3.4', detalle: '' }]);
  });
});
