import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ESTADOS_GASTO_QUE_DESCUENTAN, LibroTiendaService } from './libro-tienda.service.js';

// Gastos de la caja: desde la 1.49.0 son solo constancia (sin asiento ni efecto en el cierre). Decisión de la empresa, 30-nov-2026.
function crear(opciones: { modoPrueba?: boolean; gasto?: Record<string, unknown> } = {}) {
  const guardados: Array<Record<string, unknown>> = [];
  const gastoRepo = {
    create: (d: Record<string, unknown>) => d,
    save: async (d: Record<string, unknown>) => {
      guardados.push(d);
      return d;
    },
    findOne: async () => opciones.gasto ?? null,
  };
  const cajaRepo = { findOne: async () => ({ id: 'caja-1', esPrueba: false }) };
  const dataSource = {
    query: async () => [{ modoPrueba: Boolean(opciones.modoPrueba) }],
    transaction: vi.fn(),
  };
  const servicio = new LibroTiendaService(
    {} as never, gastoRepo as never, {} as never, cajaRepo as never, {} as never, {} as never, {} as never, {} as never, dataSource as never,
  );
  return { servicio, guardados, dataSource };
}

const base = { ubicacionId: 'u1', categoria: '5915', monto: 6000, descripcion: 'Servicio de seguridad nocturna', proveedor: 'Seguridad SA', numeroFactura: '5755' };
const admin = { id: 'a1', rol: 'administracion' };

describe('registrar un gasto desde la caja', () => {
  it('queda como constancia, con proveedor, factura y fecha de la factura', async () => {
    const { servicio, guardados } = crear();
    await servicio.registrarGasto(admin, { ...base, fechaFactura: '2026-11-30' });
    expect(guardados).toHaveLength(1);
    expect(guardados[0]).toMatchObject({ estado: 'constancia', proveedor: 'Seguridad SA', numeroFactura: '5755', fechaFactura: '2026-11-30', monto: '6000.00', cajaId: 'caja-1' });
  });

  it('exige proveedor y número de factura', async () => {
    const { servicio, guardados } = crear();
    await expect(servicio.registrarGasto(admin, { ...base, proveedor: '  ' })).rejects.toThrow(/proveedor/i);
    await expect(servicio.registrarGasto(admin, { ...base, numeroFactura: '' })).rejects.toThrow(/factura/i);
    expect(guardados).toHaveLength(0);
  });

  it('rechaza una fecha de factura inválida', async () => {
    const { servicio } = crear();
    await expect(servicio.registrarGasto(admin, { ...base, fechaFactura: '30/11/2026' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no abre transacción ni genera asientos', async () => {
    const { servicio, dataSource } = crear();
    await servicio.registrarGasto(admin, base);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});

describe('un gasto con constancia no se aprueba ni se rechaza', () => {
  it('aprobar avisa que es solo constancia', async () => {
    const { servicio, dataSource } = crear();
    dataSource.transaction.mockImplementation(async (fn: (m: unknown) => unknown) => fn({ findOne: async () => ({ id: 'g1', estado: 'constancia' }) }));
    await expect(servicio.aprobarGasto('a1', 'g1')).rejects.toThrow(/solo constancia/);
  });

  it('rechazar avisa que es solo constancia', async () => {
    const { servicio } = crear({ gasto: { id: 'g1', estado: 'constancia' } });
    await expect(servicio.rechazarGasto('a1', 'g1', 'no va')).rejects.toThrow(/solo constancia/);
  });
});

describe('qué gastos descuentan del cierre', () => {
  it('solo los anteriores (pendiente y aprobado); la constancia y el rechazado no', () => {
    expect(ESTADOS_GASTO_QUE_DESCUENTAN).toContain('pendiente');
    expect(ESTADOS_GASTO_QUE_DESCUENTAN).toContain('aprobado');
    expect(ESTADOS_GASTO_QUE_DESCUENTAN).not.toContain('constancia');
    expect(ESTADOS_GASTO_QUE_DESCUENTAN).not.toContain('rechazado');
  });
});
