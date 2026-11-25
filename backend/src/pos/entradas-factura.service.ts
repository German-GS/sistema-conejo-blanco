import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { Rol } from '../common/enums/rol.enum.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { TipoMovimientoInventario } from '../common/enums/tipo-movimiento-inventario.enum.js';
import { redondear } from '../common/utils/dinero.util.js';
import { hoyISO } from '../common/utils/fecha.util.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { BitacoraService } from '../bitacora/bitacora.service.js';
import { VarianteProducto } from '../catalogo/variante-producto.entity.js';
import { EntradaFacturaTienda, EntradaFacturaTiendaLinea } from './entradas-factura.entities.js';
import type { PosEntradaFacturaDto } from './dto/pos.dto.js';

const REFERENCIA = 'entrada_factura_tienda';
// La foto llega reducida desde la terminal; este tope evita guardar cualquier cosa.
const FOTO_MAX_CARACTERES = 900_000;
const FOTO_FORMATO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export interface ResultadoEntradaSync {
  id: string;
  estado: 'ok' | 'duplicada' | 'error';
  mensaje?: string;
}

export type UsuarioConPermisos = { id: string; rol: string; permisos?: Set<Permiso> };

// Sin mayúsculas, tildes ni espacios de más (proveedor) o sin símbolos (número de factura).
export const claveProveedor = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const claveFactura = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Entradas de mercadería a la tienda por factura de compra: suben el inventario y quedan en el kardex y en la bitácora.
// No generan asiento contable, no tocan bancos ni el cierre de caja.
@Injectable()
export class EntradasFacturaService {
  private readonly logger = new Logger(EntradasFacturaService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly inventario: InventarioService,
    private readonly bitacora: BitacoraService,
  ) {}

  // Solo quien tiene el permiso de modificar el inventario de las tiendas (la gerencia lo tiene siempre).
  static puedeCambiarInventario(usuario: UsuarioConPermisos): boolean {
    return Boolean(usuario.permisos?.has(Permiso.POS_INVENTARIO));
  }

  private async exigirPermisoYTienda(usuario: UsuarioConPermisos, ubicacionId: string): Promise<void> {
    if (!EntradasFacturaService.puedeCambiarInventario(usuario)) throw new ForbiddenException('Su cuenta no tiene permiso para cambiar el inventario de la tienda.');
    if (usuario.rol !== Rol.ENCARGADO_TIENDA) return;
    const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
    if (!u?.ubicacionId || u.ubicacionId !== ubicacionId) throw new ForbiddenException('Esa no es la tienda asignada a su cuenta.');
  }

