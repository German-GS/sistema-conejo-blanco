import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { construirAccesos, type MapaAcciones, type RespuestaAccesos } from './accesos.util.js';

// Eventos de la bitácora de accesos (bitacora_accesos) que son ingresos al sistema.
const MAPA: MapaAcciones = {
  login_ok: 'ok',
  login_fallido: 'fallido',
  dos_pasos_fallido: 'fallido',
  login_bloqueado: 'bloqueo',
  cuenta_bloqueada: 'bloqueo',
  ip_no_permitida: 'denegado',
};
const ACCIONES = Object.keys(MAPA);

// El administrador del sistema (perfil «sistema») no aparece: ni sus ingresos ni los intentos contra su cuenta.
const SIN_ADMIN_SISTEMA = `(u.rol IS NULL OR u.rol::text <> 'sistema')`;

@Injectable()
export class AccesosService {
  constructor(private readonly dataSource: DataSource) {}

  async listar(limite: number): Promise<RespuestaAccesos> {
    const filas = await this.dataSource.query(
      `SELECT b.id::text AS id, b.creado_en AS "creadoEn", b.accion, b.usuario_email AS usuario, b.ip, b.detalle
         FROM bitacora_accesos b LEFT JOIN usuarios u ON u.id = b.usuario_id
        WHERE b.accion = ANY($1) AND ${SIN_ADMIN_SISTEMA}
        ORDER BY b.creado_en DESC LIMIT $2`,
      [ACCIONES, limite],
    );
    const conteos24h = await this.dataSource.query(
      `SELECT b.accion, COUNT(*)::int AS n
         FROM bitacora_accesos b LEFT JOIN usuarios u ON u.id = b.usuario_id
        WHERE b.accion = ANY($1) AND ${SIN_ADMIN_SISTEMA} AND b.creado_en > now() - interval '24 hours'
        GROUP BY b.accion`,
      [ACCIONES],
    );
    return construirAccesos({ mapa: MAPA, conteos24h, filas });
  }
}
