import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { describirPeticion, filtroValido, paraLike, type FiltroAuditoria, type RespuestaAuditoria } from './auditoria.util.js';

// Blanco anota cada cambio y cada lectura sensible (con su resultado) en `registro_actividad`. Aquí se leen para la
// vista «Auditoría» del Panel Conejo. El administrador del sistema (perfil «sistema») no aparece, ni su entrada desde
// el panel (/auth/portal) ni las consultas de la propia consola (/sistema/…) ni la telemetría de pantallas (/uso), que no son uso del negocio.
// Tema de cada petición según su ruta (se calcula al leer, así también ordena lo que se anotó antes). El orden importa:
// la primera coincidencia gana.
const TEMA = `CASE
  WHEN ruta ~ '^/auth' THEN 'ingresos'
  WHEN ruta ~ '^/planilla/(empleados|deducciones-externas|deudas|puestos)' THEN 'empleados'
  WHEN ruta ~ '^/planilla/(asistencia|acceso-marca|marcas-app|puntos-marca)' OR ruta ~ '^/marca' THEN 'asistencia'
  WHEN ruta ~ '^/planilla' THEN 'planilla'
  WHEN ruta ~ '^/(pos|pedidos|facturas|notas-credito|clientes|facturacion-electronica|pagos)' THEN 'ventas'
  WHEN ruta ~ '^/(inventario|traspasos|ubicaciones|catalogo)' THEN 'inventario'
  WHEN ruta ~ '^/(contabilidad|cuentas-bancarias)' THEN 'contabilidad'
  WHEN ruta ~ '^/usuarios' THEN 'usuarios'
  WHEN ruta ~ '^/configuracion' THEN 'configuracion'
  ELSE 'otros'
END`;
// Origen de las filas: la tabla de actividad con su tema.
const ORIGEN = `(SELECT *, ${TEMA} AS tema FROM registro_actividad) a`;

const NO_SISTEMA = `rol IS DISTINCT FROM 'sistema' AND ruta NOT LIKE '/auth/portal%' AND ruta NOT LIKE '/sistema%' AND ruta NOT LIKE '/uso%'`;

@Injectable()
export class AuditoriaService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private condiciones(f: FiltroAuditoria, conArea: boolean) {
    const params: unknown[] = [f.desdeTs, f.hastaTs];
    const sql = ['creado_en >= $1', 'creado_en < $2', NO_SISTEMA];
    const p = (v: unknown) => { params.push(v); return `$${params.length}`; };
    if (conArea && f.area) sql.push(`tema = ${p(f.area)}`);
    if (f.usuario) sql.push(`usuario_email ILIKE ${p(`%${paraLike(f.usuario)}%`)}`);
    if (f.texto) { const t = p(`%${paraLike(f.texto)}%`); sql.push(`(ruta ILIKE ${t} OR mensaje ILIKE ${t})`); }
    if (f.resultado) sql.push(f.resultado === 'error' ? 'estado >= 400' : 'estado < 400');
    return { sql: sql.join(' AND '), params };
  }

  async listar(q: Record<string, unknown>): Promise<RespuestaAuditoria> {
    const f = filtroValido(q);
    const sinArea = this.condiciones(f, false);
    const conArea = this.condiciones(f, true);
    const [{ total }] = (await this.dataSource.query(`SELECT COUNT(*)::int AS total FROM ${ORIGEN} WHERE ${conArea.sql}`, conArea.params)) as { total: number }[];
    const areas = (await this.dataSource.query(`SELECT tema AS area, COUNT(*)::int AS total FROM ${ORIGEN} WHERE ${sinArea.sql} GROUP BY tema ORDER BY total DESC`, sinArea.params)) as { area: string; total: number }[];
    const n = conArea.params.length;
    const filas = (await this.dataSource.query(
      `SELECT id::text AS id, creado_en, usuario_email, rol, tema AS area, metodo, ruta, estado, ip, detalle, mensaje
         FROM ${ORIGEN} WHERE ${conArea.sql} ORDER BY creado_en DESC, id DESC LIMIT $${n + 1} OFFSET $${n + 2}`,
      [...conArea.params, f.limite, (f.pagina - 1) * f.limite],
    )) as { id: string; creado_en: Date; usuario_email: string; rol: string; area: string; metodo: string; ruta: string; estado: number; ip: string | null; detalle: Record<string, unknown> | null; mensaje: string }[];

    return {
      desde: f.desde,
      hasta: f.hasta,
      total,
      pagina: f.pagina,
      limite: f.limite,
      areas,
      filas: filas.map((r) => ({
        id: r.id,
        creadoEn: new Date(r.creado_en).toISOString(),
        usuario: r.usuario_email || 'Sin sesión',
        rol: r.rol || null,
        area: r.area,
        accion: describirPeticion(r.metodo, r.ruta),
        // El detalle enviado ya viene sin claves ni datos sensibles; si falló, va primero el motivo.
        detalle: [r.mensaje, r.detalle ? JSON.stringify(r.detalle).slice(0, 400) : ''].filter(Boolean).join(' · ') || `${r.metodo} ${r.ruta.split('?')[0]}`,
        ip: r.ip,
        resultado: r.estado >= 400 ? 'error' : 'ok',
      })),
    };
  }
}
