import { describe, expect, it } from 'vitest';
import { EmisorConfigService } from './emisor-config.service.js';
import type { EmisorConfig } from './emisor-config.entity.js';

function armar(filas: Record<string, Partial<EmisorConfig>>, env: Record<string, string> = {}) {
  const repo = {
    findOneBy: async ({ id }: { id: string }) => (filas[id] ? ({ id, ...filas[id] } as EmisorConfig) : null),
    save: async (f: EmisorConfig) => {
      filas[f.id] = f;
      return f;
    },
    create: (x: Partial<EmisorConfig>) => x as EmisorConfig,
  };
  const config = { get: (k: string, d?: string) => env[k] ?? d };
  return new EmisorConfigService(repo as never, config as never, { obtenerFactura: async () => ({}) } as never);
}

const principal = { nombreCorto: 'Conejo Dorado', cedula: '3102672695', orden: 0, ivaPorcentaje: '13.00', sucursal: null, terminal: null, actividadEconomica: '' };
const jojo = { nombreCorto: 'Jojo Socks', cedula: '3101397599', orden: 1, ivaPorcentaje: '0.00', sucursal: '001', terminal: '00002', actividadEconomica: '' };

describe('EmisorConfigService (sociedades)', () => {
  it('la principal usa la sucursal y terminal de las variables de entorno; Jojo Socks las suyas', () => {
    const s = armar({ general: principal, 'jojo-socks': jojo }, { EMISOR_SUCURSAL: '002', EMISOR_TERMINAL: '00007' });
    expect(s.numeracionDe({ id: 'general', sucursal: null, terminal: null } as EmisorConfig)).toEqual({ sucursal: '002', terminal: '00007' });
    expect(s.numeracionDe({ id: 'jojo-socks', sucursal: '001', terminal: '00002' } as EmisorConfig)).toEqual({ sucursal: '001', terminal: '00002' });
  });

  it('la cédula sale de la sociedad; la principal, de respaldo, de EMISOR_CEDULA; sin cédula falla con un mensaje claro', () => {
    const s = armar({}, { EMISOR_CEDULA: '3-102-111111' });
    expect(s.cedulaDe({ id: 'jojo-socks', cedula: '3101397599' } as EmisorConfig)).toBe('3101397599');
    expect(s.cedulaDe({ id: 'general', cedula: '' } as EmisorConfig)).toBe('3102111111');
    expect(() => s.cedulaDe({ id: 'jojo-socks', cedula: '', nombreCorto: 'Jojo Socks' } as EmisorConfig)).toThrow(/Falta la cédula jurídica de Jojo Socks/);
  });

  it('no deja que dos sociedades usen la misma sucursal y terminal (cruzarían sus consecutivos)', async () => {
    const s = armar({ general: { ...principal, sucursal: '001', terminal: '00001' }, 'jojo-socks': { ...jojo } });
    await expect(s.actualizar({ terminal: '1' }, 'jojo-socks')).rejects.toThrow(/ya la usa Conejo Dorado/);
  });

  it('guarda el IVA de la sociedad y rechaza tarifas que no existen', async () => {
    const filas = { general: { ...principal }, 'jojo-socks': { ...jojo } };
    const s = armar(filas);
    await s.actualizar({ ivaPorcentaje: 0 }, 'general');
    expect(filas.general.ivaPorcentaje).toBe('0.00');
    await expect(s.actualizar({ ivaPorcentaje: 7 }, 'general')).rejects.toThrow(/IVA debe ser/);
  });
});
