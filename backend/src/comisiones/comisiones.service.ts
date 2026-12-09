import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import ExcelJS from 'exceljs';
import { Comision } from './comision.entity.js';
import { ContabilidadService, CUENTA } from '../contabilidad/contabilidad.service.js';
import { Factura } from '../facturacion/factura.entity.js';
import { Pedido } from '../pedidos/pedido.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { Rol } from '../common/enums/rol.enum.js';
import { COMISION_COBRO_PORCENTAJE, COMISION_COLOCACION_PORCENTAJE, type TipoComision } from '../common/comisiones.js';
import { redondear } from '../common/utils/dinero.util.js';

export const ORIGEN_COMISION = 'comision';

// Cuánto de un cobro corresponde al subtotal sin IVA de la factura (el recibo trae el IVA incluido).
export function baseSinIva(montoCobrado: number, subtotalFactura: number, totalFactura: number): number {
  if (totalFactura <= 0) return 0;
  return redondear((montoCobrado * subtotalFactura) / totalFactura);
}

export const montoComision = (base: number, porcentaje: number): number => redondear((base * porcentaje) / 100);

export interface FiltrosComisiones {
  desde?: string;
  hasta?: string;
  vendedorId?: string;
  sociedad?: string;
}

@Injectable()
export class ComisionesService {
  constructor(
    @InjectRepository(Comision) private readonly repo: Repository<Comision>,
    private readonly contabilidad: ContabilidadService,
    private readonly dataSource: DataSource,
  ) {}

  // Vendedores activos del sistema (para elegir quién gana la comisión de una factura a mano).
  vendedores(): Promise<Array<{ id: string; nombre: string }>> {
    return this.dataSource.query(`select id, nombre from usuarios where rol = $1 and activo order by nombre`, [Rol.VENDEDOR]);
  }

  async vendedorActivoOFallar(id: string): Promise<{ id: string; nombre: string }> {
    const v = (await this.vendedores()).find((x) => x.id === id);
    if (!v) throw new BadRequestException('El vendedor elegido no existe o está inactivo.');
    return v;
  }

  private async crear(
    manager: EntityManager,
    datos: { vendedorId: string; tipo: TipoComision; factura: Factura; pagoId?: string; fecha: string; base: number },
  ): Promise<Comision | null> {
    const porcentaje = datos.tipo === 'colocacion' ? COMISION_COLOCACION_PORCENTAJE : COMISION_COBRO_PORCENTAJE;
    const monto = montoComision(datos.base, porcentaje);
    if (monto <= 0) return null;
    const comision = await manager.save(
      Comision,
      manager.create(Comision, {
        vendedorId: datos.vendedorId,
        tipo: datos.tipo,
        facturaId: datos.factura.id,
        pagoId: datos.pagoId ?? null,
        sociedadId: datos.factura.sociedadId,
        fecha: datos.fecha,
        base: datos.base.toFixed(2),
        porcentaje: porcentaje.toFixed(2),
        monto: monto.toFixed(2),
      }),
    );
    const etiqueta = datos.tipo === 'colocacion' ? 'por colocar' : 'por cobrar';
    await this.contabilidad.registrarAsientoEnTransaccion(manager, {
      fecha: datos.fecha,
      descripcion: `Comisión ${etiqueta} ${porcentaje}% — factura ${datos.factura.consecutivo}`,
      origenTipo: ORIGEN_COMISION,
      origenId: comision.id,
      sociedadId: datos.factura.sociedadId,
      lineas: [
        { codigoCuenta: CUENTA.COMISIONES_VENTAS, debe: monto },
        { codigoCuenta: CUENTA.COMISIONES_POR_PAGAR, haber: monto },
      ],
    });
    return comision;
  }

  // Al facturar un pedido: 3,5 % por colocar; y si es a contado (queda cobrado en el acto), otro 3,5 % por cobrar.
  async registrarPorFacturaEnTransaccion(manager: EntityManager, factura: Factura, vendedorId: string, aContado: boolean): Promise<void> {
    const base = Number(factura.subtotal);
    await this.crear(manager, { vendedorId, tipo: 'colocacion', factura, fecha: factura.fecha, base });
    if (aContado) {
      await this.crear(manager, { vendedorId, tipo: 'cobro', factura, fecha: factura.fecha, base });
    }
  }

  // Con cada recibo de pago de una factura de un pedido a crédito: 3,5 % por cobrar sobre lo cobrado (sin IVA).
  async registrarPorCobroEnTransaccion(
    manager: EntityManager,
    datos: { pagoId: string; factura: Factura; montoCobrado: number; fecha: string },
  ): Promise<void> {
    // Factura de pedido: el vendedor del pedido. Factura a mano: el vendedor que se eligió al hacerla (si no hubo, no hay comisión).
    let vendedorId = datos.factura.vendedorId;
    if (datos.factura.pedidoId) {
      const pedido = await manager.findOne(Pedido, { where: { id: datos.factura.pedidoId }, select: { id: true, vendedorId: true } });
      vendedorId = pedido?.vendedorId ?? null;
    }
    if (!vendedorId) return;
    const base = baseSinIva(datos.montoCobrado, Number(datos.factura.subtotal), Number(datos.factura.total));
    await this.crear(manager, { vendedorId, tipo: 'cobro', factura: datos.factura, pagoId: datos.pagoId, fecha: datos.fecha, base });
  }

