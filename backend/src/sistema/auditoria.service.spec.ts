import { describe, expect, it } from 'vitest';
import { AuditoriaService } from './auditoria.service.js';

// Cada consulta debe llevar exactamente los parámetros que usa (un desfase de números $n da resultados raros o error).
describe('AuditoriaService', () => {
  const montar = () => {
    const consultas: { sql: string; params: unknown[] }[] = [];
    const ds = {
      query: async (sql: string, params: unknown[]) => {
        consultas.push({ sql, params });
        return sql.trimStart().startsWith('SELECT COUNT(*)') ? [{ total: 0 }] : [];
      },
    };
    return { s: new AuditoriaService(ds as never), consultas };
  };

  const maxMarcador = (sql: string) => Math.max(0, ...[...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));

  it('los parámetros coinciden con los marcadores en todas las consultas, con y sin filtros', async () => {
    for (const q of [{}, { area: 'ventas', usuario: 'ana', texto: '50%', resultado: 'error', pagina: '3', limite: '20' }]) {
      const { s, consultas } = montar();
      await s.listar(q);
      expect(consultas).toHaveLength(3);
      for (const c of consultas) expect(maxMarcador(c.sql)).toBe(c.params.length);
    }
  });

  it('devuelve el rango de fechas y la paginación pedidos, sin filas si no hay', async () => {
    const { s } = montar();
    const r = await s.listar({ desde: '2026-10-01', hasta: '2026-10-05', pagina: '2', limite: '10' });
    expect(r).toMatchObject({ desde: '2026-10-01', hasta: '2026-10-05', total: 0, pagina: 2, limite: 10, filas: [], areas: [] });
  });

  it('el texto buscado va como parámetro (nunca pegado al SQL) y con los comodines escapados', async () => {
    const { s, consultas } = montar();
    await s.listar({ texto: "x'; DROP TABLE y;-- 50%" });
    for (const c of consultas) {
      expect(c.sql).not.toContain('DROP TABLE');
      expect(c.params.some((p) => typeof p === 'string' && p.includes('50\\%'))).toBe(true);
    }
  });
});
