import { describe, expect, it, vi } from 'vitest';
import { Permiso } from '../common/enums/permiso.enum.js';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { StockUbicacion } from '../inventario/stock-ubicacion.entity.js';
import { VarianteProducto } from '../catalogo/variante-producto.entity.js';
import { AjustesTiendaService } from './ajustes-tienda.service.js';

// Subir o bajar la existencia de un producto de una tienda desde el Panel: siempre con motivo, y queda en kardex, bitácora y Actividad.
function crear(opciones: { stock?: number; tienda?: Record<string, unknown> | null } = {}) {
  const stock = opciones.stock ?? 5;
  const variante = { id: 'v1', color: 'Único', producto: { codigo: 'JK 013A', nombre: 'Calcetín Deportivo Surtido' } };
  const repos = new Map<unknown, unknown>([
    [Ubicacion, { findOneBy: async () => (opciones.tienda === null ? null : opciones.tienda ?? { id: 't1', nombre: 'Soxlandia', tipo: 'tienda', activa: true }) }],
    [Usuario, { findOne: async () => ({ id: 'u1', ubicacionId: 't1', email: 'a@b.cr' }) }],
    [VarianteProducto, { findOne: async () => variante }],
    [StockUbicacion, { findOne: async () => ({ cantidad: stock }) }],
  ]);
  const manager = {
    exists: async () => false,
    findOne: async (entidad: unknown) => (entidad === VarianteProducto ? variante : { cantidad: stock }),
  };
  const dataSource = { getRepository: (e: unknown) => repos.get(e), transaction: async (fn: (m: unknown) => unknown) => fn(manager) };
  const inventario = { registrarMovimientoEnTransaccion: vi.fn(async () => undefined) };
  const bitacora = { registrar: vi.fn(async () => undefined) };
  const actividad = { registrarPanel: vi.fn(async (_e: { tipo: string; detalle: string }) => undefined) };
  const servicio = new AjustesTiendaService(dataSource as never, inventario as never, bitacora as never, actividad as never);
  return { servicio, inventario, bitacora, actividad };
}

const dto = { ubicacionId: 't1', varianteId: 'v1', cantidad: 10, motivo: 'Mercadería recibida sin factura' };
const admin = { id: 'a1', rol: 'administracion', permisos: new Set([Permiso.POS_INVENTARIO]) };

describe('ajustar el inventario de una tienda desde el Panel', () => {
  it('sube la existencia y lo deja en kardex, bitácora y Actividad con el motivo', async () => {
    const { servicio, inventario, bitacora, actividad } = crear({ stock: 5 });
    const r = await servicio.ajustarDesdePanel(admin, dto);
    expect(r).toMatchObject({ antes: 5, despues: 15, cantidad: 10, codigo: 'JK 013A' });
    expect(inventario.registrarMovimientoEnTransaccion).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ ubicacionId: 't1', varianteId: 'v1', cantidad: 10 }));
    expect(bitacora.registrar).toHaveBeenCalledOnce();
    const act = actividad.registrarPanel.mock.calls[0][0];
    expect(act.tipo).toBe('inventario_ajustado_panel');
    expect(act.detalle).toMatch(/SUBIÓ el inventario de JK 013A/);
    expect(act.detalle).toMatch(/de 5 a 15/);
    expect(act.detalle).toMatch(/Motivo: Mercadería recibida sin factura/);
  });

  it('baja la existencia y lo marca como BAJÓ', async () => {
    const { servicio, actividad } = crear({ stock: 12 });
    const r = await servicio.ajustarDesdePanel(admin, { ...dto, cantidad: -4, motivo: 'Mercadería dañada' });
    expect(r).toMatchObject({ antes: 12, despues: 8, cantidad: -4 });
    expect(actividad.registrarPanel.mock.calls[0][0].detalle).toMatch(/BAJÓ el inventario/);
  });

  it('no deja bajar más de lo que hay', async () => {
    const { servicio, inventario } = crear({ stock: 3 });
    await expect(servicio.ajustarDesdePanel(admin, { ...dto, cantidad: -4 })).rejects.toThrow(/solo hay 3/);
    expect(inventario.registrarMovimientoEnTransaccion).not.toHaveBeenCalled();
  });

  it('exige motivo, cantidad distinta de cero y permiso', async () => {
    const { servicio } = crear();
    await expect(servicio.ajustarDesdePanel(admin, { ...dto, motivo: 'ok' })).rejects.toThrow(/motivo/);
    await expect(servicio.ajustarDesdePanel(admin, { ...dto, cantidad: 0 })).rejects.toThrow(/cero/);
    await expect(servicio.ajustarDesdePanel({ ...admin, permisos: new Set() }, dto)).rejects.toThrow(/permiso/);
  });

  it('solo en tiendas activas', async () => {
    const { servicio } = crear({ tienda: { id: 'b', nombre: 'Bodega', tipo: 'bodega_distribucion', activa: true } });
    await expect(servicio.ajustarDesdePanel(admin, dto)).rejects.toThrow(/no existe o no está activa/);
  });
});
