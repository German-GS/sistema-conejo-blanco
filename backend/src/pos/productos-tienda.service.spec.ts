import { describe, expect, it, vi } from 'vitest';
import { Permiso } from '../common/enums/permiso.enum.js';
import { ProductosTiendaService } from './productos-tienda.service.js';

// Producto nuevo desde la caja: exclusivo de la tienda, con unidad, precio de venta y código de barras igual al código.
function crear(opciones: { tienda?: Record<string, unknown> | null; modoPrueba?: boolean; codigoRepetido?: boolean; barrasRepetido?: boolean } = {}) {
  const sqls: Array<{ sql: string; params: unknown[] }> = [];
  const manager = {
    query: async (sql: string, params: unknown[] = []) => {
      sqls.push({ sql, params });
      if (/regexp_replace/.test(sql)) return opciones.codigoRepetido ? [{ codigo: 'PJ-100', nombre: 'MEDIAS' }] : [];
      if (/codigo_barras = \$1/.test(sql)) return opciones.barrasRepetido ? [{ codigo: 'X9' }] : [];
      if (/INSERT INTO productos/.test(sql)) return [{ id: 'prod-1' }];
      if (/INSERT INTO variantes_producto/.test(sql)) return [{ id: 'var-1' }];
      return [];
    },
    create: (_e: unknown, d: unknown) => d,
    save: vi.fn(async (d: unknown) => d),
  };
  const dataSource = {
    query: async (sql: string) => {
      if (/SELECT DISTINCT upper/.test(sql)) return [{ p: 'LINEA' }];
      if (/FROM ubicaciones/.test(sql)) return opciones.tienda === null ? [] : [opciones.tienda ?? { nombre: 'Soxlandia', tipo: 'tienda', activa: true }];
      if (/pos_configuracion/.test(sql)) return [{ modoPrueba: Boolean(opciones.modoPrueba) }];
      return [];
    },
    transaction: async (fn: (m: unknown) => unknown) => fn(manager),
    getRepository: () => ({ findOne: async () => ({ id: 'u1', ubicacionId: 'tienda-1' }) }),
  };
  const actividad = { registrarPanel: vi.fn(async () => undefined) };
  const servicio = new ProductosTiendaService(dataSource as never, actividad as never);
  return { servicio, sqls, manager, actividad };
}

const dto = { ubicacionId: 'tienda-1', codigo: 'PJ-100', nombre: 'Pijama niño', unidad: 'juego', precio: 4500 };
const admin = { id: 'a1', rol: 'administracion', permisos: new Set([Permiso.POS_INVENTARIO]) };
const encargado = { id: 'u1', rol: 'encargado_tienda', permisos: new Set([Permiso.POS_INVENTARIO]) };

describe('crear un producto desde la caja', () => {
  it('lo crea exclusivo de la tienda, con color Único, unidad, precio y código de barras igual al código', async () => {
    const { servicio, sqls, actividad } = crear();
    const r = await servicio.crear(encargado, { ...dto, referencia: 'Conejo Dorado SRL · 36575' });
    expect(r).toEqual({ productoId: 'prod-1', varianteId: 'var-1', codigo: 'PJ-100', color: 'Único', promoMinimo: 3 });
    const p = sqls.find((s) => /INSERT INTO productos/.test(s.sql))!;
    expect(p.params).toEqual(['PJ-100', 'Pijama niño', 'tienda-1']);
    const v = sqls.find((s) => /INSERT INTO variantes_producto/.test(s.sql))!;
    expect(v.params).toEqual(['prod-1', 'Único', '4500.00', null, null, false, false, 3, 'juego', 'PJ-100']);
    expect(actividad.registrarPanel).toHaveBeenCalledOnce();
  });

  it('guarda los precios 2 y 3 y desde cuántas unidades rige la promoción', async () => {
    const { servicio, sqls } = crear();
    const r = await servicio.crear(encargado, { ...dto, precio: 400, precio2: 333.33, precio3: 300, promoDesde: 6 });
    expect(r.promoMinimo).toBe(6);
    const v = sqls.find((s) => /INSERT INTO variantes_producto/.test(s.sql))!;
    expect(v.params).toEqual(['prod-1', 'Único', '400.00', '333.33', '300.00', true, true, 6, 'juego', 'PJ-100']);
  });

  it('el precio 2 y el 3 no pueden ser mayores que el precio 1', async () => {
    const { servicio } = crear();
    await expect(servicio.crear(admin, { ...dto, precio: 400, precio2: 450 })).rejects.toThrow(/precio 2/);
    await expect(servicio.crear(admin, { ...dto, precio: 400, precio3: 450 })).rejects.toThrow(/precio 3/);
  });

  it('no deja crear códigos que empiezan con letras de la fábrica', async () => {
    const { servicio, sqls } = crear();
    for (const codigo of ['KW 072S', 'nk 99', 'JJ-5', 'ASA 3301', 'A002', 'LINEA 5']) await expect(servicio.crear(admin, { ...dto, codigo }), codigo).rejects.toThrow(/usa la fábrica/);
    expect(sqls.find((s) => /INSERT INTO productos/.test(s.sql))).toBeUndefined();
    await expect(servicio.crear(admin, { ...dto, codigo: 'PJ-100' })).resolves.toBeTruthy();
    await expect(servicio.crear(admin, { ...dto, codigo: '4521' })).resolves.toBeTruthy();
  });

  it('sin permiso de inventario no se puede', async () => {
    const { servicio } = crear();
    await expect(servicio.crear({ ...admin, permisos: new Set() }, dto)).rejects.toThrow(/permiso/);
  });

  it('el encargado solo crea en su tienda', async () => {
    const { servicio } = crear();
    await expect(servicio.crear(encargado, { ...dto, ubicacionId: 'otra' })).rejects.toThrow(/tienda asignada/);
  });

  it('rechaza un código que ya existe', async () => {
    const { servicio } = crear({ codigoRepetido: true });
    await expect(servicio.crear(admin, { ...dto, codigo: 'pj 100' })).rejects.toThrow(/Ya existe un producto con el código PJ-100/);
  });

  it('rechaza un código que otro producto usa como código de barras', async () => {
    const { servicio } = crear({ barrasRepetido: true });
    await expect(servicio.crear(admin, dto)).rejects.toThrow(/código de barras/);
  });

  it('valida unidad, precio y nombre', async () => {
    const { servicio } = crear();
    await expect(servicio.crear(admin, { ...dto, unidad: 'caja' })).rejects.toThrow(/unidad/);
    await expect(servicio.crear(admin, { ...dto, precio: 0 })).rejects.toThrow(/precio/);
    await expect(servicio.crear(admin, { ...dto, nombre: 'ab' })).rejects.toThrow(/nombre/);
  });

  it('con el modo de prueba encendido no crea productos reales', async () => {
    const { servicio } = crear({ modoPrueba: true });
    await expect(servicio.crear(admin, dto)).rejects.toThrow(/modo de prueba/);
  });

  it('solo en tiendas activas', async () => {
    const { servicio } = crear({ tienda: { nombre: 'Bodega', tipo: 'bodega_distribucion', activa: true } });
    await expect(servicio.crear(admin, dto)).rejects.toThrow(/no existe o no está activa/);
  });
});
