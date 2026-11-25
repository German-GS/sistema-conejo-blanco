import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { agrupacionAutomatica, esAgrupacion, fechaValida, rangoAnterior, rellenarPeriodos, type Agrupacion } from './analisis-tienda.util.js';

const ZONA = 'America/Costa_Rica';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LISTAS = ['detalle', 'promo', 'mayorista'];

export interface FiltrosAnalisisTienda {
  desde?: string;
  hasta?: string;
  ubicacionId?: string;
  producto?: string;
  lista?: string;
  agrupar?: string;
}

type Fila = Record<string, unknown>;
const num = (v: unknown): number => Number(v ?? 0);
const cent = (n: number): number => Math.round(n * 100) / 100;

// Líneas vendidas que cumplen los filtros (tiquetes vigentes y que no son de prueba). Cada consulta del análisis parte de aquí.
// $1 desde, $2 hasta, $3 tienda, $4 texto del producto (código o nombre), $5 lista de precio.
const BASE = `
  SELECT l.venta_id, l.cantidad, l.subtotal, l.costo_unitario, l.lista, v.fecha, v.ubicacion_id, v.cajero_id,
         p.id AS producto_id, p.codigo AS pcodigo, p.nombre AS pnombre, va.color
  FROM pos_venta_lineas l
  JOIN pos_ventas v ON v.id = l.venta_id
  JOIN variantes_producto va ON va.id = l.variante_id
  JOIN productos p ON p.id = va.producto_id
  WHERE v.estado = 'vigente' AND NOT v.es_prueba
    AND ($1::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1)
    AND ($2::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2)
    AND ($3::uuid IS NULL OR v.ubicacion_id = $3::uuid)
    AND ($4::text IS NULL OR p.codigo ILIKE $4 OR p.nombre ILIKE $4)
    AND ($5::text IS NULL OR l.lista = $5)`;

const MEDIDAS = `COALESCE(SUM(lf.subtotal), 0)::float8 AS ventas, COALESCE(SUM(lf.cantidad), 0)::int AS pares, COUNT(DISTINCT lf.venta_id)::int AS tiquetes`;

@Injectable()
export class AnalisisTiendaService {
  constructor(private readonly dataSource: DataSource) {}

  private q(sql: string, params: unknown[]): Promise<Fila[]> {
    return this.dataSource.query(`WITH lf AS (${BASE}) ${sql}`, params);
  }

  private async kpis(p: unknown[]) {
    const [k] = await this.q(
      `SELECT ${MEDIDAS}, COALESCE(SUM(lf.cantidad * COALESCE(lf.costo_unitario, 0)), 0)::float8 AS costo,
              COUNT(*) FILTER (WHERE lf.costo_unitario IS NULL)::int AS "lineasSinCosto"
       FROM lf`,
      p,
    );
    const ventas = num(k.ventas), costo = num(k.costo), pares = num(k.pares), tiquetes = num(k.tiquetes);
    const utilidad = cent(ventas - costo);
    return {
      ventas: cent(ventas),
      pares,
      tiquetes,
      costo: cent(costo),
      utilidadBruta: utilidad,
      margen: ventas > 0 ? Math.round((utilidad / ventas) * 1000) / 10 : 0,
      ticketPromedio: tiquetes > 0 ? cent(ventas / tiquetes) : 0,
      paresPorTiquete: tiquetes > 0 ? Math.round((pares / tiquetes) * 10) / 10 : 0,
      precioPromedioPar: pares > 0 ? cent(ventas / pares) : 0,
      lineasSinCosto: num(k.lineasSinCosto),
    };
  }

  // Lo devuelto con notas de crédito en el mismo rango. No se puede separar por lista de precio, por eso con ese filtro no se calcula.
  private async devoluciones(p: unknown[]) {
    if (p[4]) return null;
    const [d] = await this.dataSource.query(
      `SELECT COALESCE(SUM(nl.subtotal), 0)::float8 AS monto, COALESCE(SUM(nl.cantidad), 0)::int AS pares, COUNT(DISTINCT n.id)::int AS notas
       FROM pos_notas_credito n
       JOIN pos_nota_credito_lineas nl ON nl.nota_id = n.id
       JOIN pos_ventas v ON v.id = n.venta_id AND NOT v.es_prueba
       JOIN variantes_producto va ON va.id = nl.variante_id
       JOIN productos p ON p.id = va.producto_id
       WHERE ($1::text IS NULL OR n.fecha >= $1::date) AND ($2::text IS NULL OR n.fecha <= $2::date)
         AND ($3::uuid IS NULL OR n.ubicacion_id = $3::uuid)
         AND ($4::text IS NULL OR p.codigo ILIKE $4 OR p.nombre ILIKE $4)`,
      p.slice(0, 4),
    );
    return { monto: cent(num(d.monto)), pares: num(d.pares), notas: num(d.notas) };
  }

