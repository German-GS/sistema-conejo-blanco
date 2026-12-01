import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TipoUbicacion } from '../common/enums/tipo-ubicacion.enum.js';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';
import { ActividadTiendaService } from '../actividad-tienda/actividad-tienda.service.js';
import { BitacoraService } from '../bitacora/bitacora.service.js';
import type { ActualizarTiendaDto, CrearTiendaDto } from './dto/pos.dto.js';

// El código identifica a la tienda en los tiquetes (T01-000143), las notas de crédito y los pedidos: 2 a 6 letras mayúsculas o números.
// Una vez creada no se cambia (los documentos ya emitidos lo llevan impreso).
export const CODIGO_TIENDA = /^[A-Z0-9]{2,6}$/;

export interface TiendaAdmin {
  id: string;
  codigo: string;
  nombre: string;
  activa: boolean;
  creadaEn: Date;
  existencias: number;
  cajaAbierta: boolean;
  encargados: number;
}

// Administración de las tiendas desde el Panel: crear una tienda nueva, renombrarla y desactivarla / reactivarla.
// Cada tienda tiene su propio inventario, caja, libro, tiquetes y numeración. Todo queda en Actividad y en la bitácora.
@Injectable()
export class TiendasAdminService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly actividad: ActividadTiendaService,
    private readonly bitacora: BitacoraService,
  ) {}

  async listar(): Promise<TiendaAdmin[]> {
    const filas: Array<Omit<TiendaAdmin, 'existencias' | 'encargados'> & { existencias: string; encargados: string }> = await this.dataSource.query(
      `SELECT u.id, u.codigo, u.nombre, u.activa, u.creado_en AS "creadaEn",
              COALESCE((SELECT SUM(s.cantidad) FROM stock_ubicaciones s WHERE s.ubicacion_id = u.id), 0) AS existencias,
              EXISTS (SELECT 1 FROM pos_cajas c WHERE c.ubicacion_id = u.id AND c.cerrada_en IS NULL) AS "cajaAbierta",
              (SELECT COUNT(*) FROM usuarios x WHERE x.ubicacion_id = u.id AND x.activo) AS encargados
       FROM ubicaciones u WHERE u.tipo = 'tienda' ORDER BY u.activa DESC, u.codigo`,
    );
    return filas.map((f) => ({ ...f, existencias: Number(f.existencias), encargados: Number(f.encargados) }));
  }

  async crear(usuario: { id: string; email: string }, dto: CrearTiendaDto): Promise<TiendaAdmin> {
    const nombre = dto.nombre.trim().replace(/\s+/g, ' ');
    const codigo = dto.codigo.trim().toUpperCase();
    if (nombre.length < 3) throw new BadRequestException('Escriba el nombre de la tienda (al menos 3 letras).');
    if (!CODIGO_TIENDA.test(codigo)) throw new BadRequestException('El código debe tener de 2 a 6 letras mayúsculas o números, por ejemplo T02.');
    const repo = this.dataSource.getRepository(Ubicacion);
    const repetida = await repo.createQueryBuilder('u').where('UPPER(u.codigo) = :c', { c: codigo }).getOne();
    if (repetida) throw new ConflictException(`El código ${codigo} ya lo usa ${repetida.nombre}. Use otro.`);
    const nombreRepetido = await repo.createQueryBuilder('u').where('UPPER(u.nombre) = :n', { n: nombre.toUpperCase() }).andWhere('u.tipo = :t', { t: TipoUbicacion.TIENDA }).getOne();
    if (nombreRepetido) throw new ConflictException(`Ya hay una tienda llamada «${nombreRepetido.nombre}».`);
    const nueva = await repo.save(repo.create({ tipo: TipoUbicacion.TIENDA, nombre, codigo, permiteVenta: true, activa: true }));
    const detalle = `Creó la tienda ${nombre} (código ${codigo})`;
    await this.actividad.registrarPanel({ ubicacionId: nueva.id, usuarioId: usuario.id, tipo: 'tienda_creada', detalle });
    await this.bitacora.registrar({ accion: 'tienda_creada', usuarioId: usuario.id, usuarioEmail: usuario.email, objetivo: nombre, detalle });
    return { id: nueva.id, codigo, nombre, activa: true, creadaEn: nueva.creadoEn, existencias: 0, cajaAbierta: false, encargados: 0 };
  }

  async actualizar(usuario: { id: string; email: string }, id: string, dto: ActualizarTiendaDto): Promise<TiendaAdmin> {
    const repo = this.dataSource.getRepository(Ubicacion);
    const tienda = await repo.findOneBy({ id });
    if (!tienda || tienda.tipo !== TipoUbicacion.TIENDA) throw new NotFoundException('Esa tienda no existe.');
    const cambios: string[] = [];
    if (dto.nombre !== undefined) {
      const nombre = dto.nombre.trim().replace(/\s+/g, ' ');
      if (nombre.length < 3) throw new BadRequestException('Escriba el nombre de la tienda (al menos 3 letras).');
      if (nombre !== tienda.nombre) {
        const otro = await repo.createQueryBuilder('u').where('UPPER(u.nombre) = :n', { n: nombre.toUpperCase() }).andWhere('u.tipo = :t', { t: TipoUbicacion.TIENDA }).andWhere('u.id <> :id', { id }).getOne();
        if (otro) throw new ConflictException(`Ya hay una tienda llamada «${otro.nombre}».`);
        cambios.push(`nombre: «${tienda.nombre}» → «${nombre}»`);
        tienda.nombre = nombre;
      }
    }
    if (dto.activa !== undefined && dto.activa !== tienda.activa) {
      if (!dto.activa) {
        const [r] = await this.dataSource.query(
          `SELECT EXISTS (SELECT 1 FROM pos_cajas WHERE ubicacion_id = $1 AND cerrada_en IS NULL) AS caja,
                  COALESCE((SELECT SUM(cantidad) FROM stock_ubicaciones WHERE ubicacion_id = $1), 0)::int AS existencias`,
          [id],
        );
        if (r.caja) throw new BadRequestException('La tienda tiene una caja abierta: ciérrela antes de desactivar la tienda.');
        if (Number(r.existencias) !== 0) throw new BadRequestException(`La tienda todavía tiene ${r.existencias} unidades en inventario: tráslelas o ajústelas antes de desactivarla.`);
      }
      cambios.push(dto.activa ? 'reactivada' : 'desactivada');
      tienda.activa = dto.activa;
    }
    if (cambios.length) {
      await repo.save(tienda);
      const detalle = `Tienda ${tienda.nombre} (${tienda.codigo}): ${cambios.join('; ')}`;
      await this.actividad.registrarPanel({ ubicacionId: tienda.id, usuarioId: usuario.id, tipo: 'tienda_editada', detalle });
      await this.bitacora.registrar({ accion: 'tienda_editada', usuarioId: usuario.id, usuarioEmail: usuario.email, objetivo: tienda.nombre, detalle });
    }
    return (await this.listar()).find((t) => t.id === id)!;
  }
}
