import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Rol } from '../common/enums/rol.enum.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { ActividadTiendaService } from '../actividad-tienda/actividad-tienda.service.js';
import { ProductoEdicion } from '../catalogo/producto-edicion.entity.js';
import { esUnidadVenta } from '../catalogo/unidades-venta.js';
import { claveCodigo, prefijoDeLetras, prefijosReservados } from '../catalogo/prefijos-fabrica.js';
import type { CrearProductoTiendaDto } from './dto/pos.dto.js';

const cent = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

// Crear un producto nuevo desde la caja (al registrar una factura de compra de mercadería que aún no está en el sistema).
// Queda como producto EXCLUSIVO de esa tienda (se vende solo en su caja), con un color, su unidad y su precio de venta (precio 1).
// El costo y las existencias entran después, con la misma entrada por factura. Solo con el permiso de inventario de las tiendas.
@Injectable()
export class ProductosTiendaService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly actividad: ActividadTiendaService,
  ) {}

  async crear(
    usuario: { id: string; rol: string; permisos?: Set<Permiso> },
    dto: CrearProductoTiendaDto,
  ): Promise<{ productoId: string; varianteId: string; codigo: string; color: string; promoMinimo: number }> {
    if (!usuario.permisos?.has(Permiso.POS_INVENTARIO)) throw new ForbiddenException('Su cuenta no tiene permiso para cambiar el inventario de la tienda.');
    if (usuario.rol === Rol.ENCARGADO_TIENDA) {
      const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
      if (!u?.ubicacionId || u.ubicacionId !== dto.ubicacionId) throw new ForbiddenException('Esa no es la tienda asignada a su cuenta.');
    }
    const [tienda] = await this.dataSource.query(`SELECT nombre, tipo, activa FROM ubicaciones WHERE id = $1`, [dto.ubicacionId]);
    if (!tienda || tienda.tipo !== 'tienda' || !tienda.activa) throw new BadRequestException('Esa tienda no existe o no está activa.');
    const [cfg] = await this.dataSource.query(`SELECT modo_prueba AS "modoPrueba" FROM pos_configuracion WHERE id = 'general'`);
    if (cfg?.modoPrueba) throw new BadRequestException('Con el modo de prueba encendido no se crean productos reales.');

    const codigo = dto.codigo.trim();
    const nombre = dto.nombre.trim().replace(/\s+/g, ' ');
    const color = dto.color?.trim() || 'Único';
    if (!codigo) throw new BadRequestException('Escriba el código del producto.');
    if (nombre.length < 3) throw new BadRequestException('Escriba el nombre del producto (al menos 3 letras).');
    if (!esUnidadVenta(dto.unidad)) throw new BadRequestException('La unidad de venta debe ser par, pieza, juego, paquete o docena.');
    const precio = cent(Number(dto.precio));
    if (!(precio > 0)) throw new BadRequestException('El precio de venta debe ser mayor que cero.');
    const precio2 = dto.precio2 ? cent(Number(dto.precio2)) : null;
    const precio3 = dto.precio3 ? cent(Number(dto.precio3)) : null;
    if (precio2 !== null && precio2 > precio) throw new BadRequestException('El precio 2 (promoción) no puede ser mayor que el precio 1 (detalle).');
    if (precio3 !== null && precio3 > precio) throw new BadRequestException('El precio 3 (mayorista) no puede ser mayor que el precio 1 (detalle).');
    const promoDesde = dto.promoDesde ?? 3;
    // Los códigos de la fábrica (y sus letras) están reservados: aquí solo se crean productos propios de la tienda.
    const prefijo = prefijoDeLetras(codigo);
    if (prefijo) {
      const reservados = await prefijosReservados((sql) => this.dataSource.query(sql));
      if (reservados.includes(prefijo)) {
        throw new BadRequestException(`El código «${codigo}» empieza con las letras ${prefijo}, que usa la fábrica. Para un producto propio de la tienda use otras letras o solo números. Letras de la fábrica: ${reservados.join(', ')}.`);
      }
    }

    const resultado = await this.dataSource.transaction(async (manager) => {
      const [repetido] = await manager.query(`SELECT codigo, nombre FROM productos WHERE regexp_replace(upper(codigo), '[\\s\\-_.]+', '', 'g') = $1 AND ubicacion_exclusiva_id = $2 LIMIT 1`, [claveCodigo(codigo), dto.ubicacionId]);
      if (repetido) throw new BadRequestException(`Ya existe un producto con el código ${repetido.codigo} (${repetido.nombre}). Búsquelo en la lista y úselo en la factura.`);
      // El lector de la caja busca por código de barras: aquí el código del producto hace de código de barras (como los demás productos de la tienda).
      const [barras] = await manager.query(`SELECT p.codigo FROM variantes_producto v JOIN productos p ON p.id = v.producto_id WHERE v.codigo_barras = $1 LIMIT 1`, [codigo]);
      if (barras) throw new BadRequestException(`Ese código ya lo usa el producto ${barras.codigo} como código de barras. Use otro código.`);
      const [p] = await manager.query(
        `INSERT INTO productos (codigo, nombre, activo, es_prueba, ubicacion_exclusiva_id) VALUES ($1, $2, true, false, $3) RETURNING id`,
        [codigo, nombre.slice(0, 160), dto.ubicacionId],
      );
      const [v] = await manager.query(
        `INSERT INTO variantes_producto (producto_id, color, precio_por_par, precio_tienda, precio_tienda_2, precio_tienda_3, aplica_promo, aplica_mayorista, promo_minimo, unidad_venta, codigo_barras)
         VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [p.id, color.slice(0, 60), precio.toFixed(2), precio2?.toFixed(2) ?? null, precio3?.toFixed(2) ?? null, precio2 !== null, precio3 !== null, promoDesde, dto.unidad, codigo],
      );
      await manager.save(
        manager.create(ProductoEdicion, {
          productoId: p.id,
          usuarioId: usuario.id,
          cambios: [`Producto exclusivo de tienda creado desde la caja de ${tienda.nombre}: ${codigo} — ${nombre} (${color}), precio ${precio.toFixed(2)}${precio2 !== null ? ` / promoción ${precio2.toFixed(2)} desde ${promoDesde}` : ''}${precio3 !== null ? ` / mayorista ${precio3.toFixed(2)}` : ''}, unidad ${dto.unidad}${dto.referencia?.trim() ? `. Factura: ${dto.referencia.trim()}` : ''}`],
        }),
      );
      return { productoId: p.id as string, varianteId: v.id as string, codigo, color, promoMinimo: promoDesde };
    });

    await this.actividad.registrarPanel({
      ubicacionId: dto.ubicacionId,
      usuarioId: usuario.id,
      tipo: 'producto_creado',
      detalle: `Creó el producto ${codigo} — ${nombre}${color !== 'Único' ? ` (${color})` : ''} desde la caja: ${dto.unidad}, precio ₡${precio.toFixed(2)}${dto.referencia?.trim() ? `. Factura: ${dto.referencia.trim()}` : ''}`,
    });
    return resultado;
  }
}