  async analisis(f: FiltrosAnalisisTienda) {
    for (const v of [f.desde, f.hasta]) if (v && !fechaValida(v)) throw new BadRequestException('Las fechas deben ir como AAAA-MM-DD.');
    if (f.desde && f.hasta && f.desde > f.hasta) throw new BadRequestException('La fecha «desde» no puede ser posterior a «hasta».');
    if (f.ubicacionId && !UUID.test(f.ubicacionId)) throw new BadRequestException('La tienda no es válida.');
    if (f.lista && !LISTAS.includes(f.lista)) throw new BadRequestException('La lista de precio no es válida.');
    if (f.agrupar && !esAgrupacion(f.agrupar)) throw new BadRequestException('La agrupación debe ser dia, semana o mes.');
    const desde = f.desde || null, hasta = f.hasta || null;
    const agrupar: Agrupacion = esAgrupacion(f.agrupar) ? f.agrupar : agrupacionAutomatica(desde, hasta);
    const texto = f.producto?.trim().slice(0, 60);
    const patron = texto ? `%${texto.replace(/[\\%_]/g, '\\$&')}%` : null;
    const p = [desde, hasta, f.ubicacionId || null, patron, f.lista || null];
    const anterior = rangoAnterior(desde, hasta);
    const local = (campo: string) => `${campo} AT TIME ZONE '${ZONA}'`;

    const [kpi, kpiAnterior, devoluciones, productos, colores, tendencia, horas, dias, porTienda, porCajero, porLista, porMedio, sinMovimiento] = await Promise.all([
      this.kpis(p),
      anterior ? this.kpis([anterior[0], anterior[1], p[2], p[3], p[4]]) : Promise.resolve(null),
      this.devoluciones(p),
      this.q(
        `SELECT lf.pcodigo AS codigo, lf.pnombre AS nombre, ${MEDIDAS},
                COALESCE(SUM(lf.cantidad * COALESCE(lf.costo_unitario, 0)), 0)::float8 AS costo,
                to_char(MAX(${local('lf.fecha')}), 'YYYY-MM-DD') AS "ultimaVenta"
         FROM lf GROUP BY lf.producto_id, lf.pcodigo, lf.pnombre ORDER BY ventas DESC LIMIT 1000`,
        p,
      ),
      this.q(
        `SELECT lf.pcodigo AS codigo, lf.pnombre AS nombre, lf.color, ${MEDIDAS},
                COALESCE(SUM(lf.cantidad * COALESCE(lf.costo_unitario, 0)), 0)::float8 AS costo
         FROM lf GROUP BY lf.producto_id, lf.pcodigo, lf.pnombre, lf.color ORDER BY ventas DESC LIMIT 1000`,
        p,
      ),
      this.q(`SELECT to_char(date_trunc('${agrupar === 'dia' ? 'day' : agrupar === 'semana' ? 'week' : 'month'}', ${local('lf.fecha')})::date, 'YYYY-MM-DD') AS periodo, ${MEDIDAS} FROM lf GROUP BY 1 ORDER BY 1`, p),
      this.q(`SELECT EXTRACT(HOUR FROM ${local('lf.fecha')})::int AS clave, ${MEDIDAS} FROM lf GROUP BY 1 ORDER BY 1`, p),
      this.q(`SELECT EXTRACT(ISODOW FROM ${local('lf.fecha')})::int AS clave, ${MEDIDAS}, COUNT(DISTINCT to_char(${local('lf.fecha')}, 'YYYY-MM-DD'))::int AS "diasConVentas" FROM lf GROUP BY 1 ORDER BY 1`, p),
      this.q(`SELECT u.nombre AS etiqueta, ${MEDIDAS} FROM lf JOIN ubicaciones u ON u.id = lf.ubicacion_id GROUP BY u.nombre ORDER BY ventas DESC`, p),
      this.q(`SELECT us.nombre AS etiqueta, ${MEDIDAS} FROM lf JOIN usuarios us ON us.id = lf.cajero_id GROUP BY us.nombre ORDER BY ventas DESC LIMIT 30`, p),
      this.q(`SELECT lf.lista AS etiqueta, ${MEDIDAS} FROM lf GROUP BY lf.lista ORDER BY ventas DESC`, p),
      // Cómo pagaron los tiquetes que cumplen los filtros (con filtro de producto, cuenta el tiquete completo).
      this.q(`SELECT pg.medio AS etiqueta, COALESCE(SUM(pg.monto), 0)::float8 AS ventas, COUNT(DISTINCT pg.venta_id)::int AS tiquetes FROM pos_pagos pg WHERE pg.venta_id IN (SELECT venta_id FROM lf) GROUP BY pg.medio ORDER BY ventas DESC`, p),
      // Mercadería que hay EN CADA TIENDA y no se vendió nada ahí en el rango (ignora los demás filtros salvo la tienda). Nunca incluye bodega ni fábrica.
      this.dataSource.query(
        `SELECT p.codigo, p.nombre, u.nombre AS tienda, SUM(s.cantidad)::int AS existencia,
                (SELECT to_char(MAX(v2.fecha AT TIME ZONE '${ZONA}'), 'YYYY-MM-DD') FROM pos_venta_lineas l2
                   JOIN pos_ventas v2 ON v2.id = l2.venta_id JOIN variantes_producto va2 ON va2.id = l2.variante_id
                  WHERE va2.producto_id = p.id AND v2.estado = 'vigente' AND NOT v2.es_prueba AND v2.ubicacion_id = u.id) AS "ultimaVenta"
         FROM stock_ubicaciones s
         JOIN ubicaciones u ON u.id = s.ubicacion_id AND u.tipo = 'tienda'
         JOIN variantes_producto va ON va.id = s.variante_id
         JOIN productos p ON p.id = va.producto_id
         WHERE s.cantidad > 0 AND p.activo AND NOT p.es_prueba AND ($3::uuid IS NULL OR s.ubicacion_id = $3::uuid)
           AND NOT EXISTS (
             SELECT 1 FROM pos_venta_lineas l3 JOIN pos_ventas v3 ON v3.id = l3.venta_id JOIN variantes_producto va3 ON va3.id = l3.variante_id
              WHERE va3.producto_id = p.id AND v3.estado = 'vigente' AND NOT v3.es_prueba
                AND v3.ubicacion_id = u.id
                AND ($1::text IS NULL OR to_char(v3.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1)
                AND ($2::text IS NULL OR to_char(v3.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2))
         GROUP BY p.id, p.codigo, p.nombre, u.id, u.nombre ORDER BY existencia DESC LIMIT 300`,
        [desde, hasta, f.ubicacionId || null],
      ),
    ]);

    const conUtilidad = (x: Fila) => {
      const ventas = num(x.ventas), costo = num(x.costo);
      const utilidad = cent(ventas - costo);
      return { ...x, ventas: cent(ventas), costo: cent(costo), utilidadBruta: utilidad, margen: ventas > 0 ? Math.round((utilidad / ventas) * 1000) / 10 : 0 };
    };
    const cero = { ventas: 0, pares: 0, tiquetes: 0 };
    const completar = (filas: Fila[], claves: number[]) => claves.map((c) => ({ clave: c, ...cero, diasConVentas: 0, ...(filas.find((x) => num(x.clave) === c) ?? {}) }));

    return {
      filtros: { desde, hasta, ubicacionId: f.ubicacionId || null, producto: texto || null, lista: f.lista || null, agrupar },
      resumen: { ...kpi, anterior: kpiAnterior, rangoAnterior: anterior, devoluciones },
      productos: productos.map(conUtilidad),
      colores: colores.map(conUtilidad),
      tendencia: rellenarPeriodos(
        tendencia.map((x) => ({ periodo: String(x.periodo), ventas: cent(num(x.ventas)), pares: num(x.pares), tiquetes: num(x.tiquetes) })),
        agrupar,
        desde,
        hasta,
        (periodo) => ({ periodo, ventas: 0, pares: 0, tiquetes: 0 }),
      ),
      porHora: completar(horas, Array.from({ length: 24 }, (_, i) => i)),
      porDiaSemana: completar(dias, [1, 2, 3, 4, 5, 6, 7]),
      porTienda: porTienda.map((x) => ({ ...x, ventas: cent(num(x.ventas)) })),
      porCajero: porCajero.map((x) => ({ ...x, ventas: cent(num(x.ventas)) })),
      porLista: porLista.map((x) => ({ ...x, ventas: cent(num(x.ventas)) })),
      porMedio: porMedio.map((x) => ({ ...x, ventas: cent(num(x.ventas)) })),
      sinMovimiento,
    };
  }
}
