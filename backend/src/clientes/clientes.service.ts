import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Cliente } from './cliente.entity.js';
import type { CrearClienteDto } from './dto/crear-cliente.dto.js';
import type { ActualizarClienteDto } from './dto/actualizar-cliente.dto.js';
import { resolverDescuentoFijo } from './descuento-fijo.util.js';

@Injectable()
export class ClientesService {
  constructor(
    @InjectRepository(Cliente)
    private readonly clienteRepo: Repository<Cliente>,
    private readonly dataSource: DataSource,
  ) {}

  // Elimina un cliente que nunca tuvo movimientos (pedidos, facturas, notas de crédito o recibos).
  // Si ya tiene historial no se elimina —se desactiva— para no perder las ventas.
  async eliminar(id: string): Promise<void> {
    await this.buscarPorIdOFallar(id);
    const [{ usos }] = await this.dataSource.query(
      `SELECT (SELECT COUNT(*) FROM pedidos WHERE cliente_id = $1) + (SELECT COUNT(*) FROM facturas WHERE cliente_id = $1)
            + (SELECT COUNT(*) FROM notas_credito WHERE cliente_id = $1) + (SELECT COUNT(*) FROM pagos_recibidos WHERE cliente_id = $1) AS usos`,
      [id],
    );
    if (Number(usos) > 0) {
      throw new BadRequestException('Este cliente ya tiene pedidos, facturas o pagos: no se puede eliminar para conservar el historial. Desactivalo en su lugar.');
    }
    await this.clienteRepo.delete({ id });
  }

  // `origen`: null = todos (administración); 'tienda' = lo que ven las tiendas; 'fabrica' = lo que ve la fábrica.
  listar(origen: 'fabrica' | 'tienda' | null = null): Promise<Cliente[]> {
    return this.clienteRepo.find({ where: origen ? { origen } : {}, order: { nombre: 'ASC' } });
  }

  // Búsqueda para el autocompletar del vendedor al armar un pedido, y
  // también lo que usa el buscador de la página Clientes — por nombre,
  // cédula, teléfono, correo O dirección, solo clientes activos. Varias
  // palabras (ej. "Heredia Esperanza") exigen que CADA palabra aparezca
  // en algún campo, no necesariamente todas en el mismo.
  buscar(texto: string, origen: 'fabrica' | 'tienda' | null = null): Promise<Cliente[]> {
    const palabras = texto
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 6); // tope defensivo, nadie busca con más de 6 palabras

    let qb = this.clienteRepo.createQueryBuilder('cliente').where('cliente.activo = true');
    if (origen) qb = qb.andWhere('cliente.origen = :origen', { origen });
    palabras.forEach((palabra, i) => {
      const parametro = `palabra${i}`;
      qb = qb.andWhere(
        `(cliente.nombre ILIKE :${parametro} OR cliente.cedula ILIKE :${parametro} OR cliente.telefono ILIKE :${parametro} OR cliente.email ILIKE :${parametro} OR cliente.direccion ILIKE :${parametro})`,
        { [parametro]: `%${palabra}%` },
      );
    });

    return qb.orderBy('cliente.nombre', 'ASC').take(20).getMany();
  }

  // Los clientes de tienda (solo precio 3 en la caja) no sirven para pedidos, facturas ni pagos de la fábrica.
  async buscarDeFabricaOFallar(id: string): Promise<Cliente> {
    const c = await this.buscarPorIdOFallar(id);
    if (c.origen === 'tienda') throw new NotFoundException('El cliente no existe.');
    return c;
  }

  async buscarPorIdOFallar(id: string): Promise<Cliente> {
    const cliente = await this.clienteRepo.findOneBy({ id });
    if (!cliente) {
      throw new NotFoundException('El cliente no existe.');
    }
    return cliente;
  }

  crear(dto: CrearClienteDto): Promise<Cliente> {
    const cliente = this.clienteRepo.create({
      ...dto,
      origen: dto.origen ?? 'fabrica',
      descuentoPorcentaje: dto.descuentoPorcentaje !== undefined ? dto.descuentoPorcentaje.toFixed(2) : null,
    });
    return this.clienteRepo.save(cliente);
  }

  async actualizar(id: string, dto: ActualizarClienteDto): Promise<Cliente> {
    const cliente = await this.buscarPorIdOFallar(id);
    Object.assign(cliente, dto);
    if (dto.descuentoPorcentaje !== undefined) {
      cliente.descuentoPorcentaje = dto.descuentoPorcentaje.toFixed(2);
    }
    return this.clienteRepo.save(cliente);
  }

  // Descuentos fijos por línea del cliente (código de producto). Se administran desde su perfil.
  async listarDescuentosLinea(clienteId: string) {
    await this.buscarPorIdOFallar(clienteId);
    return this.dataSource.query(
      `SELECT p.codigo, p.nombre, d.porcentaje
         FROM cliente_descuentos_linea d JOIN productos p ON p.id = d.producto_id
        WHERE d.cliente_id = $1 ORDER BY p.codigo`,
      [clienteId],
    );
  }

  // Reemplaza todos los descuentos por línea del cliente. Cada código debe existir y aparecer una sola vez.
  async reemplazarDescuentosLinea(clienteId: string, items: { codigo: string; porcentaje: number }[]) {
    await this.buscarPorIdOFallar(clienteId);
    const codigos = items.map((i) => i.codigo.trim());
    if (new Set(codigos).size !== codigos.length) {
      throw new BadRequestException('Hay códigos repetidos en la lista de descuentos.');
    }
    const encontrados: { id: string; codigo: string }[] = codigos.length
      ? await this.dataSource.query(`SELECT id, codigo FROM productos WHERE codigo = ANY($1)`, [codigos])
      : [];
    const idPorCodigo = new Map(encontrados.map((p) => [p.codigo, p.id]));
    const faltan = codigos.filter((c) => !idPorCodigo.has(c));
    if (faltan.length > 0) {
      throw new BadRequestException(`Estos códigos no existen en el catálogo: ${faltan.join(', ')}.`);
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM cliente_descuentos_linea WHERE cliente_id = $1`, [clienteId]);
      for (const item of items) {
        await manager.query(
          `INSERT INTO cliente_descuentos_linea (cliente_id, producto_id, porcentaje) VALUES ($1, $2, $3)`,
          [clienteId, idPorCodigo.get(item.codigo.trim()), item.porcentaje.toFixed(2)],
        );
      }
    });
    return this.listarDescuentosLinea(clienteId);
  }

  // Descuento fijo que aplica a una línea de este cliente, o null si no tiene (ver descuento-fijo.util.ts).
  async descuentoFijoPara(cliente: Cliente | null, productoId: string): Promise<number | null> {
    if (!cliente) return null;
    const [regla] = await this.dataSource.query(
      `SELECT porcentaje FROM cliente_descuentos_linea WHERE cliente_id = $1 AND producto_id = $2`,
      [cliente.id, productoId],
    );
    return resolverDescuentoFijo(cliente.descuentoPorcentaje, regla?.porcentaje ?? null);
  }
}
