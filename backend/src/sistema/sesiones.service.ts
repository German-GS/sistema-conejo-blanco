import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BitacoraService } from '../bitacora/bitacora.service.js';

// Cierra sesiones desde el Panel Conejo: subir la «versión del token» de una cuenta invalida al instante todos los
// tokens que ya emitió. La cuenta de sistema (administrador del panel) nunca se toca.
@Injectable()
export class SesionesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly bitacora: BitacoraService,
  ) {}

  async cerrarUna(id: string, actor: { id: string; email: string }) {
    const filas = (await this.dataSource.query(
      `UPDATE usuarios SET version_token = version_token + 1 WHERE id = $1 AND rol::text <> 'sistema' RETURNING email`,
      [id],
    )) as unknown;
    // Con RETURNING, Postgres entrega las filas (a veces junto con el conteo, según la versión del conector).
    const lista = Array.isArray(filas) && Array.isArray(filas[0]) ? (filas[0] as { email: string }[]) : (filas as { email: string }[]);
    if (!lista.length) throw new NotFoundException('El usuario no existe o no se puede tocar.');
    await this.bitacora.registrar({ accion: 'sesiones_cerradas', usuarioId: actor.id, usuarioEmail: actor.email, objetivo: lista[0].email });
    return { cerradas: 1 };
  }

  async cerrarTodas(actor: { id: string; email: string }) {
    const [{ n }] = (await this.dataSource.query(`SELECT COUNT(*)::int AS n FROM usuarios WHERE rol::text <> 'sistema' AND id <> $1`, [actor.id])) as { n: number }[];
    await this.dataSource.query(`UPDATE usuarios SET version_token = version_token + 1 WHERE rol::text <> 'sistema' AND id <> $1`, [actor.id]);
    await this.bitacora.registrar({ accion: 'sesiones_cerradas', usuarioId: actor.id, usuarioEmail: actor.email, objetivo: `todo el personal (${n} cuentas)` });
    return { cerradas: n };
  }
}
