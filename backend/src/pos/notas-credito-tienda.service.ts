import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Usuario } from '../usuarios/usuario.entity.js';
import { Rol } from '../common/enums/rol.enum.js';
import { redondear } from '../common/utils/dinero.util.js';
import { hoyISO } from '../common/utils/fecha.util.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { TipoMovimientoInventario } from '../common/enums/tipo-movimiento-inventario.enum.js';
import { CUENTA, ContabilidadService } from '../contabilidad/contabilidad.service.js';
import { LibroTiendaService } from './libro-tienda/libro-tienda.service.js';
import { CUENTA_TIENDA } from './libro-tienda/cuentas-tienda.js';
import { PosNotaCredito, PosNotaCreditoLinea } from './notas-credito-tienda.entities.js';

const REFERENCIA = 'pos_nota_credito';

export interface LineaNotaDto {
  varianteId: string;
  cantidad: number;
}

@Injectable()
export class NotasCreditoTiendaService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly inventario: InventarioService,
    private readonly contabilidad: ContabilidadService,
    private readonly libro: LibroTiendaService,
  ) {}

  // Solo la tienda propia (el encargado) o administración.
  async exigirTienda(usuario: { id: string; rol: string }, ubicacionId: string): Promise<void> {
    if (usuario.rol !== Rol.ENCARGADO_TIENDA) return;
    const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
    if (!u?.ubicacionId || u.ubicacionId !== ubicacionId) throw new ForbiddenException('Esa no es la tienda asignada a su cuenta.');
  }

  // Tiquete de la caja por su número (T01-000123 o 123), con lo que ya se devolvió de cada línea.
  async buscarTiquete(usuario: { id: string; rol: string }, ubicacionId: string, texto: string) {
    await this.exigirTienda(usuario, ubicacionId);
    const m = /(\d{1,6})$/.exec(String(texto ?? '').trim());
    if (!m) throw new BadRequestException('Escriba el número del tiquete (por ejemplo T01-000123).');
    const numero = Number(m[1]);
    const v = await this.dataSource.query(
      `SELECT v.id, v.numero, u.codigo AS "tiendaCodigo", v.total::float8 AS total, v.fecha FROM pos_ventas v JOIN ubicaciones u ON u.id = v.ubicacion_id
       WHERE v.ubicacion_id = $1 AND v.numero = $2 AND v.estado = 'vigente' AND NOT v.es_prueba`,
      [ubicacionId, numero],
    );
    if (!v.length) throw new NotFoundException(`No hay un tiquete vigente con el número ${numero} en esta tienda.`);
    const venta = v[0];
    const lineas = await this.dataSource.query(
      `SELECT l.variante_id AS "varianteId", l.codigo, l.color, l.cantidad::int AS cantidad, l.precio_unitario::float8 AS "precioUnitario", l.costo_unitario::float8 AS "costoUnitario"
       FROM pos_venta_lineas l WHERE l.venta_id = $1 ORDER BY l.codigo, l.color`,
      [venta.id],
    );
    const devueltas: Array<{ variante_id: string; n: number }> = await this.dataSource.query(
      `SELECT l.variante_id, SUM(l.cantidad)::int AS n FROM pos_nota_credito_lineas l JOIN pos_notas_credito n ON n.id = l.nota_id WHERE n.venta_id = $1 GROUP BY 1`,
      [venta.id],
    );
    const porVariante = new Map(devueltas.map((d) => [d.variante_id, d.n]));
    return {
      id: venta.id,
      numeroTexto: `${venta.tiendaCodigo}-${String(venta.numero).padStart(6, '0')}`,
      fecha: venta.fecha,
      total: venta.total,
      lineas: (lineas as Array<{ varianteId: string; cantidad: number; codigo: string; color: string; precioUnitario: number; costoUnitario: number | null }>).map((l) => ({ ...l, devuelto: porVariante.get(l.varianteId) ?? 0, disponible: l.cantidad - (porVariante.get(l.varianteId) ?? 0) })),
    };
  }

  // Crea la nota de crédito: devuelve pares al inventario, deja el saldo a favor y lo asienta (ingreso revertido, saldo por aplicar).
  async crear(usuario: { id: string; rol: string }, dto: { ubicacionId: string; numeroTiquete: string; motivo: string; lineas: LineaNotaDto[] }) {
    await this.exigirTienda(usuario, dto.ubicacionId);
    if (dto.motivo.trim().length < 5) throw new BadRequestException('Escriba el motivo de la devolución.');
    const utiles = dto.lineas.filter((l) => l.cantidad > 0);
    if (!utiles.length) throw new BadRequestException('Indique cuántos pares devuelve.');
    const tiquete = await this.buscarTiquete(usuario, dto.ubicacionId, dto.numeroTiquete);
    return this.dataSource.transaction(async (manager) => {
      const lineas: Array<{ varianteId: string; codigo: string; color: string; cantidad: number; precio: number; costo: number }> = [];
      for (const l of utiles) {
        const d = tiquete.lineas.find((x) => x.varianteId === l.varianteId);
        if (!d) throw new BadRequestException('Uno de los productos no está en el tiquete.');
        if (!Number.isInteger(l.cantidad) || l.cantidad > d.disponible) throw new BadRequestException(`${d.codigo} ${d.color}: solo quedan ${d.disponible} par(es) por devolver.`);
        lineas.push({ varianteId: l.varianteId, codigo: d.codigo, color: d.color, cantidad: l.cantidad, precio: d.precioUnitario, costo: Number(d.costoUnitario ?? 0) });
      }
      const total = redondear(lineas.reduce((a, x) => a + x.precio * x.cantidad, 0));
      const costo = redondear(lineas.reduce((a, x) => a + x.costo * x.cantidad, 0));
      const { n } = (await manager.query(`SELECT COALESCE(MAX(numero), 0)::int + 1 AS n FROM pos_notas_credito WHERE ubicacion_id = $1`, [dto.ubicacionId]))[0];
      const codigoTienda = tiquete.numeroTexto.slice(0, tiquete.numeroTexto.lastIndexOf('-')); // el código de la tienda puede tener de 2 a 6 caracteres
      const nota = manager.create(PosNotaCredito, {
        ubicacionId: dto.ubicacionId,
        numero: n,
        codigo: `NC-${codigoTienda}-${String(n).padStart(6, '0')}`,
        ventaId: tiquete.id,
        numeroTiquete: tiquete.numeroTexto,
        fecha: hoyISO(),
        total: total.toFixed(2),
        saldo: total.toFixed(2),
        motivo: dto.motivo.trim().slice(0, 200),
        creadaPorId: usuario.id,
        lineas: lineas.map((x) => manager.create(PosNotaCreditoLinea, { varianteId: x.varianteId, codigo: x.codigo, color: x.color, cantidad: x.cantidad, precioUnitario: x.precio.toFixed(2), subtotal: redondear(x.precio * x.cantidad).toFixed(2), costoUnitario: x.costo ? x.costo.toFixed(2) : null })),
      });
      const guardada = await manager.save(PosNotaCredito, nota);
      // El pares vuelve a la tienda (kardex, como una devolución).
      for (const x of lineas) {
        await this.inventario.registrarMovimientoEnTransaccion(manager, {
          ubicacionId: dto.ubicacionId,
          varianteId: x.varianteId,
          tipo: TipoMovimientoInventario.DEVOLUCION_POS,
          cantidad: x.cantidad,
          referenciaTipo: REFERENCIA,
          referenciaId: guardada.id,
          creadoPorId: usuario.id,
        });
      }
      // Asiento: se revierte el ingreso y queda un saldo a favor del cliente (en la tienda y en la empresa).
      const asiento = await this.libro.asentarEnTransaccion(manager, {
        ubicacionId: dto.ubicacionId,
        fecha: hoyISO(),
        descripcion: `Nota de crédito ${guardada.codigo} de ${tiquete.numeroTexto}`,
        origenTipo: REFERENCIA,
        origenId: guardada.id,
        usuarioId: usuario.id,
        lineas: [
          { cuenta: CUENTA_TIENDA.VENTAS, debe: total },
          { cuenta: CUENTA_TIENDA.SALDOS_CLIENTES, haber: total },
        ],
      });
      if (costo > 0) {
        await this.contabilidad.registrarAsientoEnTransaccion(manager, {
          fecha: hoyISO(),
          descripcion: `Costo de devolución ${guardada.codigo}`.slice(0, 255),
          origenTipo: REFERENCIA,
          origenId: guardada.id,
          lineas: [
            { codigoCuenta: CUENTA.INVENTARIO_TIENDAS, debe: costo },
            { codigoCuenta: CUENTA.COSTO_VENTAS, haber: costo },
          ],
        });
      }
      await manager.update(PosNotaCredito, guardada.id, { asientoId: asiento.id });
      return { id: guardada.id, codigo: guardada.codigo, total, saldo: total, numeroTiquete: tiquete.numeroTexto };
    });
  }

  // Notas de crédito de la tienda: las que tienen saldo (para pagar) y las recientes.
  async listar(usuario: { id: string; rol: string }, ubicacionId: string) {
    await this.exigirTienda(usuario, ubicacionId);
    return this.dataSource.query(
      `SELECT n.id, n.codigo, n.numero_tiquete AS "numeroTiquete", n.fecha, n.total::float8 AS total, n.saldo::float8 AS saldo, n.motivo,
              (SELECT json_agg(json_build_object('codigo', l.codigo, 'color', l.color, 'cantidad', l.cantidad, 'precioUnitario', l."precioUnitario"::float8, 'subtotal', l.subtotal::float8) ORDER BY l.codigo)
                 FROM pos_nota_credito_lineas l WHERE l.nota_id = n.id) AS lineas
       FROM pos_notas_credito n WHERE n.ubicacion_id = $1 ORDER BY n.numero DESC LIMIT 200`,
      [ubicacionId],
    );
  }

  // Al cobrar con nota de crédito: descuenta su saldo. Devuelve alertas (sin saldo, nota inexistente) sin rechazar la venta.
  async aplicarEnVenta(manager: EntityManager, ubicacionId: string, pagos: Array<{ medio: string; monto: number; referencia?: string }>): Promise<string[]> {
    const alertas: string[] = [];
    for (const p of pagos.filter((x) => x.medio === 'nota_credito')) {
      const codigo = String(p.referencia ?? '').trim().toUpperCase();
      const nota = await manager.findOne(PosNotaCredito, { where: { ubicacionId, codigo } });
      if (!nota) { alertas.push(`nota de crédito ${codigo || '(sin código)'} no encontrada`); continue; }
      const saldo = Number(nota.saldo);
      const aplicar = Math.min(saldo, redondear(p.monto));
      if (aplicar < redondear(p.monto)) alertas.push(`nota de crédito ${codigo} sin saldo suficiente (saldo ₡${saldo})`);
      await manager.update(PosNotaCredito, nota.id, { saldo: redondear(saldo - aplicar).toFixed(2) });
    }
    return alertas;
  }
}