  private async anular(manager: EntityManager, filas: Comision[], motivo: string): Promise<void> {
    for (const c of filas) {
      await manager.update(Comision, c.id, { anulada: true, motivoAnulacion: motivo });
      await this.contabilidad.reversarPorOrigenEnTransaccion(manager, ORIGEN_COMISION, c.id, motivo, `Anulación de comisión — ${motivo}`);
    }
  }

  // Se anula la factura (nota de crédito): se anulan todas las comisiones que ganó.
  async anularPorFacturaEnTransaccion(manager: EntityManager, facturaId: string, motivo: string): Promise<void> {
    await this.anular(manager, await manager.find(Comision, { where: { facturaId, anulada: false } }), motivo);
  }

  // Se anula un recibo de pago: se anula la comisión por cobrar que generó.
  async anularPorPagoEnTransaccion(manager: EntityManager, pagoId: string, motivo: string): Promise<void> {
    await this.anular(manager, await manager.find(Comision, { where: { pagoId, anulada: false } }), motivo);
  }

  private async filas(f: FiltrosComisiones) {
    const params: unknown[] = [];
    const donde: string[] = ['not c.anulada'];
    if (f.desde) donde.push(`c.fecha >= $${params.push(f.desde)}`);
    if (f.hasta) donde.push(`c.fecha <= $${params.push(f.hasta)}`);
    if (f.vendedorId) donde.push(`c.vendedor_id = $${params.push(f.vendedorId)}`);
    if (f.sociedad) donde.push(`c.sociedad_id = $${params.push(f.sociedad)}`);
    return (await this.dataSource.query(
      `select c.id, to_char(c.fecha, 'YYYY-MM-DD') as fecha, c.tipo, c.base, c.porcentaje, c.monto, c.sociedad_id as "sociedadId",
              c.vendedor_id as "vendedorId", u.nombre as vendedor,
              f.consecutivo as factura, p.numero_orden as "numeroOrden", cl.nombre as cliente, f.tipo_pago as "tipoPago",
              pr.numero as recibo
         from comisiones_vendedor c
         join usuarios u on u.id = c.vendedor_id
         join facturas f on f.id = c.factura_id
         left join pedidos p on p.id = f.pedido_id
         left join clientes cl on cl.id = f.cliente_id
         left join pagos_recibidos pr on pr.id = c.pago_id
        where ${donde.join(' and ')}
        order by u.nombre, c.fecha, c.creado_en`,
      params,
    )) as Array<Record<string, any>>;
  }

  // Detalle y totales por vendedor del período.
  async reporte(f: FiltrosComisiones) {
    const filas = await this.filas(f);
    const porVendedor = new Map<string, { vendedorId: string; vendedor: string; colocacion: number; cobro: number; total: number }>();
    for (const r of filas) {
      const v = porVendedor.get(r.vendedorId) ?? { vendedorId: r.vendedorId, vendedor: r.vendedor, colocacion: 0, cobro: 0, total: 0 };
      const monto = Number(r.monto);
      if (r.tipo === 'colocacion') v.colocacion = redondear(v.colocacion + monto);
      else v.cobro = redondear(v.cobro + monto);
      v.total = redondear(v.total + monto);
      porVendedor.set(r.vendedorId, v);
    }
    const resumen = [...porVendedor.values()];
    return {
      porcentajes: { colocacion: COMISION_COLOCACION_PORCENTAJE, cobro: COMISION_COBRO_PORCENTAJE },
      resumen,
      total: redondear(resumen.reduce((a, v) => a + v.total, 0)),
      filas: filas.map((r) => ({ ...r, tipo: r.tipo as TipoComision, base: Number(r.base), porcentaje: Number(r.porcentaje), monto: Number(r.monto), fecha: String(r.fecha) })),
    };
  }

  async excel(f: FiltrosComisiones): Promise<Buffer> {
    const r = await this.reporte(f);
    const libro = new ExcelJS.Workbook();
    const resumen = libro.addWorksheet('Resumen');
    resumen.columns = [
      { header: 'Vendedor', key: 'vendedor', width: 28 },
      { header: 'Por colocar', key: 'colocacion', width: 16 },
      { header: 'Por cobrar', key: 'cobro', width: 16 },
      { header: 'Total', key: 'total', width: 16 },
    ];
    resumen.addRows(r.resumen);
    resumen.addRow({ vendedor: 'TOTAL', total: r.total });
    const detalle = libro.addWorksheet('Detalle');
    detalle.columns = [
      { header: 'Fecha', key: 'fecha', width: 12 },
      { header: 'Vendedor', key: 'vendedor', width: 26 },
      { header: 'Tipo', key: 'tipo', width: 12 },
      { header: 'Factura', key: 'factura', width: 24 },
      { header: 'Orden', key: 'numeroOrden', width: 9 },
      { header: 'Cliente', key: 'cliente', width: 28 },
      { header: 'Recibo', key: 'recibo', width: 9 },
      { header: 'Base sin IVA', key: 'base', width: 15 },
      { header: '%', key: 'porcentaje', width: 7 },
      { header: 'Comisión', key: 'monto', width: 15 },
    ];
    detalle.addRows(r.filas.map((x) => ({ ...x, tipo: x.tipo === 'colocacion' ? 'Por colocar' : 'Por cobrar' })));
    return Buffer.from(await libro.xlsx.writeBuffer());
  }
}

