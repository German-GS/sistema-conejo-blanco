import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

// Proveedor de la empresa (mercadería, servicios, gastos). Administración lo registra y lo modifica; no se borra:
// se desactiva para no perder el historial de compras y gastos que lo usaron.
@Entity({ name: 'proveedores' })
export class Proveedor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 160 })
  nombre: string;

  @Column({ type: 'varchar', length: 40, nullable: true })
  cedula: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  contacto: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  telefono: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  direccion: string | null;

  // Por ejemplo: «Contado», «Crédito 30 días».
  @Column({ type: 'varchar', length: 120, name: 'condiciones_pago', nullable: true })
  condicionesPago: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  notas: string | null;

  @Column({ type: 'boolean', default: true })
  activo: boolean;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;
}
