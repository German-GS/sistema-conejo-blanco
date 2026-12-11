import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, type Relation } from 'typeorm';
import { Cliente } from './cliente.entity.js';
import { Producto } from '../catalogo/producto.entity.js';

// Descuento fijo de un cliente para una línea (código de producto). Se gestiona
// desde el perfil del cliente y no se apila con el general (ver descuento-fijo.util.ts).
@Entity({ name: 'cliente_descuentos_linea' })
@Unique(['clienteId', 'productoId'])
export class ClienteDescuentoLinea {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Cliente, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cliente_id' })
  cliente: Relation<Cliente>;

  @Column({ type: 'uuid', name: 'cliente_id' })
  clienteId: string;

  @ManyToOne(() => Producto, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'producto_id' })
  producto: Relation<Producto>;

  @Column({ type: 'uuid', name: 'producto_id' })
  productoId: string;

  @Column({ type: 'decimal', precision: 5, scale: 2 })
  porcentaje: string;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;
}
