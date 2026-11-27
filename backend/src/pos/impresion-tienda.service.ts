import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { fechaValida } from './analisis-tienda.util.js';
import { nivelImpresion, porcentaje } from './impresion-tienda.util.js';

const ZONA = 'America/Costa_Rica';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FiltrosImpresion {
  desde?: string;
  hasta?: string;
  ubicacionId?: string;
}

const hoyCR = (): string => new Date().toLocaleDateString('en-CA', { timeZone: ZONA });
const sumarDias = (iso: string, n: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// Vigilancia de la impresión de tiquetes en las cajas. El navegador no avisa si el papel salió, así que se mide con lo que sí queda
// anotado: cuántas ventas se tuvieron que reimprimir (sobre todo las que no son con tarjeta, donde la reimpresión no es a propósito),
// cuántas más de una vez, y qué dice el navegador de cada caja sobre cómo imprimió.
@Injectable()
export class ImpresionTiendaService {
  constructor(private readonly dataSource: DataSource) {}

  async resumen(f: FiltrosImpresion) {
    const hasta = f.hasta?.trim() || hoyCR();
    const desde = f.desde?.trim() || sumarDias(hasta, -13);
    if (!fechaValida(desde) || !fechaValida(hasta)) throw new BadRequestException('Las fechas no son válidas.');
    if (desde > hasta) throw new BadRequestException('La fecha «desde» no puede ser posterior a «hasta».');
    if (f.ubicacionId && !UUID.test(f.ubicacionId)) throw new BadRequestException('La tienda no es válida.');
    const tienda = f.ubicacionId || null;

    // Una fila por venta real: sus formas de pago y cuántas veces se reimprimió o se sacó la copia del comercio.
    const BASE = `
      WITH act AS (
        SELECT a.ubicacion_id, a.tipo, a.fecha, substring(a.detalle from 'tiquete ([A-Z0-9]+-[0-9]+)') AS tiquete
        FROM pos_actividad a WHERE a.tipo IN ('tiquete_reimpreso', 'tiquete_copia_comercio') AND a.fecha >= (($1::text)::date - 1)::timestamptz
      ), ventas AS (
        SELECT v.id, v.numero, v.fecha, v.ubicacion_id, u.codigo AS tcodigo, u.nombre AS tienda,
               to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') AS dia,
               EXISTS (SELECT 1 FROM pos_pagos p WHERE p.venta_id = v.id AND p.medio::text = 'tarjeta') AS con_tarjeta,
               (SELECT string_agg(DISTINCT p.medio::text, '+' ORDER BY p.medio::text) FROM pos_pagos p WHERE p.venta_id = v.id) AS medios
        FROM pos_ventas v JOIN ubicaciones u ON u.id = v.ubicacion_id
        WHERE v.estado = 'vigente' AND NOT v.es_prueba
          AND to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') BETWEEN $1::text AND $2::text
          AND ($3::uuid IS NULL OR v.ubicacion_id = $3::uuid)
      ), conteo AS (
        SELECT ve.*,
               (SELECT count(*) FROM act a WHERE a.tipo = 'tiquete_reimpreso' AND a.ubicacion_id = ve.ubicacion_id AND a.tiquete = ve.tcodigo || '-' || lpad(ve.numero::text, 6, '0'))::int AS reimp,
               (SELECT count(*) FROM act a WHERE a.tipo = 'tiquete_copia_comercio' AND a.ubicacion_id = ve.ubicacion_id AND a.tiquete = ve.tcodigo || '-' || lpad(ve.numero::text, 6, '0'))::int AS copias,
               (SELECT min(a.fecha) FROM act a WHERE a.tipo = 'tiquete_reimpreso' AND a.ubicacion_id = ve.ubicacion_id AND a.tiquete = ve.tcodigo || '-' || lpad(ve.numero::text, 6, '0')) AS primera,
               (SELECT max(a.fecha) FROM act a WHERE a.tipo = 'tiquete_reimpreso' AND a.ubicacion_id = ve.ubicacion_id AND a.tiquete = ve.tcodigo || '-' || lpad(ve.numero::text, 6, '0')) AS ultima
        FROM ventas ve
      )`;
    const p = [desde, hasta, tienda];
    const [tot] = await this.dataSource.query(
      `${BASE}
       SELECT count(*)::int AS ventas, count(*) FILTER (WHERE reimp > 0)::int AS "conReimp", COALESCE(sum(reimp), 0)::int AS reimpresiones,
              count(*) FILTER (WHERE reimp >= 2)::int AS "dosOMas", COALESCE(sum(copias), 0)::int AS copias,
              count(*) FILTER (WHERE NOT con_tarjeta)::int AS "sinTarjeta", count(*) FILTER (WHERE NOT con_tarjeta AND reimp > 0)::int AS "sinTarjetaReimp",
              count(*) FILTER (WHERE con_tarjeta)::int AS "conTarjeta", count(*) FILTER (WHERE con_tarjeta AND reimp > 0)::int AS "conTarjetaReimp"
       FROM conteo`,
      p,
    );
    const porDia = await this.dataSource.query(
      `${BASE}
       SELECT dia, count(*)::int AS ventas, count(*) FILTER (WHERE reimp > 0)::int AS "conReimp", count(*) FILTER (WHERE NOT con_tarjeta)::int AS "sinTarjeta",
              count(*) FILTER (WHERE NOT con_tarjeta AND reimp > 0)::int AS "sinTarjetaReimp", count(*) FILTER (WHERE reimp >= 2)::int AS "dosOMas", COALESCE(sum(copias), 0)::int AS copias
       FROM conteo GROUP BY dia ORDER BY dia DESC`,
      p,
    );
    const problemas = await this.dataSource.query(
      `${BASE}
       SELECT id, numero, tcodigo || '-' || lpad(numero::text, 6, '0') AS tiquete, tienda, fecha AS venta, medios, reimp AS reimpresiones, primera, ultima,
              round(extract(epoch FROM (ultima - primera)) / 60)::int AS minutos
       FROM conteo WHERE reimp >= 2 ORDER BY fecha DESC LIMIT 50`,
      p,
    );
    const diagnostico = await this.dataSource.query(
      `SELECT a.fecha, u.nombre AS tienda, a.usuario_nombre AS cajero, a.detalle
       FROM pos_actividad a LEFT JOIN ubicaciones u ON u.id = a.ubicacion_id
       WHERE a.tipo = 'impresion_info' AND to_char(a.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') BETWEEN $1::text AND $2::text AND ($3::uuid IS NULL OR a.ubicacion_id = $3::uuid)
       ORDER BY a.fecha DESC LIMIT 200`,
      p,
    );
    // El detalle del diagnóstico: «print() esperó al cuadro|volvió enseguida (N ms); aviso de fin: sí|no · navegador».
    const lecturas = (diagnostico as Array<{ detalle: string }>).map((d) => {
      const m = /print\(\) (esperó al cuadro|volvió enseguida) \((\d+) ms\); aviso de fin: (sí|no) · (.*)$/.exec(d.detalle);
      return m ? { modo: m[1], ms: Number(m[2]), aviso: m[3] === 'sí', navegador: m[4] } : null;
    });
    const validas = lecturas.filter((x): x is NonNullable<typeof x> => x !== null);
    const navegadores = new Map<string, number>();
    for (const l of validas) navegadores.set(l.navegador, (navegadores.get(l.navegador) ?? 0) + 1);

    const pctSinTarjeta = porcentaje(tot.sinTarjetaReimp, tot.sinTarjeta);
    return {
      filtros: { desde, hasta, ubicacionId: tienda },
      resumen: {
        ventas: tot.ventas,
        conReimpresion: tot.conReimp,
        pctReimpresion: porcentaje(tot.conReimp, tot.ventas),
        reimpresiones: tot.reimpresiones,
        dosOMas: tot.dosOMas,
        pctDosOMas: porcentaje(tot.dosOMas, tot.ventas),
        copiasComercio: tot.copias,
        sinTarjeta: { ventas: tot.sinTarjeta, conReimpresion: tot.sinTarjetaReimp, pct: pctSinTarjeta },
        conTarjeta: { ventas: tot.conTarjeta, conReimpresion: tot.conTarjetaReimp, pct: porcentaje(tot.conTarjetaReimp, tot.conTarjeta) },
        nivel: nivelImpresion(tot.sinTarjeta, pctSinTarjeta),
      },
      porDia: (porDia as Array<Record<string, number | string>>).map((d) => ({ ...d, pctSinTarjeta: porcentaje(Number(d.sinTarjetaReimp), Number(d.sinTarjeta)) })),
      problemas,
      diagnostico: {
        lecturas: validas.length,
        esperoAlCuadro: validas.filter((l) => l.modo === 'esperó al cuadro').length,
        volvioEnseguida: validas.filter((l) => l.modo === 'volvió enseguida').length,
        conAvisoDeFin: validas.filter((l) => l.aviso).length,
        navegadores: [...navegadores].map(([navegador, veces]) => ({ navegador, veces })).sort((a, b) => b.veces - a.veces),
        ultimas: (diagnostico as Array<{ fecha: string; tienda: string; cajero: string; detalle: string }>).slice(0, 10),
      },
    };
  }
}
