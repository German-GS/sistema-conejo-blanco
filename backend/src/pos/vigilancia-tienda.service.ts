import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { avisosGenerales, esEfectivoATarjeta } from './vigilancia-tienda.util.js';

const ZONA = 'America/Costa_Rica';
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Qué productos y cantidades lleva un tiquete (para encontrar el tiquete que reemplazó a uno anulado).
const FIRMA = (alias: string) => `(SELECT string_agg(l.variante_id::text || 'x' || l.cantidad, ',' ORDER BY l.variante_id, l.cantidad) FROM pos_venta_lineas l WHERE l.venta_id = ${alias}.id)`;
const MEDIOS = (alias: string) => `(SELECT string_agg(p.medio, ' + ' ORDER BY p.medio) FROM pos_pagos p WHERE p.venta_id = ${alias}.id)`;
const REFS = (alias: string) => `(SELECT string_agg(p.referencia, ', ') FROM pos_pagos p WHERE p.venta_id = ${alias}.id AND COALESCE(p.referencia, '') <> '')`;

// Vigilancia de la caja: anulaciones, correcciones de forma de pago y vouchers de tarjeta, para que la administración revise
// si hay errores de uso (o algo peor) sin tener que mirar tiquete por tiquete. Solo lectura.
@Injectable()
export class VigilanciaTiendaService {
  constructor(private readonly dataSource: DataSource) {}

