import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';

// Entrada de mercadería a una tienda respaldada por una factura de compra. Solo sube el inventario: no genera asientos,
// pagos ni movimientos de dinero (el monto es un dato de referencia). El id lo crea la terminal para que reenviar no duplique.
@Entity({ name: 'entradas_factura_tienda' })
@Index('uq_entrada_factura_tienda_proveedor_numero', ['ubicacionId', 'proveedorClave', 'numeroFacturaClave'], { unique: true })
export class EntradaFacturaTienda {
  @PrimaryColumn('uuid')
  id: string;

  @ManyToOne(() => Ubicacion, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ubicacion_id' })
  ubicacion: Relation<Ubicacion>;

  @Column({ type: 'uuid', name: 'ubicacion_id' })
  ubicacionId: string;

  @Column({ type: 'varchar', length: 120, name: 'proveedor_nombre' })
  proveedorNombre: string;

  // Nombre del proveedor sin mayúsculas, tildes ni espacios de más: sirve para reconocer la misma factura escrita distinto.
  @Column({ type: 'varchar', length: 120, name: 'proveedor_clave' })
  proveedorClave: string;

  @Column({ type: 'varchar', length: 60, name: 'numero_factura' })
  numeroFactura: string;

  @Column({ type: 'varchar', length: 60, name: 'numero_factura_clave' })
  numeroFacturaClave: string;

  @Column({ type: 'date' })
  fecha: string;

  // Total de la factura, solo como referencia.
  @Column({ type: 'decimal', precision: 14, scale: 2 })
  monto: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  nota: string | null;

  // Foto de la factura (opcional), como imagen reducida en base64. Se sube aparte para no frenar la sincronización.
  @Column({ type: 'text', nullable: true })
  foto: string | null;

  @Column({ type: 'uuid', name: 'creada_por_id' })
  creadaPorId: string;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;

  // Si la administración corrigió cantidades o costos después de guardarla (desde el Panel).
  @Column({ type: 'timestamptz', name: 'corregida_en', nullable: true })
  corregidaEn: Date | null;

  @Column({ type: 'uuid', name: 'corregida_por_id', nullable: true })
  corregidaPorId: string | null;

  @Column({ type: 'varchar', length: 200, name: 'correccion_motivo', nullable: true })
  correccionMotivo: string | null;

  @OneToMany(() => EntradaFacturaTiendaLinea, (l) => l.entrada, { cascade: true })
  lineas: Relation<EntradaFacturaTiendaLinea>[];
}

@Entity({ name: 'entrada_factura_tienda_lineas' })
export class EntradaFacturaTiendaLinea {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => EntradaFacturaTienda, (e) => e.lineas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'entrada_id' })
  entrada: Relation<EntradaFacturaTienda>;

  @Column({ type: 'uuid', name: 'entrada_id' })
  entradaId: string;

  @Column({ type: 'uuid', name: 'variante_id' })
  varianteId: string;

  @Column({ type: 'varchar', length: 40 })
  codigo: string;

  @Column({ type: 'varchar', length: 80 })
  color: string;

  @Column({ type: 'int' })
  cantidad: number;

  // Costo por par de la factura, si se indicó. Sirvió para actualizar el costo promedio de la tienda.
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  costo: string | null;

  // Precios 1, 2 y 3 que se fijaron con esta entrada, si se cambiaron (quedan aquí como constancia).
  @Column({ type: 'decimal', name: 'precio_1', precision: 12, scale: 2, nullable: true })
  precio1: string | null;

  @Column({ type: 'decimal', name: 'precio_2', precision: 12, scale: 2, nullable: true })
  precio2: string | null;

  @Column({ type: 'decimal', name: 'precio_3', precision: 12, scale: 2, nullable: true })
  precio3: string | null;

  // Lo que había antes y lo que quedó, para el historial: costo promedio de la tienda (solo si la factura trajo costo)
  // y los precios que tenía el producto antes de cambiarlos.
  @Column({ type: 'decimal', name: 'costo_antes', precision: 12, scale: 2, nullable: true })
  costoAntes: string | null;

  @Column({ type: 'decimal', name: 'costo_despues', precision: 12, scale: 2, nullable: true })
  costoDespues: string | null;

  @Column({ type: 'decimal', name: 'precio_1_antes', precision: 12, scale: 2, nullable: true })
  precio1Antes: string | null;

  @Column({ type: 'decimal', name: 'precio_2_antes', precision: 12, scale: 2, nullable: true })
  precio2Antes: string | null;

  @Column({ type: 'decimal', name: 'precio_3_antes', precision: 12, scale: 2, nullable: true })
  precio3Antes: string | null;

  // Existencia de la tienda antes de la entrada.
  @Column({ type: 'int', name: 'existencia_antes', nullable: true })
  existenciaAntes: number | null;

  // Lo que se guardó la primera vez, si la línea se corrigió después.
  @Column({ type: 'int', name: 'cantidad_original', nullable: true })
  cantidadOriginal: number | null;

  @Column({ type: 'decimal', name: 'costo_original', precision: 12, scale: 2, nullable: true })
  costoOriginal: string | null;
}