  // Lo que llega de la terminal al sincronizar (con o sin internet). Reenviar es seguro: lo ya recibido se reconoce por su id.
  async guardar(tienda: Ubicacion, usuario: UsuarioConPermisos, e: PosEntradaFacturaDto): Promise<ResultadoEntradaSync> {
    try {
      if (!EntradasFacturaService.puedeCambiarInventario(usuario)) throw new Error('Su cuenta no tiene permiso para cambiar el inventario de la tienda.');
      const proveedor = e.proveedor.trim().replace(/\s+/g, ' ');
      const numero = e.numeroFactura.trim();
      if (proveedor.length < 2) throw new Error('Falta el nombre del proveedor.');
      if (claveFactura(numero).length < 1) throw new Error('Falta el número de factura.');
      const monto = redondear(Number(e.monto));
      if (!(monto > 0)) throw new Error('Falta el monto de la factura.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fecha)) throw new Error('La fecha de la factura no es válida.');
      if (e.fecha > hoyISO()) throw new Error('La fecha de la factura no puede ser futura.');
      const porVariante = new Map<string, number>();
      for (const l of e.lineas) porVariante.set(l.varianteId, (porVariante.get(l.varianteId) ?? 0) + l.cantidad);

      const detalle = await this.dataSource.transaction(async (manager) => {
        // Reintento por una respuesta perdida: no se suma otra vez.
        if (await manager.exists(EntradaFacturaTienda, { where: { id: e.id } })) return null;
        const repetida = await manager.findOne(EntradaFacturaTienda, { where: { ubicacionId: tienda.id, proveedorClave: claveProveedor(proveedor), numeroFacturaClave: claveFactura(numero) }, select: { id: true, creadoEn: true } });
        if (repetida) throw new Error(`La factura ${numero} de ${proveedor} ya fue registrada en esta tienda. Si es otra compra, revise el número.`);

        const lineas: EntradaFacturaTiendaLinea[] = [];
        const partes: string[] = [];
        for (const [varianteId, cantidad] of porVariante) {
          const v = await manager.findOne(VarianteProducto, { where: { id: varianteId }, relations: { producto: true } });
          if (!v) throw new Error('Un producto de la factura ya no existe en el catálogo.');
          lineas.push(manager.create(EntradaFacturaTiendaLinea, { varianteId, codigo: v.producto.codigo, color: v.color ?? 'Único', cantidad }));
          partes.push(`${v.producto.codigo} ${v.color ?? ''} +${cantidad}`.replace(/\s+/g, ' '));
        }
        await manager.save(EntradaFacturaTienda, manager.create(EntradaFacturaTienda, {
          id: e.id,
          ubicacionId: tienda.id,
          proveedorNombre: proveedor.slice(0, 120),
          proveedorClave: claveProveedor(proveedor).slice(0, 120),
          numeroFactura: numero.slice(0, 60),
          numeroFacturaClave: claveFactura(numero).slice(0, 60),
          fecha: e.fecha,
          monto: monto.toFixed(2),
          nota: e.nota?.trim().slice(0, 300) || null,
          creadaPorId: usuario.id,
          lineas,
        }));
        for (const l of lineas) {
          await this.inventario.registrarMovimientoEnTransaccion(manager, {
            ubicacionId: tienda.id,
            varianteId: l.varianteId,
            tipo: TipoMovimientoInventario.COMPRA_PROVEEDOR,
            cantidad: l.cantidad,
            referenciaTipo: REFERENCIA,
            referenciaId: e.id,
            creadoPorId: usuario.id,
          });
        }
        return partes.join('; ');
      });
      if (detalle === null) return { id: e.id, estado: 'duplicada' };
      const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuario.id }, select: { id: true, email: true } });
      await this.bitacora.registrar({
        accion: 'inventario_tienda_factura',
        usuarioId: usuario.id,
        usuarioEmail: u?.email ?? '',
        objetivo: tienda.nombre,
        detalle: `Factura ${numero} de ${proveedor} (₡${monto.toFixed(2)}): ${detalle}`.slice(0, 500),
      });
      return { id: e.id, estado: 'ok' };
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'No se pudo guardar la entrada.';
      this.logger.warn(`Entrada por factura ${e.id} rechazada: ${mensaje}`);
      return { id: e.id, estado: 'error', mensaje };
    }
  }

  // La foto se sube aparte (la terminal la guarda hasta que el servidor ya tiene la entrada).
  async guardarFoto(usuario: UsuarioConPermisos, id: string, foto: string): Promise<{ ok: true }> {
    const e = await this.dataSource.getRepository(EntradaFacturaTienda).findOne({ where: { id }, select: { id: true, ubicacionId: true } });
    if (!e) throw new NotFoundException('La entrada todavía no está en el servidor.');
    await this.exigirPermisoYTienda(usuario, e.ubicacionId);
    if (typeof foto !== 'string' || foto.length > FOTO_MAX_CARACTERES || !FOTO_FORMATO.test(foto)) throw new BadRequestException('La foto no es válida o es demasiado grande.');
    await this.dataSource.query(`UPDATE entradas_factura_tienda SET foto = $2 WHERE id = $1`, [id, foto]);
    return { ok: true };
  }

  async foto(usuario: UsuarioConPermisos, id: string): Promise<{ foto: string | null }> {
    const [e] = await this.dataSource.query(`SELECT ubicacion_id AS "ubicacionId", foto FROM entradas_factura_tienda WHERE id = $1`, [id]);
    if (!e) throw new NotFoundException('La entrada no existe.');
    await this.exigirPermisoYTienda(usuario, e.ubicacionId);
    return { foto: e.foto ?? null };
  }

  // Últimas entradas de una tienda (sin la foto).
  async listar(usuario: UsuarioConPermisos, ubicacionId: string) {
    await this.exigirPermisoYTienda(usuario, ubicacionId);
    return this.dataSource.query(
      `SELECT e.id, e.proveedor_nombre AS "proveedor", e.numero_factura AS "numeroFactura", e.fecha::text AS fecha, e.monto::float8 AS monto,
              e.nota, (e.foto IS NOT NULL) AS "tieneFoto", e.creado_en AS "creadoEn", u.nombre AS "usuario",
              (SELECT COALESCE(SUM(l.cantidad), 0)::int FROM entrada_factura_tienda_lineas l WHERE l.entrada_id = e.id) AS pares
       FROM entradas_factura_tienda e LEFT JOIN usuarios u ON u.id = e.creada_por_id
       WHERE e.ubicacion_id = $1 ORDER BY e.creado_en DESC LIMIT 100`,
      [ubicacionId],
    );
  }
}
