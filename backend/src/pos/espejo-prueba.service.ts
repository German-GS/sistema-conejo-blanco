import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ContabilidadService } from '../contabilidad/contabilidad.service.js';

// «Espejo» de prueba: al encender el modo de prueba se copia el inventario real de cada tienda como productos de prueba (mismos nombres,
// precios, costos y existencias) para hacer demostraciones y capacitar con datos reales sin tocar nada real. Al apagarlo, la copia y todo
// lo que se hizo con ella (ventas de caja, pedidos, traspasos, facturas de compra, existencias y movimientos) se borra, y también las cajas
// de prueba con sus asientos y su registro de actividad. Nada de esto debe generar asientos; si alguno quedó, se borra con la caja.
// Además hay cajas de prueba individuales (pos_cajas.es_prueba): una sola caja trabaja con la copia mientras las demás siguen en real.
// La copia lleva `copia_de_id` apuntando al original, así se distingue de los productos de prueba que se crean a mano (esos no se tocan).
@Injectable()
export class EspejoPruebaService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly contabilidad: ContabilidadService,
  ) {}

  // Borra la copia anterior (si había) y la vuelve a crear con lo que hay hoy en el inventario real.
  async regenerar(usuarioId: string): Promise<{ productos: number; unidades: number }> {
    return this.dataSource.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(7301)');
      await this.borrarEn(m, null);
      return this.crearEn(m, usuarioId, null);
    });
  }

  // Con el modo de prueba encendido toda tienda debe tener su copia: si una no la tiene (por ejemplo, se encendió antes de que existiera la
  // función, o la tienda es nueva), se crea sola la primera vez que su caja pide el catálogo. Es seguro llamarla varias veces a la vez.
  async asegurarDeTienda(ubicacionId: string, usuarioId: string): Promise<void> {
    const [{ n }] = await this.dataSource.query('SELECT COUNT(*)::int AS n FROM productos WHERE copia_de_id IS NOT NULL AND ubicacion_exclusiva_id = $1', [ubicacionId]);
    if (n > 0) return;
    await this.dataSource.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(7301)');
      await this.crearEn(m, usuarioId, ubicacionId);
    });
  }

  // Todos los pasos son idempotentes (no repiten lo que ya existe), así que crear dos veces seguidas no duplica nada.
  private async crearEn(m: EntityManager, usuarioId: string, ubicacionId: string | null): Promise<{ productos: number; unidades: number }> {
    // Un producto por (tienda, producto real) que tenga existencia registrada en esa tienda. El código lleva el de la tienda para no chocar.
    await m.query(
      `INSERT INTO productos (codigo, nombre, descripcion, cabys, activo, es_prueba, ubicacion_exclusiva_id, copia_de_id)
       SELECT LEFT('P-' || u.codigo || '-' || p.codigo, 30), p.nombre, p.descripcion, p.cabys, true, true, u.id, p.id
       FROM productos p
       JOIN variantes_producto v ON v.producto_id = p.id AND v.activo
       JOIN stock_ubicaciones s ON s.variante_id = v.id
       JOIN ubicaciones u ON u.id = s.ubicacion_id AND u.tipo = 'tienda' AND u.activa AND ($1::uuid IS NULL OR u.id = $1::uuid)
       WHERE p.activo AND NOT p.es_prueba AND p.copia_de_id IS NULL AND (p.ubicacion_exclusiva_id IS NULL OR p.ubicacion_exclusiva_id = u.id)
         AND NOT EXISTS (SELECT 1 FROM productos t WHERE t.copia_de_id = p.id AND t.ubicacion_exclusiva_id = u.id)
       GROUP BY u.id, p.id
       ON CONFLICT (codigo) DO NOTHING`,
      [ubicacionId],
    );
    await m.query(`
      INSERT INTO variantes_producto (producto_id, color, precio_por_par, costo, precio_tienda, precio_tienda_2, precio_tienda_3, aplica_promo, aplica_mayorista, rebajo_max_pct, unidad_venta, codigo_barras, activo, copia_de_id)
      SELECT t.id, v.color, v.precio_por_par, v.costo, v.precio_tienda, v.precio_tienda_2, v.precio_tienda_3, v.aplica_promo, v.aplica_mayorista, v.rebajo_max_pct, v.unidad_venta, NULL, true, v.id
      FROM productos t
      JOIN variantes_producto v ON v.producto_id = t.copia_de_id AND v.activo
      JOIN stock_ubicaciones s ON s.variante_id = v.id AND s.ubicacion_id = t.ubicacion_exclusiva_id
      WHERE t.copia_de_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM variantes_producto x WHERE x.copia_de_id = v.id AND x.producto_id = t.id)`);
    await m.query(`
      INSERT INTO stock_ubicaciones (ubicacion_id, variante_id, cantidad, costo_promedio, stock_minimo)
      SELECT s.ubicacion_id, tv.id, s.cantidad, s.costo_promedio, s.stock_minimo
      FROM variantes_producto tv
      JOIN productos tp ON tp.id = tv.producto_id
      JOIN stock_ubicaciones s ON s.variante_id = tv.copia_de_id AND s.ubicacion_id = tp.ubicacion_exclusiva_id
      WHERE tv.copia_de_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM stock_ubicaciones y WHERE y.variante_id = tv.id AND y.ubicacion_id = s.ubicacion_id)`);
    await m.query(
      `INSERT INTO movimientos_inventario (ubicacion_id, variante_id, tipo, cantidad, referencia_tipo, creado_por)
       SELECT s.ubicacion_id, s.variante_id, 'ingreso_inicial', s.cantidad, 'espejo_prueba', $1
       FROM stock_ubicaciones s JOIN variantes_producto tv ON tv.id = s.variante_id
       WHERE tv.copia_de_id IS NOT NULL AND s.cantidad > 0
         AND NOT EXISTS (SELECT 1 FROM movimientos_inventario x WHERE x.variante_id = s.variante_id AND x.referencia_tipo = 'espejo_prueba')`,
      [usuarioId],
    );
    const [r] = await m.query(`SELECT COUNT(DISTINCT tv.producto_id)::int AS productos, COALESCE(SUM(s.cantidad), 0)::int AS unidades
      FROM stock_ubicaciones s JOIN variantes_producto tv ON tv.id = s.variante_id WHERE tv.copia_de_id IS NOT NULL`);
    return { productos: r.productos, unidades: r.unidades };
  }

  // Apaga el modo de prueba general: borra la copia, todo lo hecho con ella y todas las cajas de prueba.
  async eliminar(): Promise<{ productos: number; cajas: number }> {
    return this.dataSource.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(7301)');
      const cajas = await this.borrarCajasPrueba(m, null);
      const productos = await this.borrarEn(m, null);
      return { productos, cajas };
    });
  }

  // Termina una caja de prueba: borra la caja, sus ventas y todo lo que generó. Si la tienda ya no tiene otra caja de prueba abierta (ni el
  // modo de prueba general), borra también la copia de prueba de esa tienda para que la próxima vez salga fresca.
  async eliminarCajaPrueba(cajaId: string): Promise<{ cajas: number; productos: number }> {
    return this.dataSource.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(7301)');
      const [caja] = await m.query('SELECT ubicacion_id AS "ubicacionId", es_prueba AS "esPrueba" FROM pos_cajas WHERE id = $1', [cajaId]);
      if (!caja) return { cajas: 0, productos: 0 };
      if (!caja.esPrueba) throw new BadRequestException('Esa caja no es de prueba: no se borra.');
      const cajas = await this.borrarCajasPrueba(m, [cajaId]);
      const [{ general }] = await m.query(`SELECT COALESCE(BOOL_OR(modo_prueba), false) AS general FROM pos_configuracion`);
      const [{ otras }] = await m.query('SELECT COUNT(*)::int AS otras FROM pos_cajas WHERE es_prueba AND ubicacion_id = $1 AND cerrada_en IS NULL', [caja.ubicacionId]);
      const productos = general || otras > 0 ? 0 : await this.borrarEn(m, caja.ubicacionId);
      return { cajas, productos };
    });
  }

  // Borra cajas de prueba (todas, o las indicadas) con sus ventas, gastos, depósitos, asientos (de la tienda y de la empresa, con sus reversas)
  // y el registro de actividad de la terminal durante la prueba. Si un asiento cae en un mes cerrado, se detiene todo sin borrar nada.
  private async borrarCajasPrueba(m: EntityManager, ids: string[] | null): Promise<number> {
    const cajas: Array<{ id: string; ubicacionId: string; cajeroId: string; abiertaEn: Date }> = await m.query(
      `SELECT id, ubicacion_id AS "ubicacionId", cajero_id AS "cajeroId", abierta_en AS "abiertaEn" FROM pos_cajas WHERE es_prueba AND ($1::uuid[] IS NULL OR id = ANY($1::uuid[])) FOR UPDATE`,
      [ids],
    );
    if (cajas.length === 0) return 0;
    const cajaIds = cajas.map((c) => c.id);
    const ventas: Array<{ id: string }> = await m.query('SELECT id FROM pos_ventas WHERE caja_id = ANY($1::uuid[])', [cajaIds]);
    const gastos: Array<{ id: string }> = await m.query('SELECT id FROM pos_gastos WHERE caja_id = ANY($1::uuid[])', [cajaIds]);
    const depositos: Array<{ id: string }> = await m.query('SELECT id FROM pos_depositos WHERE caja_id = ANY($1::uuid[])', [cajaIds]);
    const origenes = [...cajaIds, ...ventas.map((v) => v.id), ...gastos.map((g) => g.id), ...depositos.map((d) => d.id)];

    // Asientos de la tienda y los de la empresa que salieron de lo anterior.
    const deTienda: Array<{ id: string; empresaId: string | null }> = await m.query('SELECT id, asiento_empresa_id AS "empresaId" FROM tienda_asientos WHERE origen_id::text = ANY($1::text[])', [origenes]);
    const empresa: Array<{ id: string; fecha: string }> = await m.query(
      `SELECT id, fecha::text AS fecha FROM asientos_contables WHERE origen_id::text = ANY($1::text[]) OR id = ANY($2::uuid[])`,
      [origenes, deTienda.map((t) => t.empresaId).filter((x): x is string => Boolean(x))],
    );
    const reversas: Array<{ id: string; fecha: string }> = empresa.length
      ? await m.query(`SELECT id, fecha::text AS fecha FROM asientos_contables WHERE origen_tipo = 'reversa' AND origen_id::text = ANY($1::text[])`, [empresa.map((a) => a.id)])
      : [];
    for (const a of [...empresa, ...reversas]) {
      if (await this.contabilidad.estaCerrado(m, a.fecha)) throw new BadRequestException(`Un asiento de la caja de prueba cae en el mes cerrado del ${a.fecha}: reabra el período antes de borrarla.`);
    }
    if (reversas.length) await m.query('DELETE FROM asientos_contables WHERE id = ANY($1::uuid[])', [reversas.map((r) => r.id)]);
    if (empresa.length) await m.query('DELETE FROM asientos_contables WHERE id = ANY($1::uuid[])', [empresa.map((a) => a.id)]);
    if (deTienda.length) await m.query('DELETE FROM tienda_asientos WHERE id = ANY($1::uuid[])', [deTienda.map((t) => t.id)]);

    if (ventas.length) {
      await m.query('DELETE FROM pos_venta_lineas WHERE venta_id = ANY($1::uuid[])', [ventas.map((v) => v.id)]);
      await m.query('DELETE FROM pos_ventas WHERE id = ANY($1::uuid[])', [ventas.map((v) => v.id)]);
    }
    if (gastos.length) await m.query('DELETE FROM pos_gastos WHERE id = ANY($1::uuid[])', [gastos.map((g) => g.id)]);
    if (depositos.length) await m.query('DELETE FROM pos_depositos WHERE id = ANY($1::uuid[])', [depositos.map((d) => d.id)]);
    // Lo que la terminal anotó mientras la caja de prueba estuvo abierta (solo lo de la caja, no lo del panel).
    for (const c of cajas) {
      await m.query(`DELETE FROM pos_actividad WHERE origen = 'caja' AND ubicacion_id = $1 AND usuario_id = $2 AND fecha >= $3`, [c.ubicacionId, c.cajeroId, c.abiertaEn]);
    }
    await m.query('DELETE FROM pos_cajas WHERE id = ANY($1::uuid[])', [cajaIds]);
    return cajas.length;
  }

  // Borra la copia (la de todas las tiendas, o la de una) y todo lo hecho con ella. Devuelve cuántos productos de la copia se borraron.
  private async borrarEn(m: EntityManager, ubicacionId: string | null): Promise<number> {
    const variantes: Array<{ id: string }> = await m.query(
      `SELECT v.id FROM variantes_producto v JOIN productos p ON p.id = v.producto_id WHERE v.copia_de_id IS NOT NULL AND ($1::uuid IS NULL OR p.ubicacion_exclusiva_id = $1::uuid)`,
      [ubicacionId],
    );
    const [{ n }] = await m.query('SELECT COUNT(*)::int AS n FROM productos WHERE copia_de_id IS NOT NULL AND ($1::uuid IS NULL OR ubicacion_exclusiva_id = $1::uuid)', [ubicacionId]);
    if (variantes.length > 0) {
      const ids = variantes.map((v) => v.id);
      await m.query('DELETE FROM pos_venta_lineas WHERE variante_id = ANY($1)', [ids]);
      await m.query('DELETE FROM pos_ventas v WHERE NOT EXISTS (SELECT 1 FROM pos_venta_lineas l WHERE l.venta_id = v.id)');
      await m.query('DELETE FROM pos_orden_lineas WHERE variante_id = ANY($1)', [ids]);
      await m.query('DELETE FROM pos_ordenes o WHERE NOT EXISTS (SELECT 1 FROM pos_orden_lineas l WHERE l.orden_id = o.id)');
      await m.query('DELETE FROM traspaso_lineas WHERE variante_id = ANY($1)', [ids]);
      await m.query('DELETE FROM traspasos t WHERE NOT EXISTS (SELECT 1 FROM traspaso_lineas l WHERE l.traspaso_id = t.id)');
      // Facturas de compra registradas con productos de la copia (entradas de prueba).
      await m.query('DELETE FROM entrada_factura_tienda_lineas WHERE variante_id = ANY($1)', [ids]);
      await m.query('DELETE FROM entradas_factura_tienda e WHERE NOT EXISTS (SELECT 1 FROM entrada_factura_tienda_lineas l WHERE l.entrada_id = e.id)');
      await m.query('DELETE FROM movimientos_inventario WHERE variante_id = ANY($1)', [ids]);
      await m.query('DELETE FROM stock_ubicaciones WHERE variante_id = ANY($1)', [ids]);
      await m.query('DELETE FROM variantes_producto WHERE id = ANY($1)', [ids]);
    }
    await m.query('DELETE FROM productos WHERE copia_de_id IS NOT NULL AND ($1::uuid IS NULL OR ubicacion_exclusiva_id = $1::uuid)', [ubicacionId]);
    return n;
  }
}
