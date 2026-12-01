import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { StockUbicacion } from '../inventario/stock-ubicacion.entity.js';
import { MovimientoInventario } from '../inventario/movimiento-inventario.entity.js';
import { VarianteProducto } from '../catalogo/variante-producto.entity.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { BitacoraService } from '../bitacora/bitacora.service.js';
import { TipoMovimientoInventario } from '../common/enums/tipo-movimiento-inventario.enum.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { Rol } from '../common/enums/rol.enum.js';
import { ActividadTiendaService } from '../actividad-tienda/actividad-tienda.service.js';
import type { AjustarInventarioPanelDto, PosAjusteDto } from './dto/pos.dto.js';

const REFERENCIA = 'ajuste_tienda';

export interface ResultadoAjusteSync {
  id: string;
  estado: 'ok' | 'duplicada' | 'error';
  mensaje?: string;
}

// Ajuste de inventario en la tienda (conteo físico): sube o baja la existencia, siempre con motivo, y solo lo puede hacer quien tiene el
// permiso de inventario de las tiendas. Cada ajuste queda en el kardex y en la bitácora (visible para el administrador del sistema).
// No genera asiento contable ni toca el cierre de caja.
@Injectable()
export class AjustesTiendaService {
  private readonly logger = new Logger(AjustesTiendaService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly inventario: InventarioService,
    private readonly bitacora: BitacoraService,
    private readonly actividad: ActividadTiendaService,
  ) {}

  // Subir o bajar la existencia de un producto de una tienda desde el Panel (administración). Siempre con motivo; queda en el kardex,
  // en la bitácora y en Actividad de la tienda (visible y marcada). No genera asiento contable ni toca el cierre de caja.
  async ajustarDesdePanel(
    usuario: { id: string; rol: string; permisos?: Set<Permiso> },
    dto: AjustarInventarioPanelDto,
  ): Promise<{ varianteId: string; codigo: string; color: string; antes: number; despues: number; cantidad: number }> {
    if (!usuario.permisos?.has(Permiso.POS_INVENTARIO)) throw new ForbiddenException('Su cuenta no tiene permiso para cambiar el inventario de la tienda.');
    if (usuario.rol === Rol.ENCARGADO_TIENDA) {
      const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
      if (!u?.ubicacionId || u.ubicacionId !== dto.ubicacionId) throw new ForbiddenException('Esa no es la tienda asignada a su cuenta.');
    }
    const tienda = await this.dataSource.getRepository(Ubicacion).findOneBy({ id: dto.ubicacionId });
    if (!tienda || tienda.tipo !== 'tienda' || !tienda.activa) throw new BadRequestException('Esa tienda no existe o no está activa.');
    const cantidad = Math.trunc(Number(dto.cantidad));
    if (!cantidad) throw new BadRequestException('La cantidad a subir o bajar no puede ser cero.');
    const motivo = dto.motivo.trim().replace(/\s+/g, ' ');
    if (motivo.length < 5) throw new BadRequestException('Escriba el motivo del ajuste (al menos 5 letras).');
    const variante = await this.dataSource.getRepository(VarianteProducto).findOne({ where: { id: dto.varianteId }, relations: { producto: true } });
    if (!variante) throw new BadRequestException('Ese producto ya no existe.');
    const antes = (await this.dataSource.getRepository(StockUbicacion).findOne({ where: { ubicacionId: tienda.id, varianteId: variante.id } }))?.cantidad ?? 0;
    if (antes + cantidad < 0) throw new BadRequestException(`No se puede bajar ${Math.abs(cantidad)}: en ${tienda.nombre} solo hay ${antes}.`);
    const r = await this.guardar(tienda, usuario.id, { id: randomUUID(), nota: `Ajuste desde el Panel — ${motivo}`, lineas: [{ varianteId: variante.id, cantidad }] }, true);
    if (r.estado !== 'ok') throw new BadRequestException(r.mensaje ?? 'No se pudo ajustar el inventario.');
    const despues = antes + cantidad;
    const nombre = `${variante.producto.codigo}${variante.color && variante.color !== 'Único' ? ` ${variante.color}` : ''}`;
    await this.actividad.registrarPanel({
      ubicacionId: tienda.id,
      usuarioId: usuario.id,
      tipo: 'inventario_ajustado_panel',
      detalle: `${cantidad > 0 ? 'SUBIÓ' : 'BAJÓ'} el inventario de ${nombre} (${variante.producto.nombre}) en ${Math.abs(cantidad)}: de ${antes} a ${despues}. Motivo: ${motivo}`,
    });
    return { varianteId: variante.id, codigo: variante.producto.codigo, color: variante.color, antes, despues, cantidad };
  }

  async guardar(tienda: Ubicacion, usuarioId: string, a: PosAjusteDto, puede: boolean): Promise<ResultadoAjusteSync> {
    try {
      if (!puede) throw new Error('Su cuenta no tiene permiso para cambiar el inventario de la tienda.');
      if (a.lineas.some((l) => !l.cantidad)) throw new Error('Un renglón del ajuste no cambia nada.');
      const detalle = await this.dataSource.transaction(async (manager) => {
        // Si ya se recibió (reintento por una respuesta perdida) no se suma otra vez.
        if (await manager.exists(MovimientoInventario, { where: { referenciaTipo: REFERENCIA, referenciaId: a.id } })) return null;
        const partes: string[] = [];
        for (const l of a.lineas) {
          const variante = await manager.findOne(VarianteProducto, { where: { id: l.varianteId }, relations: { producto: true } });
          if (!variante) throw new Error('Un producto del conteo ya no existe en el catálogo.');
          const antes = (await manager.findOne(StockUbicacion, { where: { ubicacionId: tienda.id, varianteId: l.varianteId } }))?.cantidad ?? 0;
          await this.inventario.registrarMovimientoEnTransaccion(manager, {
            ubicacionId: tienda.id,
            varianteId: l.varianteId,
            tipo: TipoMovimientoInventario.AJUSTE_CONTEO,
            cantidad: l.cantidad,
            referenciaTipo: REFERENCIA,
            referenciaId: a.id,
            creadoPorId: usuarioId,
          });
          partes.push(`${variante.producto.codigo} ${variante.color} ${l.cantidad > 0 ? '+' : ''}${l.cantidad} (${antes}→${antes + l.cantidad})`);
        }
        return partes.join('; ');
      });
      if (detalle === null) return { id: a.id, estado: 'duplicada' };
      const usuario = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuarioId }, select: { id: true, email: true } });
      await this.bitacora.registrar({
        accion: a.lineas.some((l) => l.cantidad < 0) ? 'inventario_tienda_ajustado' : 'inventario_tienda_aumentado',
        usuarioId,
        usuarioEmail: usuario?.email ?? '',
        objetivo: tienda.nombre,
        detalle: `${a.nota.trim()}: ${detalle}`.slice(0, 500),
      });
      return { id: a.id, estado: 'ok' };
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'No se pudo guardar el conteo.';
      this.logger.warn(`Conteo de tienda ${a.id} rechazado: ${mensaje}`);
      return { id: a.id, estado: 'error', mensaje };
    }
  }
}
