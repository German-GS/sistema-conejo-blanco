import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, type Relation } from 'typeorm';
import { Ubicacion } from '../../ubicaciones/ubicacion.entity.js';

// Asiento del libro propio de una tienda. Cada uno se graba junto con su asiento en el libro de la empresa
// (asientoEmpresaId), así que la tienda se puede auditar y se verifica que la consolidación cuadre.
@Entity({ name: 'tienda_asientos' })
export class TiendaAsiento {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Ubicacion, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ubicacion_id' })
  ubicacion: Relation<Ubicacion>;

  @Column({ type: 'uuid', name: 'ubicacion_id' })
  ubicacionId: string;

  @Column({ type: 'date' })
  fecha: string;

  @Column({ type: 'varchar', length: 255 })
  descripcion: string;

  // Mismo origen que el asiento de la empresa: venta, gasto, deposito, cierre o reversa.
  @Column({ type: 'varchar', length: 40, name: 'origen_tipo' })
  origenTipo: string;

  @Column({ type: 'varchar', length: 60, name: 'origen_id', nullable: true })
  origenId: string | null;

  @Column({ type: 'uuid', name: 'asiento_empresa_id', nullable: true })
  asientoEmpresaId: string | null;

  @Column({ type: 'uuid', name: 'creado_por_id', nullable: true })
  creadoPorId: string | null;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;

  @OneToMany(() => TiendaAsientoLinea, (l) => l.asiento, { cascade: true })
  lineas: Relation<TiendaAsientoLinea>[];
}

@Entity({ name: 'tienda_asiento_lineas' })
export class TiendaAsientoLinea {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => TiendaAsiento, (a) => a.lineas, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'asiento_id' })
  asiento: Relation<TiendaAsiento>;

  @Column({ type: 'uuid', name: 'asiento_id' })
  asientoId: string;

  // Cuenta de la tienda (ver cuentas-tienda.ts).
  @Column({ type: 'varchar', length: 8 })
  cuenta: string;

  // Cuenta de la empresa a la que se consolidó esta línea.
  @Column({ type: 'varchar', length: 8, name: 'cuenta_empresa' })
  cuentaEmpresa: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  debe: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  haber: string;
}

// Gasto que se anota desde la caja.
// Desde la 1.49.0 es SOLO CONSTANCIA (estado 'constancia'): proveedor y factura obligatorios, sin asiento y sin
// efecto en el efectivo esperado del cierre. Decisión de la empresa (30-nov-2026); debe revisarse cuando se haga
// una auditoría. Los gastos anteriores (estado pendiente / aprobado / rechazado) conservan su comportamiento:
// pendiente y aprobado descuentan del efectivo esperado y el aprobado tiene su asiento.
@Entity({ name: 'pos_gastos' })
export class PosGasto {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Ubicacion, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ubicacion_id' })
  ubicacion: Relation<Ubicacion>;

  @Column({ type: 'uuid', name: 'ubicacion_id' })
  ubicacionId: string;

  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId: string;

  @Column({ type: 'date' })
  fecha: string;

  // Cuenta de la tienda: 5911 a 5915 (ver CATEGORIAS_GASTO).
  @Column({ type: 'varchar', length: 8 })
  categoria: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  proveedor: string | null;

  @Column({ type: 'varchar', length: 60, name: 'numero_factura', nullable: true })
  numeroFactura: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  monto: string;

  @Column({ type: 'varchar', length: 200 })
  descripcion: string;

  // constancia = solo registro (no toca cierre ni libros). Los anteriores: pendiente = esperando aprobación;
  // aprobado = ya tiene asiento; rechazado = no cuenta.
  @Column({ type: 'varchar', length: 12, default: 'pendiente' })
  estado: string;

  // Fecha que trae la factura del proveedor (no la del registro).
  @Column({ type: 'date', name: 'fecha_factura', nullable: true })
  fechaFactura: string | null;

  @Column({ type: 'uuid', name: 'registrado_por_id' })
  registradoPorId: string;

  @Column({ type: 'uuid', name: 'aprobado_por_id', nullable: true })
  aprobadoPorId: string | null;

  @Column({ type: 'timestamptz', name: 'aprobado_en', nullable: true })
  aprobadoEn: Date | null;

  @Column({ type: 'varchar', length: 200, name: 'motivo_rechazo', nullable: true })
  motivoRechazo: string | null;

  @Column({ type: 'uuid', name: 'asiento_id', nullable: true })
  asientoId: string | null;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;
}

// Depósito: efectivo de la gaveta que se lleva a una cuenta bancaria de la empresa.
@Entity({ name: 'pos_depositos' })
export class PosDeposito {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Ubicacion, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ubicacion_id' })
  ubicacion: Relation<Ubicacion>;

  @Column({ type: 'uuid', name: 'ubicacion_id' })
  ubicacionId: string;

  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId: string;

  @Column({ type: 'date' })
  fecha: string;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  monto: string;

  @Column({ type: 'uuid', name: 'cuenta_bancaria_id' })
  cuentaBancariaId: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  referencia: string | null;

  @Column({ type: 'uuid', name: 'registrado_por_id' })
  registradoPorId: string;

  @Column({ type: 'uuid', name: 'asiento_id', nullable: true })
  asientoId: string | null;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;
}
