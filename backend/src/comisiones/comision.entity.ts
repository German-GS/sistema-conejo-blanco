import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Una comisión ganada por un vendedor: por colocar una venta (al facturar) o por cobrarla (contado: al facturar;
// crédito: con cada recibo de pago). Cada una tiene su asiento contable (gasto contra comisiones por pagar) en la
// sociedad que facturó. Si se anula la factura o el recibo, la comisión queda anulada y su asiento se reversa.
@Entity({ name: 'comisiones_vendedor' })
@Index(['vendedorId', 'fecha'])
export class Comision {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'vendedor_id' })
  vendedorId: string;

  @Column({ type: 'varchar', length: 12 })
  tipo: 'colocacion' | 'cobro';

  @Index()
  @Column({ type: 'uuid', name: 'factura_id' })
  facturaId: string;

  // Solo en las de cobro de un pedido a crédito: el recibo de pago que las generó.
  @Index()
  @Column({ type: 'uuid', name: 'pago_id', nullable: true })
  pagoId: string | null;

  @Column({ type: 'varchar', length: 20, name: 'sociedad_id', default: 'general' })
  sociedadId: string;

  @Column({ type: 'date' })
  fecha: string;

  // Monto sin IVA sobre el que se calculó.
  @Column({ type: 'decimal', precision: 12, scale: 2 })
  base: string;

  @Column({ type: 'decimal', precision: 5, scale: 2 })
  porcentaje: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  monto: string;

  @Column({ type: 'boolean', default: false })
  anulada: boolean;

  @Column({ type: 'text', name: 'motivo_anulacion', nullable: true })
  motivoAnulacion: string | null;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;
}
