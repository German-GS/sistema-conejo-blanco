import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';

// Nota de crédito de la tienda: devuelve pares de un tiquete de la caja y deja un saldo a favor del cliente,
// que se aplica después como medio de pago («nota de crédito») en otra venta.
@Entity({ name: 'pos_notas_credito' })
export class PosNotaCredito {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Ubicacion, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ubicacion_id' })
  ubicacion: Relation<Ubicacion>;

  @Column({ type: 'uuid', name: 'ubicacion_id' })
  ubicacionId: string;

  @Column({ type: 'int' })
  numero: number;

  // Código que ve el cliente y que se escribe al pagar: NC-T01-000001.
  @Column({ type: 'varchar', length: 30 })
  codigo: string;

  @Column({ type: 'uuid', name: 'venta_id' })
  ventaId: string;

  @Column({ type: 'varchar', length: 20, name: 'numero_tiquete' })
  numeroTiquete: string;

  @Column({ type: 'date' })
  fecha: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  total: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  saldo: string;

  @Column({ type: 'varchar', length: 200 })
  motivo: string;

  @Column({ type: 'uuid', name: 'creada_por_id', nullable: true })
  creadaPorId: string | null;

  @Column({ type: 'uuid', name: 'asiento_id', nullable: true })
  asientoId: string | null;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;

  @OneToMany(() => PosNotaCreditoLinea, (l) => l.nota, { cascade: true })
  lineas: Relation<PosNotaCreditoLinea>[];
}

@Entity({ name: 'pos_nota_credito_lineas' })
export class PosNotaCreditoLinea {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => PosNotaCredito, (n) => n.lineas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'nota_id' })
  nota: Relation<PosNotaCredito>;

  @Column({ type: 'uuid', name: 'nota_id' })
  notaId: string;

  @Column({ type: 'uuid', name: 'variante_id' })
  varianteId: string;

  @Column({ type: 'varchar', length: 40 })
  codigo: string;

  @Column({ type: 'varchar', length: 60 })
  color: string;

  @Column({ type: 'int' })
  cantidad: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  precioUnitario: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  subtotal: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, name: 'costo_unitario', nullable: true })
  costoUnitario: string | null;
}
