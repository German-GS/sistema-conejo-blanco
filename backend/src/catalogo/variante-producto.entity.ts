import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Producto } from './producto.entity.js';

// La variante es el SKU real: mismo producto (ej. KW034), distinto color
// (rojo, negro, azul...). Cada una tiene su propio precio por par.
@Entity({ name: 'variantes_producto' })
export class VarianteProducto {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Producto, (producto) => producto.variantes, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'producto_id' })
  producto: Relation<Producto>;

  @Column({ type: 'uuid', name: 'producto_id' })
  productoId: string;

  @Column({ type: 'varchar', length: 60 })
  color: string;

  @Column({ type: 'decimal', name: 'precio_por_par', precision: 12, scale: 2 })
  precioPorPar: string;

  // Costo de producción/compra por par — el piso que ningún descuento
  // puede cruzar (ver PedidosService: valida esto al armar un pedido con
  // descuento). Nula en variantes viejas de antes de que existiera este
  // campo; sin costo cargado, no hay piso que validar para esa variante.
  @Column({ type: 'decimal', name: 'costo', precision: 12, scale: 2, nullable: true })
  costo: string | null;

  // Precio al detalle de la tienda (POS), distinto del precio por par de mayoreo. Sin precio de
  // tienda la variante no se puede vender en el POS.
  @Column({ type: 'decimal', name: 'precio_tienda', precision: 12, scale: 2, nullable: true })
  precioTienda: string | null;

  // Precio 2 (promoción por pares del mismo código) y precio 3 (cliente mayorista). Solo se usan si el producto los
  // tiene marcados (aplicaPromo / aplicaMayorista); sin marca, el producto se vende siempre al precio 1.
  @Column({ type: 'decimal', name: 'precio_tienda_2', precision: 12, scale: 2, nullable: true })
  precioTienda2: string | null;

  @Column({ type: 'decimal', name: 'precio_tienda_3', precision: 12, scale: 2, nullable: true })
  precioTienda3: string | null;

  @Column({ type: 'boolean', name: 'aplica_promo', default: false })
  aplicaPromo: boolean;

  @Column({ type: 'boolean', name: 'aplica_mayorista', default: false })
  aplicaMayorista: boolean;

  // Desde cuántas unidades del mismo código se cobra el precio 2 (promoción). Por defecto 3; puede ser 6 u otra cantidad según el producto.
  @Column({ type: 'int', name: 'promo_minimo', default: 3 })
  promoMinimo: number;

  // Rebajo máximo en caja, en porcentaje sobre el precio de tienda (0 = no se puede rebajar). Nunca se vende por debajo del costo.
  @Column({ type: 'int', name: 'rebajo_max_pct', default: 0 })
  rebajoMaxPct: number;

  // Unidad en que se vende y se cuenta en la tienda: par, pieza, juego, paquete o docena (ver unidades-venta.ts). Por defecto, par.
  @Column({ type: 'varchar', length: 12, name: 'unidad_venta', default: 'par' })
  unidadVenta: string;

  // Lo que lee el lector de código en la caja. Si está vacío, el POS busca por código de producto y color.
  @Column({ type: 'varchar', name: 'codigo_barras', length: 40, nullable: true, unique: true })
  codigoBarras: string | null;

  @Column({ type: 'boolean', default: true })
  activo: boolean;

  // Solo en la copia de prueba del inventario: la variante real de la que se copió.
  @Column({ type: 'uuid', name: 'copia_de_id', nullable: true })
  copiaDeId: string | null;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;
}
