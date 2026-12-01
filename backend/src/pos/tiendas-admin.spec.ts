import { describe, expect, it, vi } from 'vitest';
import { CODIGO_TIENDA, TiendasAdminService } from './tiendas-admin.service.js';

// Crear, renombrar y desactivar tiendas desde el Panel.
function crear(opciones: { codigoRepetido?: boolean; nombreRepetido?: boolean; tienda?: Record<string, unknown> | null; caja?: boolean; existencias?: number } = {}) {
  let consulta = 0;
  const qb = () => ({
    where() { return this; }, andWhere() { return this; },
    getOne: async () => {
      consulta++;
      if (consulta === 1) return opciones.codigoRepetido ? { nombre: 'Soxlandia' } : null;
      return opciones.nombreRepetido ? { nombre: 'Otra' } : null;
    },
  });
  const guardadas: Array<Record<string, unknown>> = [];
  const repo = {
    createQueryBuilder: qb,
    create: (d: Record<string, unknown>) => d,
    save: vi.fn(async (d: Record<string, unknown>) => { guardadas.push(d); return { id: 'nueva', creadoEn: new Date(), ...d }; }),
    findOneBy: async () => (opciones.tienda === null ? null : opciones.tienda ?? { id: 't1', tipo: 'tienda', nombre: 'Soxlandia', codigo: 'T01', activa: true }),
  };
  const dataSource = {
    getRepository: () => repo,
    query: async (sql: string) => (/EXISTS \(SELECT 1 FROM pos_cajas/.test(sql) && /AS caja/.test(sql) ? [{ caja: Boolean(opciones.caja), existencias: opciones.existencias ?? 0 }] : [{ id: 't1', codigo: 'T01', nombre: 'Soxlandia', activa: true, creadaEn: new Date(), existencias: '0', cajaAbierta: false, encargados: '1' }]),
  };
  const actividad = { registrarPanel: vi.fn(async () => undefined) };
  const bitacora = { registrar: vi.fn(async () => undefined) };
  const servicio = new TiendasAdminService(dataSource as never, actividad as never, bitacora as never);
  return { servicio, actividad, bitacora, guardadas };
}
const yo = { id: 'a1', email: 'a@b.cr' };

describe('código de tienda', () => {
  it('2 a 6 letras mayúsculas o números', () => {
    for (const c of ['T02', 'T10', 'SJ', 'DESAMP']) expect(CODIGO_TIENDA.test(c), c).toBe(true);
    for (const c of ['T', 't02', 'T 02', 'T-02', 'TIENDA2', 'Ñ01']) expect(CODIGO_TIENDA.test(c), c).toBe(false);
  });
});

describe('crear una tienda', () => {
  it('la crea activa y con venta, y la deja en Actividad y bitácora', async () => {
    const { servicio, actividad, bitacora, guardadas } = crear();
    const t = await servicio.crear(yo, { nombre: '  Soxlandia   Desamparados ', codigo: 't02' });
    expect(guardadas[0]).toMatchObject({ tipo: 'tienda', nombre: 'Soxlandia Desamparados', codigo: 'T02', permiteVenta: true, activa: true });
    expect(t).toMatchObject({ codigo: 'T02', nombre: 'Soxlandia Desamparados', activa: true });
    expect(actividad.registrarPanel).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'tienda_creada' }));
    expect(bitacora.registrar).toHaveBeenCalledWith(expect.objectContaining({ accion: 'tienda_creada' }));
  });

  it('rechaza código inválido, código repetido y nombre repetido', async () => {
    await expect(crear().servicio.crear(yo, { nombre: 'Tienda Dos', codigo: 'T-2' })).rejects.toThrow(/código/);
    await expect(crear({ codigoRepetido: true }).servicio.crear(yo, { nombre: 'Tienda Dos', codigo: 'T01' })).rejects.toThrow(/ya lo usa Soxlandia/);
    await expect(crear({ nombreRepetido: true }).servicio.crear(yo, { nombre: 'Otra', codigo: 'T02' })).rejects.toThrow(/Ya hay una tienda/);
    await expect(crear().servicio.crear(yo, { nombre: 'ab', codigo: 'T02' })).rejects.toThrow(/nombre/);
  });
});

describe('desactivar o renombrar una tienda', () => {
  it('no se desactiva con la caja abierta ni con existencias', async () => {
    await expect(crear({ caja: true }).servicio.actualizar(yo, 't1', { activa: false })).rejects.toThrow(/caja abierta/);
    await expect(crear({ existencias: 12 }).servicio.actualizar(yo, 't1', { activa: false })).rejects.toThrow(/12 unidades/);
  });

  it('se desactiva si está cerrada y sin existencias, y queda registrado', async () => {
    const { servicio, actividad } = crear();
    await servicio.actualizar(yo, 't1', { activa: false });
    expect(actividad.registrarPanel).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'tienda_editada', detalle: expect.stringContaining('desactivada') }));
  });

  it('solo actualiza tiendas', async () => {
    await expect(crear({ tienda: { id: 'b', tipo: 'bodega_distribucion', nombre: 'Bodega', codigo: 'BD', activa: true } }).servicio.actualizar(yo, 'b', { nombre: 'Otro nombre' })).rejects.toThrow(/no existe/);
    await expect(crear({ tienda: null }).servicio.actualizar(yo, 'x', { nombre: 'Otro nombre' })).rejects.toThrow(/no existe/);
  });
});
