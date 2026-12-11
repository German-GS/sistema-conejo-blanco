import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { VarianteProducto } from './variante-producto.entity.js';
import { ProductoFoto } from './producto-foto.entity.js';

// Un producto base del catálogo (ej. "Media deportiva KW034"). No tiene
// precio ni stock propios — eso vive en cada VarianteProducto (color).
// El código es único dentro de su ubicación dueña: los de bodega/fábrica (sin dueña tienda) son únicos entre sí,
// y cada tienda puede tener sus propios productos con los mismos códigos que la bodega u otra tienda.
@Index('UQ_productos_codigo_bodega', ['codigo'], { unique: true, where: '"ubicacion_exclusiva_id" IS NULL' })
@Index('UQ_productos_codigo_tienda', ['codigo', 'ubicacionExclusivaId'], { unique: true, where: '"ubicacion_exclusiva_id" IS NOT NULL' })
@Entity({ name: 'productos' })
export class Producto {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Código corto que usa el vendedor para buscar en el pedido (ej. "KW034").
  @Column({ type: 'varchar', length: 30 })
  codigo: string;

  @Column({ type: 'varchar', length: 160 })
  nombre: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  descripcion: string | null;

  // Código CABYS (13 dígitos) que Hacienda exige en cada línea de la factura electrónica.
  @Column({ type: 'varchar', length: 13, nullable: true })
  cabys: string | null;

  @Column({ type: 'boolean', default: true })
  activo: boolean;

  // Producto de demostración (lo crea solo el administrador del sistema): se usa en el POS y en los pedidos de tienda para
  // mostrar todo el proceso, NO genera asientos contables y se puede eliminar junto con todo lo que se hizo con él.
  @Column({ type: 'boolean', name: 'es_prueba', default: false })
  esPrueba: boolean;

  // Producto que solo existe en una tienda (los de su inventario propio, con los códigos que ya usaba): se ve en la caja y en el
  // panel de esa tienda, pero no en los pedidos de vendedores, las facturas ni la caja de las demás tiendas. Su código puede ser libre.
  @Column({ type: 'uuid', name: 'ubicacion_exclusiva_id', nullable: true })
  ubicacionExclusivaId: string | null;

  // Solo en la copia de prueba del inventario (modo de prueba): el producto real del que se copió. Se borra al apagar el modo de prueba.
  @Column({ type: 'uuid', name: 'copia_de_id', nullable: true })
  copiaDeId: string | null;

  @OneToMany(() => VarianteProducto, (variante) => variante.producto)
  variantes: Relation<VarianteProducto>[];

  @OneToMany(() => ProductoFoto, (foto) => foto.producto)
  fotos: Relation<ProductoFoto>[];

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;
}
