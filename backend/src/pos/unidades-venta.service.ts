import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Rol } from '../common/enums/rol.enum.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { ActividadTiendaService } from '../actividad-tienda/actividad-tienda.service.js';
import { NOMBRE_UNIDAD, esUnidadVenta } from '../catalogo/unidades-venta.js';
import type { CambiarUnidadesDto } from './dto/pos.dto.js';

// Cambiar la unidad de venta (par, pieza, juego, paquete, docena) de productos desde la caja. Solo con el permiso de inventario de las tiendas.
// La unidad es del producto y vale para todas las tiendas (igual que los precios); no mueve existencias ni dinero. Queda anotada en Actividad.
@Injectable()
export class UnidadesVentaService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly actividad: ActividadTiendaService,
  ) {}

  async cambiar(usuario: { id: string; rol: string; permisos?: Set<Permiso> }, dto: CambiarUnidadesDto): Promise<{ cambiadas: number; unidad: string }> {
    if (!usuario.permisos?.has(Permiso.POS_INVENTARIO)) throw new ForbiddenException('Su cuenta no tiene permiso para cambiar el inventario de la tienda.');
    if (usuario.rol === Rol.ENCARGADO_TIENDA) {
      const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
      if (!u?.ubicacionId || u.ubicacionId !== dto.ubicacionId) throw new ForbiddenException('Esa no es la tienda asignada a su cuenta.');
    }
    if (!esUnidadVenta(dto.unidad)) throw new BadRequestException('La unidad de venta debe ser par, pieza, juego, paquete o docena.');
    const ids = [...new Set(dto.varianteIds)];
    const cambiadas = await this.dataSource.transaction(async (manager) => {
      const filas: Array<{ id: string; codigo: string; color: string; unidad: string }> = await manager.query(
        `SELECT v.id, p.codigo, v.color, v.unidad_venta AS unidad FROM variantes_producto v JOIN productos p ON p.id = v.producto_id WHERE v.id = ANY($1::uuid[]) FOR UPDATE OF v`,
        [ids],
      );
      if (filas.length !== ids.length) throw new NotFoundException('Alguno de los productos ya no existe.');
      const aCambiar = filas.filter((f) => f.unidad !== dto.unidad);
      if (aCambiar.length) await manager.query(`UPDATE variantes_producto SET unidad_venta = $2 WHERE id = ANY($1::uuid[])`, [aCambiar.map((f) => f.id), dto.unidad]);
      return aCambiar;
    });
    if (cambiadas.length) {
      const nombre = (u: string): string => (esUnidadVenta(u) ? NOMBRE_UNIDAD[u].singular : u);
      const muestra = cambiadas.slice(0, 5).map((f) => `${f.codigo}${f.color && f.color !== 'Único' ? ` ${f.color}` : ''} (era ${nombre(f.unidad)})`).join(', ');
      await this.actividad.registrarPanel({
        ubicacionId: dto.ubicacionId,
        usuarioId: usuario.id,
        tipo: 'unidad_venta',
        detalle: `Unidad de venta → ${nombre(dto.unidad)} en ${cambiadas.length} producto(s) desde la caja: ${muestra}${cambiadas.length > 5 ? ` y ${cambiadas.length - 5} más` : ''}`.slice(0, 500),
      });
    }
    return { cambiadas: cambiadas.length, unidad: dto.unidad };
  }
}
