import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { fechaValida } from './analisis-tienda.util.js';
import { leerCaida, leerDetencion, leerResumenHora, porcentaje, TIPOS_CONEXION } from './conexion-tienda.util.js';

const ZONA = 'America/Costa_Rica';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hoyCR = (): string => new Date().toLocaleDateString('en-CA', { timeZone: ZONA });
const sumarDias = (iso: string, n: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface FiltrosConexion {
  desde?: string;
  hasta?: string;
  ubicacionId?: string;
}

// Vigilancia de la conexión de las cajas: la caja sondea al servidor cada pocos segundos y anota las caídas (con su duración y cuántos sondeos
// se perdieron), las veces que la caja dejó de correr un rato y un resumen por hora. Aquí se ordena todo para el Panel.
@Injectable()
export class ConexionTiendaService {
  constructor(private readonly dataSource: DataSource) {}

  async resumen(f: FiltrosConexion) {
    const hasta = f.hasta?.trim() || hoyCR();
    const desde = f.desde?.trim() || sumarDias(hasta, -6);
    if (!fechaValida(desde) || !fechaValida(hasta)) throw new BadRequestException('Las fechas no son válidas.');
    if (desde > hasta) throw new BadRequestException('La fecha «desde» no puede ser posterior a «hasta».');
    if (f.ubicacionId && !UUID.test(f.ubicacionId)) throw new BadRequestException('La tienda no es válida.');
    const filas: Array<{ fecha: Date; recibidoEn: Date; tipo: string; detalle: string; tienda: string; cajero: string; dia: string }> = await this.dataSource.query(
      `SELECT a.fecha, a.recibido_en AS "recibidoEn", a.tipo, a.detalle, COALESCE(u.nombre, '') AS tienda, a.usuario_nombre AS cajero,
              to_char(a.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') AS dia
       FROM pos_actividad a LEFT JOIN ubicaciones u ON u.id = a.ubicacion_id
       WHERE a.tipo = ANY($1::text[]) AND to_char(a.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') BETWEEN $2::text AND $3::text AND ($4::uuid IS NULL OR a.ubicacion_id = $4::uuid)
       ORDER BY a.fecha DESC LIMIT 3000`,
      [[...TIPOS_CONEXION], desde, hasta, f.ubicacionId ?? null],
    );
    const dias = new Map<string, { dia: string; caidas: number; segCaidas: number; detenciones: number; segDetenciones: number; enviados: number; perdidos: number }>();
    const dia = (d: string) => {
      if (!dias.has(d)) dias.set(d, { dia: d, caidas: 0, segCaidas: 0, detenciones: 0, segDetenciones: 0, enviados: 0, perdidos: 0 });
      return dias.get(d)!;
    };
    const caidas: unknown[] = [];
    const detenciones: unknown[] = [];
    let lecturas = 0;
    let latenciaTotal = 0;
    let latenciaMax = 0;
    let horas = 0;
    for (const x of filas) {
      const d = dia(x.dia);
      if (x.tipo === 'internet_caido') {
        const c = leerCaida(x.detalle);
        d.caidas += 1;
        d.segCaidas += c.segundos;
        caidas.push({ fecha: x.fecha, tienda: x.tienda, cajero: x.cajero, ...c, texto: x.detalle.replace(/\s*\[[^\]]*\]\s*$/, '') });
      } else if (x.tipo === 'caja_detenida') {
        const c = leerDetencion(x.detalle);
        d.detenciones += 1;
        d.segDetenciones += c.segundos;
        detenciones.push({ fecha: x.fecha, tienda: x.tienda, cajero: x.cajero, ...c, texto: x.detalle.replace(/\s*\[[^\]]*\]\s*$/, '') });
      } else {
        const r = leerResumenHora(x.detalle);
        d.enviados += r.enviados;
        d.perdidos += r.perdidos;
        lecturas += r.enviados;
        latenciaTotal += r.msMedio * r.enviados;
        latenciaMax = Math.max(latenciaMax, r.msMax);
        horas += 1;
      }
    }
    const porDia = [...dias.values()].sort((a, b) => b.dia.localeCompare(a.dia)).map((d) => ({ ...d, pctPerdidos: porcentaje(d.perdidos, d.enviados) }));
    const total = porDia.reduce((a, d) => ({ enviados: a.enviados + d.enviados, perdidos: a.perdidos + d.perdidos, caidas: a.caidas + d.caidas, segCaidas: a.segCaidas + d.segCaidas, detenciones: a.detenciones + d.detenciones, segDetenciones: a.segDetenciones + d.segDetenciones }), { enviados: 0, perdidos: 0, caidas: 0, segCaidas: 0, detenciones: 0, segDetenciones: 0 });
    return {
      filtros: { desde, hasta, ubicacionId: f.ubicacionId ?? null },
      resumen: { ...total, pctPerdidos: porcentaje(total.perdidos, total.enviados), msMedio: lecturas ? Math.round(latenciaTotal / lecturas) : 0, msMax: latenciaMax, horasConDatos: horas },
      porDia,
      caidas: caidas.slice(0, 100),
      detenciones: detenciones.slice(0, 100),
    };
  }
}