  async vigilancia(f: { desde?: string; hasta?: string; ubicacionId?: string }) {
    for (const v of [f.desde, f.hasta]) if (v && !FECHA.test(v)) throw new BadRequestException('Las fechas deben ir como AAAA-MM-DD.');
    if (f.ubicacionId && !UUID.test(f.ubicacionId)) throw new BadRequestException('Tienda no válida.');
    const p = [f.desde || null, f.hasta || null, f.ubicacionId || null];
    const rango = (a: string) => `AND ($1::text IS NULL OR to_char(${a}.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1) AND ($2::text IS NULL OR to_char(${a}.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2) AND ($3::uuid IS NULL OR ${a}.ubicacion_id = $3::uuid)`;

    const [porDia, anuladasFilas, tarjetas, correcciones] = await Promise.all([
      this.dataSource.query(
        `SELECT to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') AS dia, COUNT(*)::int AS tiquetes, COUNT(*) FILTER (WHERE v.estado = 'anulada')::int AS anuladas
         FROM pos_ventas v WHERE NOT v.es_prueba ${rango('v')} GROUP BY 1 ORDER BY 1 DESC`,
        p,
      ),
      this.dataSource.query(
        `SELECT u.codigo AS "tiendaCodigo", a.numero, to_char(a.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD HH24:MI') AS cobrado,
                to_char(a.anulada_en AT TIME ZONE '${ZONA}', 'YYYY-MM-DD HH24:MI') AS anulado,
                round(extract(epoch FROM (a.anulada_en - a.fecha)) / 60)::int AS minutos, a.total::float8 AS total,
                cj.nombre AS cajero, an.nombre AS "anuloNombre", a.motivo_anulacion AS motivo, ${MEDIOS('a')} AS medios, ${REFS('a')} AS referencia,
                r.numero AS "reemplazoNumero", r.medios AS "reemplazoMedios", r.referencia AS "reemplazoReferencia", r.min_despues AS "reemplazoMinutos"
         FROM pos_ventas a
         JOIN ubicaciones u ON u.id = a.ubicacion_id
         JOIN usuarios cj ON cj.id = a.cajero_id
         LEFT JOIN usuarios an ON an.id = a.anulada_por_id
         LEFT JOIN LATERAL (
           SELECT x.numero, ${MEDIOS('x')} AS medios, ${REFS('x')} AS referencia, round(extract(epoch FROM (x.fecha - a.anulada_en)) / 60)::int AS min_despues
           FROM pos_ventas x
           WHERE x.ubicacion_id = a.ubicacion_id AND x.estado = 'vigente' AND NOT x.es_prueba AND x.id <> a.id
             AND x.fecha BETWEEN a.fecha - interval '10 minutes' AND a.fecha + interval '12 hours'
             AND ${FIRMA('x')} = ${FIRMA('a')}
           ORDER BY abs(extract(epoch FROM (x.fecha - a.anulada_en))) LIMIT 1
         ) r ON true
         WHERE a.estado = 'anulada' AND NOT a.es_prueba ${rango('a')}
         ORDER BY a.fecha DESC LIMIT 500`,
        p,
      ),
      this.dataSource.query(
        `SELECT u.codigo AS "tiendaCodigo", v.numero, to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') AS dia, to_char(v.fecha AT TIME ZONE '${ZONA}', 'HH24:MI') AS hora,
                v.estado, pg.monto::float8 AS monto, COALESCE(pg.referencia, '') AS voucher,
                (v.estado = 'vigente' AND COALESCE(pg.referencia, '') = '') AS "sinVoucher",
                (v.estado = 'vigente' AND COALESCE(pg.referencia, '') <> '' AND EXISTS (
                   SELECT 1 FROM pos_pagos p2 JOIN pos_ventas v2 ON v2.id = p2.venta_id
                   WHERE p2.medio = 'tarjeta' AND p2.referencia = pg.referencia AND v2.id <> v.id AND v2.estado = 'vigente' AND NOT v2.es_prueba
                     AND v2.ubicacion_id = v.ubicacion_id AND v2.fecha BETWEEN v.fecha - interval '30 days' AND v.fecha + interval '30 days')) AS repetido
         FROM pos_pagos pg JOIN pos_ventas v ON v.id = pg.venta_id JOIN ubicaciones u ON u.id = v.ubicacion_id
         WHERE pg.medio = 'tarjeta' AND NOT v.es_prueba ${rango('v')}
         ORDER BY v.fecha DESC LIMIT 3000`,
        p,
      ),
      this.dataSource.query(
        `SELECT to_char(a.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD HH24:MI') AS fecha, a.usuario_nombre AS usuario, a.detalle
         FROM pos_actividad a
         WHERE a.tipo = 'forma_pago_corregida' ${rango('a')}
         ORDER BY a.fecha DESC LIMIT 200`,
        p,
      ),
    ]);

    const numeroTexto = (codigo: string, n: number) => `${codigo}-${String(n).padStart(6, '0')}`;
    const anuladas = (anuladasFilas as Array<Record<string, unknown>>).map((x) => {
      const reemplazo = x.reemplazoNumero ? { numeroTexto: numeroTexto(String(x.tiendaCodigo), Number(x.reemplazoNumero)), medios: x.reemplazoMedios as string | null, referencia: (x.reemplazoReferencia as string | null) ?? '', minutosDespues: Number(x.reemplazoMinutos) } : null;
      const mismoVoucher = Boolean(reemplazo && x.referencia && reemplazo.referencia && String(x.referencia).split(', ').some((r) => reemplazo.referencia.split(', ').includes(r)));
      return {
        tiquete: numeroTexto(String(x.tiendaCodigo), Number(x.numero)),
        cobrado: x.cobrado,
        anulado: x.anulado,
        minutos: Number(x.minutos),
        total: Number(x.total),
        cajero: x.cajero,
        anulo: x.anuloNombre,
        motivo: x.motivo,
        medios: x.medios,
        referencia: x.referencia ?? '',
        reemplazo,
        efectivoATarjeta: esEfectivoATarjeta(x.medios as string | null, reemplazo?.medios),
        mismoVoucher,
      };
    });
    const tarjetasOut = (tarjetas as Array<Record<string, unknown>>).map((t) => ({ tiquete: numeroTexto(String(t.tiendaCodigo), Number(t.numero)), dia: t.dia, hora: t.hora, estado: t.estado, monto: Number(t.monto), voucher: t.voucher, sinVoucher: Boolean(t.sinVoucher), repetido: Boolean(t.repetido) }));
    const dias = (porDia as Array<{ dia: string; tiquetes: number; anuladas: number }>);
    const kpis = {
      tiquetes: dias.reduce((a, d) => a + d.tiquetes, 0),
      anuladas: anuladas.length,
      correcciones: (correcciones as unknown[]).length,
      efectivoATarjeta: anuladas.filter((x) => x.efectivoATarjeta).length,
      sinVoucher: tarjetasOut.filter((t) => t.sinVoucher).length,
      repetidos: tarjetasOut.filter((t) => t.repetido).length,
    };
    return {
      kpis,
      avisos: avisosGenerales({ anuladasPorDia: dias, efectivoATarjeta: kpis.efectivoATarjeta, sinVoucher: kpis.sinVoucher, repetidos: kpis.repetidos }),
      porDia: dias,
      anuladas,
      correcciones,
      tarjetas: tarjetasOut,
    };
  }
}
