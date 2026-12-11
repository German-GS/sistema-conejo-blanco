import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { avisosDeSinpe, avisosDeTarjeta } from './vigilancia-tienda.util.js';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { PosVenta, ESTADO_POS_VENTA } from './pos-venta.entity.js';
import { PosVentaLinea } from './pos-venta-linea.entity.js';
import { PosPago } from './pos-pago.entity.js';
import { PosCaja } from './pos-caja.entity.js';
import { PosConfiguracion } from './pos-configuracion.entity.js';
import type { ActualizarPosConfigDto, CorregirFormaPagoDto, PosCajaDto, PosVentaDto, SincronizarPosDto } from './dto/pos.dto.js';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';
import { TipoUbicacion } from '../common/enums/tipo-ubicacion.enum.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { StockUbicacion } from '../inventario/stock-ubicacion.entity.js';
import { Rol } from '../common/enums/rol.enum.js';
import { VarianteProducto } from '../catalogo/variante-producto.entity.js';
import { CuentaBancaria } from '../pagos/cuenta-bancaria.entity.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { TipoMovimientoInventario } from '../common/enums/tipo-movimiento-inventario.enum.js';
import { CUENTA, ContabilidadService } from '../contabilidad/contabilidad.service.js';
import { ConfiguracionService } from '../configuracion/configuracion.service.js';
import { OrdenesTiendaService, type ResultadoOrdenSync } from './ordenes-tienda.service.js';
import { AjustesTiendaService } from './ajustes-tienda.service.js';
import { EntradasFacturaService } from './entradas-factura.service.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { PerfilesTiendaService } from './perfiles-tienda.service.js';
import { EspejoPruebaService } from './espejo-prueba.service.js';
import { ClientesService } from '../clientes/clientes.service.js';
import { NotasCreditoTiendaService } from './notas-credito-tienda.service.js';
import type { RegistrarClientePosDto, RegistrarProveedorPosDto } from './dto/pos.dto.js';
import { ProveedoresService } from '../proveedores/proveedores.service.js';
import { LibroTiendaService } from './libro-tienda/libro-tienda.service.js';
import { CUENTA_TIENDA, type LineaTienda } from './libro-tienda/cuentas-tienda.js';
import { ActividadTiendaService } from '../actividad-tienda/actividad-tienda.service.js';
import { redondear } from '../common/utils/dinero.util.js';
import { Cliente } from '../clientes/cliente.entity.js';
import { prefijosReservados } from '../catalogo/prefijos-fabrica.js';
import { PROMO_MINIMO_PARES, type ListaPrecio, type PreciosVariante, pisoRebajo, precioDeLista } from './precios-pos.js';
import { hoyISO } from '../common/utils/fecha.util.js';
import { aplicarCambiosFormaPago } from './forma-pago.util.js';
import { TiendaAsiento } from './libro-tienda/libro-tienda.entities.js';
import { AsientoContable } from '../contabilidad/asiento-contable.entity.js';

const REFERENCIA = 'pos_venta';
const ZONA = 'America/Costa_Rica';
const fechaCR = (d: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export const numeroTexto = (codigoTienda: string, numero: number): string => `${codigoTienda}-${String(numero).padStart(6, '0')}`;

// Los precios de lista de una variante como números, para las reglas de precio (ver precios-pos.ts).
const aPrecios = (v: VarianteProducto): PreciosVariante => ({
  precioTienda: v.precioTienda === null ? null : Number(v.precioTienda),
  precioTienda2: v.precioTienda2 === null ? null : Number(v.precioTienda2),
  precioTienda3: v.precioTienda3 === null ? null : Number(v.precioTienda3),
  aplicaPromo: v.aplicaPromo,
  aplicaMayorista: v.aplicaMayorista,
  promoMinimo: v.promoMinimo,
});

export interface ResultadoVentaSync {
  id: string;
  estado: 'ok' | 'duplicada' | 'error';
  numero?: number;
  mensaje?: string;
}


// Billetes y monedas de colones (el conteo al cerrar la caja se hace con estos valores).
export const DENOMINACIONES_CRC = [50000, 20000, 10000, 5000, 2000, 1000, 500, 100, 50, 25, 10, 5];
@Injectable()
export class PosService {
  private readonly logger = new Logger(PosService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly inventario: InventarioService,
    private readonly contabilidad: ContabilidadService,
    private readonly configuracion: ConfiguracionService,
    private readonly ordenes: OrdenesTiendaService,
    private readonly ajustes: AjustesTiendaService,
    private readonly entradasFactura: EntradasFacturaService,
    private readonly perfiles: PerfilesTiendaService,
    private readonly espejo: EspejoPruebaService,
    private readonly actividad: ActividadTiendaService,
    private readonly libro: LibroTiendaService,
    private readonly clientes: ClientesService,
    private readonly proveedores: ProveedoresService,
    private readonly notasCredito: NotasCreditoTiendaService,
    @InjectRepository(PosVenta) private readonly ventaRepo: Repository<PosVenta>,
    @InjectRepository(PosCaja) private readonly cajaRepo: Repository<PosCaja>,
    @InjectRepository(PosConfiguracion) private readonly configRepo: Repository<PosConfiguracion>,
    @InjectRepository(Ubicacion) private readonly ubicacionRepo: Repository<Ubicacion>,
    @InjectRepository(Usuario) private readonly usuarioRepo: Repository<Usuario>,
  ) {}

  // ------------------------------------------------------------------ Terminal

  // El encargado de tienda solo opera la tienda que tiene asignada; la gerencia y el sistema pueden operar cualquiera.
  private async exigirTiendaPropia(usuario: { id: string; rol: string }, ubicacionId: string): Promise<void> {
    if (usuario.rol !== Rol.ENCARGADO_TIENDA) return;
    const u = await this.usuarioRepo.findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
    if (!u?.ubicacionId || u.ubicacionId !== ubicacionId) throw new ForbiddenException('Esa no es la tienda asignada a su cuenta.');
  }

  async tiendas(usuario: { id: string; rol: string }) {
    const todas = await this.ubicacionRepo.find({ where: { tipo: TipoUbicacion.TIENDA, activa: true }, order: { nombre: 'ASC' }, select: { id: true, nombre: true, codigo: true } });
    if (usuario.rol !== Rol.ENCARGADO_TIENDA) return todas;
    const u = await this.usuarioRepo.findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
    return todas.filter((t) => t.id === u?.ubicacionId);
  }

  // Proveedores de la tienda: solo los que registró esa tienda.
  async proveedoresTienda(usuario: { id: string; rol: string }, ubicacionId: string) {
    await this.exigirTiendaPropia(usuario, ubicacionId);
    return this.proveedores.listar({ ubicacionId });
  }

  async registrarProveedorTienda(usuario: { id: string; rol: string }, dto: RegistrarProveedorPosDto) {
    await this.exigirTiendaPropia(usuario, dto.ubicacionId);
    const p = await this.proveedores.crear(dto, dto.ubicacionId);
    return { id: p.id, nombre: p.nombre, cedula: p.cedula, condicionesPago: p.condicionesPago };
  }

  // Alta de un cliente desde la caja. Si la cédula ya existe, se pide buscarlo en vez de duplicarlo.
  async registrarCliente(dto: RegistrarClientePosDto) {
    const cedula = dto.cedula.trim();
    if (await this.dataSource.query('SELECT 1 FROM clientes WHERE cedula = $1 LIMIT 1', [cedula]).then((r: unknown[]) => r.length > 0)) {
      throw new BadRequestException('Ya hay un cliente con esa cédula: búsquelo en la lista en vez de registrarlo otra vez.');
    }
    const c = await this.clientes.crear({
      nombre: dto.nombre.trim(),
      tipoIdentificacion: dto.tipoIdentificacion as never,
      cedula,
      telefono: dto.telefono.trim(),
      email: dto.email.trim(),
      origen: 'tienda',
    });
    if (dto.esMayorista) await this.dataSource.query('UPDATE clientes SET es_mayorista = true WHERE id = $1', [c.id]);
    return { id: c.id, nombre: c.nombre, cedula: c.cedula, esMayorista: Boolean(dto.esMayorista) };
  }

  private async tiendaOFallar(id: string): Promise<Ubicacion> {
    const u = await this.ubicacionRepo.findOneBy({ id });
    if (!u || u.tipo !== TipoUbicacion.TIENDA || !u.activa) throw new BadRequestException('Esa ubicación no es una tienda activa.');
    return u;
  }

  // Todo lo que la terminal necesita para trabajar sin internet: productos (los que no tienen precio de tienda solo se pueden pedir, no vender), existencias y datos del tiquete.
  // Libro diario de la caja abierta en la tienda: su fondo, sus ventas en efectivo y medios, lo que debe haber en la gaveta,
  // y los asientos que salen de sus ventas. Solo lo de la caja abierta: los cierres anteriores no aparecen aquí.
  async libroDiarioTienda(usuario: { id: string; rol: string }, ubicacionId: string) {
    await this.exigirTiendaPropia(usuario, ubicacionId);
    await this.tiendaOFallar(ubicacionId);
    const [caja] = await this.dataSource.query(
      `SELECT c.id, c.abierta_en::text AS "abiertaEn", c.cajero_id AS "cajeroId", us.nombre AS cajero, c.fondo_inicial::float8 AS "fondoInicial"
       FROM pos_cajas c LEFT JOIN usuarios us ON us.id = c.cajero_id
       WHERE c.ubicacion_id = $1 AND c.cerrada_en IS NULL ORDER BY c.abierta_en DESC LIMIT 1`,
      [ubicacionId],
    );
    if (!caja) return { caja: null, medios: [], gastos: 0, depositos: 0, esperado: 0, asientos: [] };
    const medios: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT p.medio, SUM(p.monto)::float8 AS monto FROM pos_pagos p JOIN pos_ventas v ON v.id = p.venta_id
       WHERE v.caja_id = $1 AND v.estado = 'vigente' GROUP BY p.medio ORDER BY p.medio`,
      [caja.id],
    );
    const efectivo = Number(medios.find((m) => m.medio === 'efectivo')?.monto ?? 0);
    const [{ gastos, depositos }] = await this.dataSource.query(
      `SELECT (SELECT COALESCE(SUM(monto), 0)::float8 FROM pos_gastos WHERE caja_id = $1 AND estado IN ('pendiente', 'aprobado')) AS gastos,
              (SELECT COALESCE(SUM(monto), 0)::float8 FROM pos_depositos WHERE caja_id = $1) AS depositos`,
      [caja.id],
    );
    const esperado = redondear(Number(caja.fondoInicial) + efectivo - Number(gastos) - Number(depositos));
    const asientos: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT a.id, a.numero, a.fecha::text AS fecha, a.descripcion, a.origen_tipo AS "origenTipo"
       FROM asientos_contables a
       WHERE a.origen_tipo = 'pos_venta' AND a.origen_id IN (SELECT id FROM pos_ventas WHERE caja_id = $1)
          OR (a.origen_tipo = 'reversa' AND a.origen_id IN (SELECT o.id FROM asientos_contables o WHERE o.origen_tipo = 'pos_venta' AND o.origen_id IN (SELECT id FROM pos_ventas WHERE caja_id = $1)))
       ORDER BY a.numero`,
      [caja.id],
    );
    const ids = asientos.map((a) => a.id);
    const lineas: Array<Record<string, unknown>> = ids.length
      ? await this.dataSource.query(
          `SELECT l.asiento_id AS "asientoId", cu.codigo, cu.nombre, l.debe::float8 AS debe, l.haber::float8 AS haber
           FROM lineas_asiento l JOIN cuentas_contables cu ON cu.id = l.cuenta_id WHERE l.asiento_id = ANY($1::uuid[]) ORDER BY l.asiento_id, cu.codigo`,
          [ids],
        )
      : [];
    return {
      caja: { id: caja.id, abiertaEn: caja.abiertaEn, cajero: caja.cajero, fondoInicial: Number(caja.fondoInicial) },
      medios,
      gastos: Number(gastos),
      depositos: Number(depositos),
      esperado,
      asientos: asientos.map((a) => ({ ...a, lineas: lineas.filter((l) => l.asientoId === a.id).map(({ asientoId: _ignorado, ...l }) => l) })),
    };
  }

  // Ventas de un día de la tienda (todas las cajas), con sus líneas y pagos, en la forma que usa la caja.
  // Sirve para que la lista del día de una computadora incluya lo vendido en otra caja o en otra computadora.
  async ventasTiendaDia(usuario: { id: string; rol: string }, ubicacionId: string, fecha?: string) {
    await this.exigirTiendaPropia(usuario, ubicacionId);
    await this.tiendaOFallar(ubicacionId);
    const modoPrueba = (await this.obtenerConfig()).modoPrueba;
    const dia = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : fechaCR(new Date());
    const ventas: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT v.id, v.numero, u.codigo AS "tiendaCodigo", v.ubicacion_id AS "ubicacionId", v.fecha, v.caja_id AS "cajaId", v.cajero_id AS "cajeroId", us.nombre AS cajero,
              v.cliente_nombre AS "clienteNombre", v.cliente_cedula AS "clienteCedula", v.es_prueba AS "esPrueba", v.estado,
              v.subtotal::float8 AS subtotal, v.redondeo::float8 AS redondeo, v.total::float8 AS total
       FROM pos_ventas v JOIN ubicaciones u ON u.id = v.ubicacion_id JOIN usuarios us ON us.id = v.cajero_id
       WHERE v.ubicacion_id = $1 AND to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') = $2 AND ($3::boolean OR NOT v.es_prueba)
       ORDER BY v.numero`,
      [ubicacionId, dia, modoPrueba],
    );
    const ids = ventas.map((v) => v.id);
    if (!ids.length) return [];
    const lineas: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT l.venta_id AS "ventaId", l.variante_id AS "varianteId", l.codigo, l.descripcion AS nombre, l.color, l.cantidad::int AS cantidad,
              l.precio_unitario::float8 AS "precioUnitario", l.descuento::float8 AS descuento, l.subtotal::float8 AS subtotal, l.lista
       FROM pos_venta_lineas l WHERE l.venta_id = ANY($1::uuid[]) ORDER BY l.id`,
      [ids],
    );
    const pagos: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT p.venta_id AS "ventaId", p.medio, p.monto::float8 AS monto, p.referencia, p.recibido::float8 AS recibido
       FROM pos_pagos p WHERE p.venta_id = ANY($1::uuid[]) ORDER BY p.id`,
      [ids],
    );
    return ventas.map((v) => ({
      id: v.id,
      numero: v.numero,
      tiendaCodigo: v.tiendaCodigo,
      ubicacionId: v.ubicacionId,
      fecha: new Date(v.fecha as string).toISOString(),
      cajaId: v.cajaId,
      cajeroId: v.cajeroId,
      cajero: v.cajero,
      clienteNombre: v.clienteNombre ?? null,
      clienteCedula: v.clienteCedula ?? null,
      esPrueba: Boolean(v.esPrueba),
      anulada: v.estado !== ESTADO_POS_VENTA.VIGENTE,
      subtotal: v.subtotal,
      redondeo: v.redondeo,
      total: v.total,
      lineas: lineas.filter((l) => l.ventaId === v.id).map(({ ventaId: _ignorada, ...l }) => l),
      pagos: pagos.filter((p) => p.ventaId === v.id).map(({ ventaId: _ignorada, ...p }) => p),
    }));
  }

  // `cajaDePrueba`: la terminal tiene abierta una caja de prueba (solo vale para el administrador del sistema). Esa terminal ve la copia de
  // prueba aunque el modo de prueba general esté apagado; las demás cajas siguen viendo y vendiendo lo real.
  async catalogo(usuario: { id: string; rol: string }, ubicacionId: string, cajaDePrueba = false) {
    await this.exigirTiendaPropia(usuario, ubicacionId);
    const tienda = await this.tiendaOFallar(ubicacionId);
    const modoPrueba = (await this.obtenerConfig()).modoPrueba || (cajaDePrueba && usuario.rol === Rol.SISTEMA);
    // Con el modo de prueba encendido la caja muestra solo la copia de prueba: si esta tienda aún no la tiene, se crea ahora.
    if (modoPrueba) await this.espejo.asegurarDeTienda(ubicacionId, usuario.id);
    const [variantes, ultimo, clientes, cfg, ultimaOrden, recientes] = await Promise.all([
      this.dataSource.query(
        `SELECT v.id AS "varianteId", p.id AS "productoId", p.codigo, p.nombre, v.color, v.precio_tienda::float8 AS precio, v.precio_tienda_2::float8 AS precio2, v.precio_tienda_3::float8 AS precio3,
                v.aplica_promo AS "aplicaPromo", v.aplica_mayorista AS "aplicaMayorista", v.promo_minimo AS "promoMinimo", v.unidad_venta AS unidad, COALESCE(v.codigo_barras, ov.codigo_barras) AS "codigoBarras",
                p.descripcion, (SELECT f.url FROM producto_fotos f WHERE f.producto_id = p.id ORDER BY f.creado_en LIMIT 1) AS foto,
                p.es_prueba AS prueba, (p.ubicacion_exclusiva_id IS NOT NULL) AS exclusivo, v.rebajo_max_pct AS "rebajoMaxPct", CEIL(COALESCE(s.costo_promedio, v.costo, 0))::float8 AS piso, COALESCE(s.cantidad, 0)::int AS stock, COALESCE(s.stock_minimo, 0)::int AS minimo,
                COALESCE((SELECT SUM(sb.cantidad) FROM stock_ubicaciones sb JOIN ubicaciones ub ON ub.id = sb.ubicacion_id WHERE sb.variante_id = v.id AND ub.tipo = 'bodega_distribucion' AND ub.activa), 0)::int AS bodega
         FROM variantes_producto v JOIN productos p ON p.id = v.producto_id
         LEFT JOIN variantes_producto ov ON ov.id = v.copia_de_id
         LEFT JOIN stock_ubicaciones s ON s.variante_id = v.id AND s.ubicacion_id = $1
         WHERE v.activo AND p.activo AND (NOT p.es_prueba OR $2::boolean) AND (p.ubicacion_exclusiva_id IS NULL OR p.ubicacion_exclusiva_id = $1)
           AND ($2::boolean = false OR p.es_prueba)
         ORDER BY p.codigo, v.color`,
        [ubicacionId, modoPrueba],
      ),
      this.dataSource.query('SELECT COALESCE(MAX(numero), 0)::int AS n FROM pos_ventas WHERE ubicacion_id = $1', [ubicacionId]),
      // Clientes activos para elegir en la caja (sin correo ni teléfono: la caja solo necesita nombre y cédula).
      this.dataSource.query('SELECT id, nombre, cedula, es_mayorista AS "esMayorista" FROM clientes WHERE activo AND origen = \'tienda\' ORDER BY nombre'),
      this.obtenerConfig(),
      this.dataSource.query('SELECT COALESCE(MAX(numero), 0)::int AS n FROM pos_ordenes WHERE ubicacion_id = $1', [ubicacionId]),
      this.ordenes.recientes(ubicacionId),
    ]);
    return {
      generadoEn: new Date().toISOString(),
      tienda: { id: tienda.id, nombre: tienda.nombre, codigo: tienda.codigo },
      modoPrueba,
      redondeo: cfg.redondeoColones || 1,
      encabezado: await this.perfiles.encabezado(tienda.id, cfg.pieTiquete),
      ultimoNumero: ultimo[0].n,
      ultimoNumeroOrden: ultimaOrden[0].n,
      ordenesRecientes: recientes,
      promoMinimoPares: PROMO_MINIMO_PARES,
      prefijosFabrica: await prefijosReservados((sql) => this.dataSource.query(sql)),
      clientes,
      // Notas de crédito de la tienda con saldo (para cobrarlas también sin internet).
      notasCredito: await this.dataSource.query(`SELECT codigo, saldo::float8 AS saldo FROM pos_notas_credito WHERE ubicacion_id = $1 AND saldo > 0 ORDER BY numero`, [ubicacionId]),
      // Proveedores de esta tienda (para escogerlos en un gasto, también sin internet).
      proveedores: await this.dataSource.query(`SELECT id, nombre, cedula, condiciones_pago AS "condicionesPago" FROM proveedores WHERE activo AND ubicacion_id = $1 ORDER BY nombre`, [ubicacionId]),
      // Cuentas bancarias a donde se pueden llevar los depósitos (la caja general no cuenta).
      bancos: await this.dataSource.query(`SELECT id, nombre FROM cuentas_bancarias WHERE activa AND NOT es_caja ORDER BY nombre`),
      variantes,
    };
  }

  private async obtenerConfig(): Promise<PosConfiguracion> {
    const existente = await this.configRepo.findOneBy({ id: 'general' });
    if (existente) return existente;
    return this.configRepo.save(this.configRepo.create({ id: 'general', pieTiquete: '¡Gracias por su compra!' }));
  }

  // Recibe lo que la terminal guardó (con o sin internet). Es seguro reenviar: lo ya recibido se reconoce por su id.
  async sincronizar(usuario: { id: string; rol: string; permisos?: Set<Permiso> }, dto: SincronizarPosDto) {
    await this.exigirTiendaPropia(usuario, dto.ubicacionId);
    const tienda = await this.tiendaOFallar(dto.ubicacionId);
    const cfg = await this.obtenerConfig();
    const resultados: ResultadoVentaSync[] = [];
    const resultadosCajas: Array<{ id: string; estado: 'ok' | 'error'; mensaje?: string }> = [];
    const resultadosOrdenes: ResultadoOrdenSync[] = [];

    // 1. Aperturas de caja (las ventas se enlazan a su turno).
    for (const c of dto.cajas) {
      try {
        await this.guardarApertura(tienda, usuario.id, c, usuario.rol === Rol.SISTEMA || cfg.modoPrueba);
      } catch (err) {
        resultadosCajas.push({ id: c.id, estado: 'error', mensaje: err instanceof Error ? err.message : 'No se pudo guardar la caja.' });
      }
    }
    // 2. Ventas, en el orden en que se cobraron.
    for (const v of [...dto.ventas].sort((a, b) => a.numero - b.numero)) {
      try {
        resultados.push(await this.dataSource.transaction((manager) => this.guardarVenta(manager, tienda, usuario.id, v, cfg)));
      } catch (err) {
        const mensaje = err instanceof Error ? err.message : 'No se pudo guardar la venta.';
        this.logger.warn(`Venta POS ${v.id} rechazada: ${mensaje}`);
        resultados.push({ id: v.id, estado: 'error', mensaje });
      }
    }
    // 2b. Pedidos de reposición hechos en la terminal.
    for (const o of [...(dto.ordenes ?? [])].sort((a, b) => a.numero - b.numero)) {
      try {
        resultadosOrdenes.push(await this.ordenes.guardar(tienda, usuario.id, o));
      } catch (err) {
        resultadosOrdenes.push({ id: o.id, estado: 'error', mensaje: err instanceof Error ? err.message : 'No se pudo guardar el pedido.' });
      }
    }
    // 2c. Mercadería que la tienda aceptó sin internet.
    const resultadosRecepciones = [];
    for (const r of dto.recepciones ?? []) resultadosRecepciones.push(await this.ordenes.recibirDesdeTerminal(usuario, tienda.id, r));
    // 2d. Ajustes de inventario y entradas por factura de compra hechos en la tienda (solo con el permiso de inventario).
    const resultadosAjustes = [];
    for (const a of dto.ajustes ?? []) resultadosAjustes.push(await this.ajustes.guardar(tienda, usuario.id, a, EntradasFacturaService.puedeCambiarInventario(usuario)));
    const resultadosEntradas = [];
    for (const e of dto.entradas ?? []) resultadosEntradas.push(await this.entradasFactura.guardar(tienda, usuario, e));
    // 2e. Registro de actividad de la caja (con la hora en que de verdad ocurrió cada cosa).
    if (dto.actividad?.length) await this.actividad.guardarDeTerminal(tienda.id, usuario.id, dto.actividad).catch((err) => this.logger.error(`No se pudo guardar la actividad de la caja: ${err instanceof Error ? err.message : err}`));
    // Lo que el servidor no pudo aceptar queda anotado para que la administración lo vea en el panel.
    const rechazos = [
      ...resultados.filter((r) => r.estado === 'error').map((r) => `venta ${r.id.slice(0, 8)}: ${r.mensaje}`),
      ...resultadosOrdenes.filter((r) => r.estado === 'error').map((r) => `pedido ${r.id.slice(0, 8)}: ${r.mensaje}`),
      ...resultadosRecepciones.filter((r) => r.estado === 'error').map((r) => `recepción ${r.ordenId.slice(0, 8)}: ${r.mensaje}`),
      ...resultadosAjustes.filter((r) => r.estado === 'error').map((r) => `conteo ${r.id.slice(0, 8)}: ${r.mensaje}`),
      ...resultadosEntradas.filter((r) => r.estado === 'error').map((r) => `entrada por factura ${r.id.slice(0, 8)}: ${r.mensaje}`),
    ];
    for (const texto of rechazos) await this.actividad.registrarPanel({ ubicacionId: tienda.id, usuarioId: usuario.id, tipo: 'sincronizacion_rechazada', detalle: `El servidor no aceptó: ${texto}` });
    // 3. Cierres de caja (ya con todas las ventas del turno).
    for (const c of dto.cajas) {
      if (resultadosCajas.some((r) => r.id === c.id)) continue;
      try {
        await this.guardarCierre(c);
        resultadosCajas.push({ id: c.id, estado: 'ok' });
      } catch (err) {
        resultadosCajas.push({ id: c.id, estado: 'error', mensaje: err instanceof Error ? err.message : 'No se pudo cerrar la caja.' });
      }
    }

    const [stock, ultimo] = await Promise.all([
      this.dataSource.query('SELECT variante_id AS "varianteId", cantidad::int AS stock, stock_minimo::int AS minimo FROM stock_ubicaciones WHERE ubicacion_id = $1', [tienda.id]),
      this.dataSource.query('SELECT COALESCE(MAX(numero), 0)::int AS n FROM pos_ventas WHERE ubicacion_id = $1', [tienda.id]),
    ]);
    const [ultimaOrden, recientes] = await Promise.all([
      this.dataSource.query('SELECT COALESCE(MAX(numero), 0)::int AS n FROM pos_ordenes WHERE ubicacion_id = $1', [tienda.id]),
      this.ordenes.recientes(tienda.id),
    ]);
    return { ventas: resultados, cajas: resultadosCajas, ordenes: resultadosOrdenes, recepciones: resultadosRecepciones, ajustes: resultadosAjustes, entradas: resultadosEntradas, ordenesRecientes: recientes, ultimoNumeroOrden: ultimaOrden[0].n, stock, ultimoNumero: ultimo[0].n, sincronizadoEn: new Date().toISOString() };
  }

  private async guardarApertura(tienda: Ubicacion, usuarioId: string, c: PosCajaDto, puedePrueba: boolean): Promise<void> {
    const existente = await this.cajaRepo.findOneBy({ id: c.id });
    if (existente) return;
    await this.cajaRepo.save(
      this.cajaRepo.create({
        id: c.id,
        ubicacionId: tienda.id,
        cajeroId: await this.cajeroValido(c.cajeroId, usuarioId),
        abiertaEn: new Date(c.abiertaEn),
        fondoInicial: redondear(c.fondoInicial).toFixed(2),
        notas: c.notas ?? null,
        // Caja de prueba: solo la marca quien puede (administrador del sistema) o la terminal con el modo de prueba general encendido.
        esPrueba: Boolean(c.prueba) && puedePrueba,
      }),
    );
  }

  private async guardarCierre(c: PosCajaDto): Promise<void> {
    // Conteo por denominación: solo valores de colones válidos y cantidades enteras; el total es la suma del conteo.
    let desglose: Record<string, number> | null = null;
    let contadoPorDesglose: number | null = null;
    if (c.desgloseContado) {
      desglose = {};
      for (const [valor, cantidad] of Object.entries(c.desgloseContado)) {
        if (!DENOMINACIONES_CRC.includes(Number(valor))) throw new BadRequestException(`«${valor}» no es una denominación válida.`);
        if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > 100000) throw new BadRequestException(`La cantidad de ₡${valor} no es válida.`);
        if (cantidad > 0) desglose[valor] = cantidad;
      }
      contadoPorDesglose = redondear(Object.entries(desglose).reduce((a, [v, n]) => a + Number(v) * n, 0));
    }
    if (!c.cerradaEn) return;
    const caja = await this.cajaRepo.findOneBy({ id: c.id });
    if (!caja) throw new NotFoundException('La caja no existe.');
    if (caja.cerradaEn) return;
    const [{ efectivo }] = await this.dataSource.query(
      `SELECT COALESCE(SUM(p.monto), 0)::float8 AS efectivo FROM pos_pagos p JOIN pos_ventas v ON v.id = p.venta_id
       WHERE v.caja_id = $1 AND v.estado = 'vigente' AND p.medio = 'efectivo'`,
      [c.id],
    );
    // Gastos y depósitos salen de la gaveta: el efectivo esperado los descuenta.
    const movimientos = await this.libro.movimientosDeCaja(this.dataSource.manager, c.id);
    const esperado = redondear(Number(caja.fondoInicial) + Number(efectivo) - movimientos.gastos - movimientos.depositos);
    const contado = redondear(contadoPorDesglose ?? c.efectivoContado ?? esperado);
    // Otros medios: lo que suma el sistema en cada uno y lo que se contó del voucher / SINPE.
    const porMedio: Array<{ medio: string; total: string }> = await this.dataSource.query(
      `SELECT p.medio, COALESCE(SUM(p.monto), 0)::text AS total FROM pos_pagos p JOIN pos_ventas v ON v.id = p.venta_id
       WHERE v.caja_id = $1 AND v.estado = 'vigente' AND p.medio <> 'efectivo' GROUP BY p.medio`,
      [c.id],
    );
    const mediosEsperados: Record<string, number> = { tarjeta: 0, sinpe: 0, transferencia: 0 };
    for (const f of porMedio) mediosEsperados[f.medio] = redondear(Number(f.total));
    let mediosContados: Record<string, number> | null = null;
    if (c.mediosContados) {
      mediosContados = {};
      for (const [medio, monto] of Object.entries(c.mediosContados)) {
        if (!['tarjeta', 'sinpe', 'transferencia'].includes(medio)) throw new BadRequestException(`«${medio}» no es un medio de pago que se cuente aparte.`);
        if (!(Number(monto) >= 0)) throw new BadRequestException(`El monto de ${medio} no es válido.`);
        mediosContados[medio] = redondear(Number(monto));
      }
    }
    const diferencia = redondear(contado - esperado);
    const cierre = new Date(c.cerradaEn);
    const [{ e: ventasPrueba }] = await this.dataSource.query('SELECT EXISTS(SELECT 1 FROM pos_ventas WHERE caja_id = $1 AND es_prueba) AS e', [c.id]);
    const tienePruebas = Boolean(ventasPrueba) || caja.esPrueba;
    await this.dataSource.transaction(async (manager) => {
      await manager.update(PosCaja, c.id, {
        cerradaEn: cierre,
        efectivoEsperado: esperado.toFixed(2),
        efectivoContado: contado.toFixed(2),
        desgloseContado: desglose,
        mediosContados,
        mediosEsperados,
        diferencia: diferencia.toFixed(2),
        notas: c.notas ?? caja.notas,
      });
      // El faltante o sobrante va a los libros, salvo en una caja de prueba.
      if (!tienePruebas) await this.libro.asentarDiferenciaCierre(manager, caja.ubicacionId, c.id, fechaCR(cierre), diferencia);
    });
    // Una caja de prueba no deja nada: al cerrarla se borra con sus ventas.
    if (caja.esPrueba) await this.espejo.eliminarCajaPrueba(c.id);
  }

  private async cajeroValido(cajeroId: string | undefined, porDefecto: string): Promise<string> {
    if (cajeroId && (await this.usuarioRepo.existsBy({ id: cajeroId }))) return cajeroId;
    return porDefecto;
  }

  private cuentaMedio(medio: string, cfg: PosConfiguracion): string | null {
    if (medio === 'tarjeta') return cfg.cuentaTarjetaId;
    if (medio === 'sinpe') return cfg.cuentaSinpeId;
    if (medio === 'transferencia') return cfg.cuentaTransferenciaId;
    return null;
  }

  private async guardarVenta(manager: EntityManager, tienda: Ubicacion, usuarioId: string, v: PosVentaDto, cfg: PosConfiguracion): Promise<ResultadoVentaSync> {
    const ya = await manager.findOne(PosVenta, { where: { id: v.id } });
    if (ya) return { id: v.id, estado: 'duplicada', numero: ya.numero };

    const variantes = await manager.find(VarianteProducto, { where: { id: In(v.lineas.map((l) => l.varianteId)) }, relations: { producto: true } });
    const porId = new Map(variantes.map((x) => [x.id, x]));
    // Productos de prueba: una venta es toda de prueba o toda real (nunca mezcladas).
    const pruebas = variantes.filter((x) => x.producto.esPrueba).length;
    if (pruebas > 0 && pruebas < variantes.length) throw new BadRequestException('No se pueden mezclar productos de prueba con productos reales en el mismo tiquete.');
    const esPrueba = pruebas > 0;
    // Costo de la tienda (promedio de lo recibido a costo especial); sin dato, el costo del producto.
    const costosTienda = new Map((await manager.find(StockUbicacion, { where: { ubicacionId: tienda.id, varianteId: In(v.lineas.map((l) => l.varianteId)) } })).map((s) => [s.varianteId, s.costoPromedio]));
    // Cliente del tiquete (mayorista o no). Si el cliente ya no existe, la venta queda sin cliente.
    const cliente = v.clienteId ? await manager.findOne(Cliente, { where: { id: v.clienteId, origen: 'tienda' } }) : null;
    const clienteMayorista = Boolean(cliente?.esMayorista);
    // La promoción cuenta los pares de un mismo código (todos los colores juntos).
    const paresPorCodigo = new Map<string, number>();
    for (const l of v.lineas) {
      const codigo = porId.get(l.varianteId)?.productoId;
      if (codigo) paresPorCodigo.set(codigo, (paresPorCodigo.get(codigo) ?? 0) + l.cantidad);
    }
    const lineas = v.lineas.map((l) => {
      const variante = porId.get(l.varianteId);
      if (!variante) throw new BadRequestException('Un producto del tiquete ya no existe en el catálogo.');
      const bruto = redondear(l.precioUnitario * l.cantidad);
      const descuento = redondear(Math.min(l.descuento ?? 0, bruto));
      // Lista con que se cobró: la que mandó la terminal (sin dato, la que corresponde al tiquete).
      const lista = (l.lista ?? 'detalle') as ListaPrecio;
      return { l, variante, bruto, descuento, subtotal: redondear(bruto - descuento), costo: costosTienda.get(variante.id) ?? variante.costo, lista };
    });
    // Precios cobrados: nunca por debajo del costo. Un rebajo (solo sobre el precio 1) respeta el máximo del producto y no baja
    // del precio de promoción o mayorista. Las listas 2 y 3 no se rechazan por precio: si no coinciden con lo que el sistema
    // espera (por ejemplo, cambió el precio sin internet) queda alerta para la oficina.
    const rebajas: string[] = [];
    const alertasLista: string[] = [];
    for (const x of lineas) {
      const cobrado = redondear(x.l.precioUnitario);
      const etiqueta = `${x.variante.producto.codigo} ${x.variante.color}`.trim();
      if (x.costo !== null && x.costo !== undefined && cobrado < Math.ceil(Number(x.costo)) - 0.001) {
        throw new BadRequestException(`${etiqueta}: el precio (₡${cobrado}) está por debajo del mínimo permitido. No se puede vender así.`);
      }
      if (x.lista !== 'detalle') {
        const precioLista = precioDeLista(aPrecios(x.variante), x.lista, clienteMayorista);
        const nombreLista = x.lista === 'promo' ? 'promoción (precio 2)' : 'mayorista (precio 3)';
        if (precioLista === null) alertasLista.push(`${etiqueta}: ${nombreLista} sin derecho (producto o cliente)`);
        else if (x.lista === 'promo' && (paresPorCodigo.get(x.variante.productoId) ?? 0) < (x.variante.promoMinimo ?? PROMO_MINIMO_PARES)) alertasLista.push(`${etiqueta}: promoción con menos de ${x.variante.promoMinimo ?? PROMO_MINIMO_PARES} unidades`);
        else if (Math.abs(precioLista - cobrado) > 0.001) alertasLista.push(`${etiqueta}: cobrado ₡${cobrado} y la ${nombreLista} es ₡${precioLista}`);
        continue;
      }
      const tienda = x.variante.precioTienda === null ? null : Number(x.variante.precioTienda);
      if (tienda !== null && cobrado < tienda - 0.001) {
        const exacto = ((tienda - cobrado) / tienda) * 100;
        const pct = Math.round(exacto);
        const maximo = x.variante.rebajoMaxPct ?? 0;
        // Tolerancia de medio punto: el precio se redondea a colones.
        if (exacto > maximo + 0.5) throw new BadRequestException(maximo === 0 ? `${etiqueta}: este producto no tiene rebajo en caja (precio de tienda ₡${tienda}).` : `${etiqueta}: el rebajo máximo para este producto es ${maximo} % (cobrado ${pct} %).`);
        const minimo = pisoRebajo(aPrecios(x.variante), Math.ceil(Number(x.costo ?? 0)));
        if (cobrado < minimo - 0.001) throw new BadRequestException(`${etiqueta}: un rebajo no puede bajar de ₡${minimo} (precio de promoción, mayorista o costo).`);
        if (pct > 20) rebajas.push(`rebaja de ${pct} % en ${etiqueta}`);
      }
    }
    const subtotal = redondear(lineas.reduce((a, x) => a + x.bruto, 0));
    const descuento = redondear(lineas.reduce((a, x) => a + x.descuento, 0));
    const base = redondear(subtotal - descuento);
    const pagado = redondear(v.pagos.reduce((a, p) => a + p.monto, 0));
    // El total se redondea al múltiplo configurado. La terminal ya redondeó con el que tenía guardado (si se cambió hace poco puede diferir):
    // se acepta lo pagado mientras esté dentro de lo que el redondeo permite, y ese es el total del tiquete.
    const paso = cfg.redondeoColones || 1;
    if (Math.abs(pagado - base) > paso / 2 + 0.011) throw new BadRequestException(`Los pagos (${pagado}) no suman el total del tiquete (${base}).`);
    const total = pagado;
    const redondeo = redondear(total - base);

    // Si el número ya lo usa otra venta (por ejemplo, se reinstaló la terminal), se le da el siguiente libre.
    let numero = v.numero;
    if (await manager.exists(PosVenta, { where: { ubicacionId: tienda.id, numero } })) {
      const [{ n }] = await manager.query('SELECT COALESCE(MAX(numero), 0)::int + 1 AS n FROM pos_ventas WHERE ubicacion_id = $1', [tienda.id]);
      numero = n;
    }
    // Control de precios: la terminal cobra con el catálogo que tenía guardado; si el precio no coincide con el actual, queda marcado.
    const alertasNc = await this.notasCredito.aplicarEnVenta(manager, tienda.id, v.pagos);
    const distintos = lineas.filter((x) => x.lista === 'detalle' && (x.variante.precioTienda === null || Math.abs(Number(x.variante.precioTienda) - redondear(x.l.precioUnitario)) > 0.001)).length;
    // Tarjeta sin número de voucher, o con un voucher que ya está en otro tiquete vigente de la tienda: queda marcado para revisar.
    const vouchers = [...new Set(v.pagos.filter((p) => p.medio === 'tarjeta' && p.referencia?.trim()).map((p) => p.referencia!.trim()))];
    const repetidos = new Map<string, string>();
    if (vouchers.length) {
      const filas: Array<{ referencia: string; numero: number }> = await manager.query(
        `SELECT p.referencia, v2.numero FROM pos_pagos p JOIN pos_ventas v2 ON v2.id = p.venta_id
         WHERE p.medio = 'tarjeta' AND p.referencia = ANY($1::text[]) AND v2.ubicacion_id = $2 AND v2.estado = 'vigente' AND NOT v2.es_prueba AND v2.id <> $3
           AND v2.fecha > now() - interval '30 days'`,
        [vouchers, tienda.id, v.id],
      );
      for (const f of filas) repetidos.set(f.referencia, numeroTexto(tienda.codigo, f.numero));
    }
    const alertasTarjeta = avisosDeTarjeta(v.pagos, repetidos);
    // SINPE: sin referencia, con una referencia de otro día (el número trae la fecha del pago) o repetida en otro tiquete vigente.
    const referenciasSinpe = [...new Set(v.pagos.filter((p) => p.medio === 'sinpe' && p.referencia?.trim()).map((p) => p.referencia!.trim()))];
    const repetidosSinpe = new Map<string, string>();
    if (referenciasSinpe.length) {
      const filas: Array<{ referencia: string; numero: number }> = await manager.query(
        `SELECT p.referencia, v2.numero FROM pos_pagos p JOIN pos_ventas v2 ON v2.id = p.venta_id
         WHERE p.medio = 'sinpe' AND p.referencia = ANY($1::text[]) AND v2.ubicacion_id = $2 AND v2.estado = 'vigente' AND NOT v2.es_prueba AND v2.id <> $3
           AND v2.fecha > now() - interval '30 days'`,
        [referenciasSinpe, tienda.id, v.id],
      );
      for (const f of filas) repetidosSinpe.set(f.referencia, numeroTexto(tienda.codigo, f.numero));
    }
    const diaVenta = new Date(v.fecha).toLocaleDateString('en-CA', { timeZone: ZONA });
    const alertasSinpe = avisosDeSinpe(v.pagos, diaVenta, repetidosSinpe);
    const alerta = [distintos ? `${distintos} línea(s) con precio distinto al de tienda actual` : null, ...alertasLista, ...alertasNc, ...alertasTarjeta, ...alertasSinpe, ...rebajas].filter(Boolean).join(' · ').slice(0, 200) || null;
    const cajeroId = await this.cajeroValido(v.cajeroId, usuarioId);
    const cajaId = v.cajaId && (await manager.exists(PosCaja, { where: { id: v.cajaId } })) ? v.cajaId : null;

    const venta = manager.create(PosVenta, {
      id: v.id,
      ubicacionId: tienda.id,
      numero,
      cajeroId,
      cajaId,
      fecha: new Date(v.fecha),
      subtotal: subtotal.toFixed(2),
      descuento: descuento.toFixed(2),
      total: total.toFixed(2),
      redondeo: redondeo.toFixed(2),
      estado: ESTADO_POS_VENTA.VIGENTE,
      creadaSinConexion: Boolean(v.sinConexion),
      esPrueba,
      alerta,
      clienteId: cliente?.id ?? null,
      clienteNombre: cliente ? cliente.nombre.slice(0, 160) : null,
      clienteCedula: cliente ? cliente.cedula.slice(0, 40) : null,
      lineas: lineas.map((x) =>
        manager.create(PosVentaLinea, {
          varianteId: x.variante.id,
          codigo: x.variante.producto.codigo,
          descripcion: x.variante.producto.nombre.slice(0, 200),
          color: x.variante.color,
          cantidad: x.l.cantidad,
          precioUnitario: redondear(x.l.precioUnitario).toFixed(2),
          descuento: x.descuento.toFixed(2),
          subtotal: x.subtotal.toFixed(2),
          costoUnitario: x.costo,
          precioTiendaVenta: x.variante.precioTienda ?? null,
          lista: x.lista,
        }),
      ),
      pagos: v.pagos.map((p) =>
        manager.create(PosPago, {
          medio: p.medio,
          monto: redondear(p.monto).toFixed(2),
          referencia: p.referencia?.trim() || null,
          recibido: p.medio === 'efectivo' && p.recibido !== undefined ? redondear(p.recibido).toFixed(2) : null,
          vuelto: p.medio === 'efectivo' && p.recibido !== undefined ? redondear(Math.max(0, p.recibido - p.monto)).toFixed(2) : null,
        }),
      ),
    });
    await manager.save(PosVenta, venta);

    // Inventario de la tienda: la venta ya ocurrió, así que nunca se rechaza por falta de existencias (queda en el kardex y en las alertas).
    for (const x of lineas) {
      await this.inventario.registrarMovimientoEnTransaccion(manager, {
        ubicacionId: tienda.id,
        varianteId: x.variante.id,
        tipo: TipoMovimientoInventario.VENTA_POS,
        cantidad: -x.l.cantidad,
        referenciaTipo: REFERENCIA,
        referenciaId: v.id,
        creadoPorId: cajeroId,
        permitirNegativo: true,
      });
    }

    // Las ventas de prueba no llegan al libro mayor.
    if (!esPrueba) await this.registrarAsientos(manager, tienda, venta, lineas, cfg, new Date(v.fecha));
    return { id: v.id, estado: 'ok', numero };
  }

  // Libro mayor: caja o banco contra ventas (sin IVA: régimen simplificado) y el costo de lo vendido contra inventario.
  private async registrarAsientos(
    manager: EntityManager,
    tienda: Ubicacion,
    venta: PosVenta,
    lineas: Array<{ l: { cantidad: number }; variante: VarianteProducto; costo: string | null }>,
    cfg: PosConfiguracion,
    fechaVenta: Date,
  ): Promise<void> {
    let fecha = fechaCR(fechaVenta);
    let nota = '';
    // Una venta cobrada sin internet puede llegar cuando su mes ya se cerró: se contabiliza hoy y se deja la fecha original en la descripción.
    if (await this.contabilidad.estaCerrado(manager, fecha)) {
      nota = ` (cobrada el ${fecha})`;
      fecha = hoyISO();
    }
    const etiqueta = numeroTexto(tienda.codigo, venta.numero);

    await this.asentarIngresoVenta(manager, tienda, venta, cfg, fecha, nota);
    const costo = redondear(lineas.reduce((a, x) => a + (x.costo ? Number(x.costo) * x.l.cantidad : 0), 0));
    if (costo > 0) {
      await this.contabilidad.registrarAsientoEnTransaccion(manager, {
        fecha,
        descripcion: `Costo de ventas POS ${etiqueta}${nota}`.slice(0, 255),
        origenTipo: REFERENCIA,
        origenId: venta.id,
        lineas: [
          { codigoCuenta: CUENTA.COSTO_VENTAS, debe: costo },
          { codigoCuenta: CUENTA.INVENTARIO_TIENDAS, haber: costo },
        ],
      });
    }
  }

  // Libro de la tienda y su consolidación en la empresa: efectivo a la gaveta; tarjeta, SINPE y transferencia a su cuenta bancaria.
  // Es el asiento del ingreso (lo cobrado); se vuelve a hacer si se corrige la forma de pago de un tiquete.
  private async asentarIngresoVenta(manager: EntityManager, tienda: Ubicacion, venta: PosVenta, cfg: PosConfiguracion, fecha: string, nota: string): Promise<void> {
    const etiqueta = numeroTexto(tienda.codigo, venta.numero);
    const lineasTienda: LineaTienda[] = [];
    for (const p of venta.pagos) {
      const cuentaId = this.cuentaMedio(p.medio, cfg);
      let codigo: string | null = null;
      if (cuentaId) {
        const banco = await manager.findOne(CuentaBancaria, { where: { id: cuentaId }, relations: { cuentaContable: true } });
        if (banco?.cuentaContable) codigo = banco.cuentaContable.codigo;
      }
      const monto = redondear(Number(p.monto));
      if (p.medio === 'nota_credito') lineasTienda.push({ cuenta: CUENTA_TIENDA.SALDOS_CLIENTES, debe: monto });
      else if (codigo) lineasTienda.push({ cuenta: CUENTA_TIENDA.COBROS_ELECTRONICOS, debe: monto, cuentaEmpresa: codigo });
      else lineasTienda.push({ cuenta: CUENTA_TIENDA.GAVETA, debe: monto });
    }
    const total = Number(venta.total);
    if (total > 0) {
      await this.libro.asentarEnTransaccion(manager, {
        ubicacionId: tienda.id,
        fecha,
        descripcion: `Venta POS ${etiqueta}${nota}`.slice(0, 255),
        origenTipo: REFERENCIA,
        origenId: venta.id,
        usuarioId: null,
        lineas: [...lineasTienda, { cuenta: CUENTA_TIENDA.VENTAS, haber: total }],
      });
    }
  }

  // ------------------------------------------------------------------ Administración

  async anular(id: string, motivo: string, usuarioId: string) {
    const previa = await this.ventaRepo.findOne({ where: { id }, relations: { ubicacion: true } });
    if (!motivo.trim()) throw new BadRequestException('Indique el motivo de la anulación.');
    await this.dataSource.transaction(async (manager) => {
      const venta = await manager.findOne(PosVenta, { where: { id }, relations: { lineas: true, ubicacion: true } });
      if (!venta) throw new NotFoundException('La venta no existe.');
      if (venta.estado !== ESTADO_POS_VENTA.VIGENTE) throw new BadRequestException('Esa venta ya está anulada.');
      for (const l of venta.lineas) {
        await this.inventario.registrarMovimientoEnTransaccion(manager, {
          ubicacionId: venta.ubicacionId,
          varianteId: l.varianteId,
          tipo: TipoMovimientoInventario.DEVOLUCION_POS,
          cantidad: l.cantidad,
          referenciaTipo: REFERENCIA,
          referenciaId: venta.id,
          creadoPorId: usuarioId,
          permitirNegativo: true,
        });
      }
      if (!venta.esPrueba) {
        await this.contabilidad.reversarPorOrigenEnTransaccion(manager, REFERENCIA, venta.id, motivo, `Anulación de venta POS ${numeroTexto(venta.ubicacion.codigo, venta.numero)} — ${motivo.trim()}`);
        await this.libro.reversarEnTransaccion(manager, REFERENCIA, venta.id, motivo);
      }
      await manager.update(PosVenta, venta.id, { estado: ESTADO_POS_VENTA.ANULADA, motivoAnulacion: motivo.trim().slice(0, 200), anuladaEn: new Date(), anuladaPorId: usuarioId });
    });
    if (previa) await this.actividad.registrarPanel({ ubicacionId: previa.ubicacionId, usuarioId, tipo: 'venta_anulada', detalle: `Tiquete ${numeroTexto(previa.ubicacion.codigo, previa.numero)} por ${Number(previa.total).toFixed(2)} anulado: ${motivo.trim()}` });
    return { ok: true };
  }

  // Corrige la forma de pago de un tiquete cobrado con otro medio por error (por ejemplo efectivo en vez de tarjeta). No cambia los pares,
  // el monto ni el costo: cambia el medio y la referencia de los pagos y rehace el asiento del ingreso (la reversa del anterior y el nuevo),
  // para que el efectivo del cierre y el libro queden bien. Solo mientras la caja del tiquete siga abierta: un cierre ya hecho no se toca.
  async corregirFormaPago(id: string, dto: CorregirFormaPagoDto, usuarioId: string) {
    const motivo = dto.motivo.trim();
    if (motivo.length < 5) throw new BadRequestException('Escriba el motivo de la corrección.');
    let aviso: { ubicacionId: string; detalle: string } | null = null;
    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT id FROM pos_ventas WHERE id = $1 FOR UPDATE', [id]);
      const venta = await manager.findOne(PosVenta, { where: { id }, relations: { pagos: true, ubicacion: true } });
      if (!venta) throw new NotFoundException('La venta no existe.');
      if (venta.estado !== ESTADO_POS_VENTA.VIGENTE) throw new BadRequestException('Ese tiquete está anulado: no se le puede cambiar la forma de pago.');
      if (venta.cajaId) {
        const caja = await manager.findOne(PosCaja, { where: { id: venta.cajaId } });
        if (caja?.cerradaEn) throw new BadRequestException('La caja de ese tiquete ya se cerró y su cierre no se cambia. Si hace falta corregirlo, hágalo con una anulación y un tiquete nuevo.');
      }
      const dia = fechaCR(venta.fecha);
      if (!venta.esPrueba && (await this.contabilidad.estaCerrado(manager, dia))) throw new BadRequestException(`El mes de ese tiquete (${dia.slice(0, 7)}) ya está cerrado: no se puede cambiar.`);
      const etiqueta = numeroTexto(venta.ubicacion.codigo, venta.numero);
      const nuevos = aplicarCambiosFormaPago(
        venta.pagos.map((p) => ({ id: p.id, medio: p.medio, monto: Number(p.monto), referencia: p.referencia, recibido: p.recibido === null ? null : Number(p.recibido), vuelto: p.vuelto === null ? null : Number(p.vuelto) })),
        dto.pagos.map((c) => ({ pagoId: c.pagoId, medio: c.medio, referencia: c.referencia })),
      );
      for (const n of nuevos.filter((x) => x.cambio)) {
        await manager.update(PosPago, n.id, {
          medio: n.medio,
          referencia: n.referencia,
          recibido: n.recibido === null ? null : n.recibido.toFixed(2),
          vuelto: n.vuelto === null ? null : n.vuelto.toFixed(2),
        });
      }
      if (!venta.esPrueba) {
        // Reversa del asiento del ingreso (el del costo de ventas no cambia): el de la empresa que cuelga del de la tienda y el de la tienda.
        const delaTienda = await manager.find(TiendaAsiento, { where: { origenTipo: REFERENCIA, origenId: venta.id } });
        for (const t of delaTienda) {
          if (await manager.exists(TiendaAsiento, { where: { origenTipo: 'reversa', origenId: t.id } }) || !t.asientoEmpresaId) continue;
          const empresa = await manager.findOne(AsientoContable, { where: { id: t.asientoEmpresaId }, relations: { lineas: { cuenta: true } } });
          if (empresa) await this.contabilidad.reversarAsientosEnTransaccion(manager, [empresa], motivo, `Corrección de forma de pago del tiquete ${etiqueta} — ${motivo}`);
        }
        await this.libro.reversarEnTransaccion(manager, REFERENCIA, venta.id, motivo);
        const actualizada = await manager.findOneOrFail(PosVenta, { where: { id }, relations: { pagos: true } });
        await this.asentarIngresoVenta(manager, venta.ubicacion, actualizada, await this.obtenerConfig(), dia, ' (forma de pago corregida)');
      }
      aviso = { ubicacionId: venta.ubicacionId, detalle: `Tiquete ${etiqueta}: ${nuevos.filter((n) => n.cambio).map((n) => n.descripcion).join('; ')}. Motivo: ${motivo}`.slice(0, 500) };
    });
    if (aviso) await this.actividad.registrarPanel({ ubicacionId: (aviso as { ubicacionId: string }).ubicacionId, usuarioId, tipo: 'forma_pago_corregida', detalle: (aviso as { detalle: string }).detalle });
    return { ok: true };
  }

  private rango(f: { desde?: string; hasta?: string }): [string | null, string | null] {
    for (const v of [f.desde, f.hasta]) if (v && !FECHA.test(v)) throw new BadRequestException('Las fechas deben ir como AAAA-MM-DD.');
    return [f.desde || null, f.hasta || null];
  }

  async listar(f: { desde?: string; hasta?: string; ubicacionId?: string; estado?: string; pruebas?: boolean }) {
    const [desde, hasta] = this.rango(f);
    const pruebas = Boolean(f.pruebas) || (await this.obtenerConfig()).modoPrueba;
    const filas: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT v.id, v.numero, u.codigo AS "tiendaCodigo", u.nombre AS tienda, to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD HH24:MI') AS fecha,
              us.nombre AS cajero, v.cliente_nombre AS cliente, v.total::float8 AS total, v.estado, v.creada_sin_conexion AS "sinConexion", (v.creada_sin_conexion OR (v.recibida_en AT TIME ZONE 'UTC' - v.fecha) > interval '2 minutes') AS tardia, GREATEST(round(extract(epoch FROM (v.recibida_en AT TIME ZONE 'UTC' - v.fecha)))::int, 0) AS "demoraSeg", v.alerta, v.es_prueba AS prueba,
              (SELECT string_agg(DISTINCT p.medio, ', ' ORDER BY p.medio) FROM pos_pagos p WHERE p.venta_id = v.id) AS medios,
              (SELECT COALESCE(SUM(l.cantidad), 0)::int FROM pos_venta_lineas l WHERE l.venta_id = v.id) AS pares
       FROM pos_ventas v JOIN ubicaciones u ON u.id = v.ubicacion_id JOIN usuarios us ON us.id = v.cajero_id
       WHERE ($1::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1) AND ($2::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2)
         AND ($3::uuid IS NULL OR v.ubicacion_id = $3::uuid) AND ($4::text IS NULL OR v.estado = $4) AND ($5::boolean OR NOT v.es_prueba)
       ORDER BY v.fecha DESC LIMIT 300`,
      [desde, hasta, f.ubicacionId || null, f.estado || null, pruebas],
    );
    return filas.map((x) => ({ ...x, numeroTexto: numeroTexto(String(x.tiendaCodigo), Number(x.numero)) }));
  }

  // Una fila por producto vendido: sirve para el informe de ventas en CSV (la lista de tiquetes solo trae los totales).
  // Rebajas hechas en caja (precio cobrado menor que el de tienda vigente). Es para la oficina: quién, cuánto y qué tanto.
  async rebajas(f: { desde?: string; hasta?: string; ubicacionId?: string; soloAlerta?: boolean }) {
    const [desde, hasta] = this.rango(f);
    const filas: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT u.codigo AS "tiendaCodigo", u.nombre AS tienda, v.numero, to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD HH24:MI') AS fecha,
              us.nombre AS cajero, p.codigo, va.color, l.cantidad::int AS cantidad, l.precio_tienda_venta::float8 AS "precioTienda",
              l.precio_unitario::float8 AS precio, l.costo_unitario::float8 AS costo,
              ROUND((1 - l.precio_unitario / NULLIF(l.precio_tienda_venta, 0)) * 100)::int AS "porcentaje"
       FROM pos_venta_lineas l JOIN pos_ventas v ON v.id = l.venta_id JOIN ubicaciones u ON u.id = v.ubicacion_id JOIN usuarios us ON us.id = v.cajero_id
       JOIN variantes_producto va ON va.id = l.variante_id JOIN productos p ON p.id = va.producto_id
       WHERE v.estado = 'vigente' AND NOT v.es_prueba AND l.lista = 'detalle' AND l.precio_tienda_venta IS NOT NULL AND l.precio_unitario < l.precio_tienda_venta
         AND ($1::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1) AND ($2::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2)
         AND ($3::uuid IS NULL OR v.ubicacion_id = $3::uuid)
         AND ($4::boolean = false OR (1 - l.precio_unitario / l.precio_tienda_venta) > 0.2)
       ORDER BY "porcentaje" DESC, v.fecha DESC LIMIT 2000`,
      [desde, hasta, f.ubicacionId || null, Boolean(f.soloAlerta)],
    );
    const montoRebajado = (x: Record<string, unknown>) => Math.round((Number(x.precioTienda) - Number(x.precio)) * Number(x.cantidad) * 100) / 100;
    return filas.map((x) => ({ ...x, montoRebajado: montoRebajado(x), alerta: Number(x.porcentaje) > 20 }));
  }

  // Resumen por tienda para la oficina: ventas, costo, utilidad bruta y rebajas. Solo lo que se vendió en caja (no incluye gastos de la tienda).
  // Ventas vigentes (sin pruebas) por tienda y por día: alimenta los gráficos del inicio. Una serie por tienda activa, aunque no haya vendido.
  async serieDiariaTiendas(desde: string, hasta: string) {
    const tiendas: Array<{ id: string; nombre: string }> = await this.dataSource.query(`SELECT id, nombre FROM ubicaciones WHERE tipo = 'tienda' AND activa ORDER BY nombre`);
    const filas: Array<{ ubicacionId: string; fecha: string; monto: number }> = await this.dataSource.query(
      `SELECT v.ubicacion_id AS "ubicacionId", to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') AS fecha, SUM(v.total)::float8 AS monto
       FROM pos_ventas v
       WHERE v.estado = 'vigente' AND NOT v.es_prueba
         AND to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') BETWEEN $1 AND $2
       GROUP BY 1, 2 ORDER BY 2`,
      [desde, hasta],
    );
    return tiendas.map((t) => ({ ubicacionId: t.id, nombre: t.nombre, serie: filas.filter((f) => f.ubicacionId === t.id).map((f) => ({ fecha: f.fecha, monto: redondear(Number(f.monto)) })) }));
  }

  async resumenTiendas(f: { desde?: string; hasta?: string }) {
    const [desde, hasta] = this.rango(f);
    const filas: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT u.codigo, u.nombre AS tienda,
              COUNT(DISTINCT v.id)::int AS tiquetes,
              COALESCE(SUM(l.cantidad), 0)::int AS pares,
              COALESCE(SUM(l.subtotal), 0)::float8 AS ventas,
              COALESCE(SUM(l.cantidad * COALESCE(l.costo_unitario, 0)), 0)::float8 AS costo,
              COALESCE(SUM(CASE WHEN l.precio_tienda_venta IS NOT NULL AND l.precio_unitario < l.precio_tienda_venta
                  THEN (l.precio_tienda_venta - l.precio_unitario) * l.cantidad ELSE 0 END), 0)::float8 AS rebajado,
              COUNT(*) FILTER (WHERE l.precio_tienda_venta IS NOT NULL AND l.precio_unitario < l.precio_tienda_venta)::int AS "lineasRebajadas"
       FROM pos_ventas v JOIN ubicaciones u ON u.id = v.ubicacion_id JOIN pos_venta_lineas l ON l.venta_id = v.id
       WHERE v.estado = 'vigente' AND NOT v.es_prueba
         AND ($1::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1) AND ($2::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2)
       GROUP BY u.codigo, u.nombre ORDER BY u.nombre`,
      [desde, hasta],
    );
    return filas.map((x) => {
      const ventas = Number(x.ventas), costo = Number(x.costo);
      const utilidad = Math.round((ventas - costo) * 100) / 100;
      return { ...x, utilidadBruta: utilidad, margen: ventas > 0 ? Math.round((utilidad / ventas) * 1000) / 10 : 0 };
    });
  }

  async lineasParaInforme(f: { desde?: string; hasta?: string; ubicacionId?: string; pruebas?: boolean }) {
    const [desde, hasta] = this.rango(f);
    const pruebas = Boolean(f.pruebas) || (await this.obtenerConfig()).modoPrueba;
    const filas: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT u.codigo AS "tiendaCodigo", v.numero, to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') AS fecha, to_char(v.fecha AT TIME ZONE '${ZONA}', 'HH24:MI') AS hora,
              u.nombre AS tienda, us.nombre AS cajero, v.estado, v.es_prueba AS prueba, v.creada_sin_conexion AS "sinConexion", (v.creada_sin_conexion OR (v.recibida_en AT TIME ZONE 'UTC' - v.fecha) > interval '2 minutes') AS tardia, GREATEST(round(extract(epoch FROM (v.recibida_en AT TIME ZONE 'UTC' - v.fecha)))::int, 0) AS "demoraSeg",
              p.codigo, p.nombre AS producto, va.color, l.cantidad::int AS cantidad, l.precio_unitario::float8 AS precio, l.subtotal::float8 AS subtotal, v.total::float8 AS "totalTiquete",
              l.lista, v.cliente_nombre AS cliente, v.cliente_cedula AS "clienteCedula",
              (SELECT string_agg(DISTINCT pg.medio, ', ' ORDER BY pg.medio) FROM pos_pagos pg WHERE pg.venta_id = v.id) AS medios
       FROM pos_venta_lineas l JOIN pos_ventas v ON v.id = l.venta_id JOIN ubicaciones u ON u.id = v.ubicacion_id JOIN usuarios us ON us.id = v.cajero_id
       JOIN variantes_producto va ON va.id = l.variante_id JOIN productos p ON p.id = va.producto_id
       WHERE ($1::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1) AND ($2::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2)
         AND ($3::uuid IS NULL OR v.ubicacion_id = $3::uuid) AND ($4::boolean OR NOT v.es_prueba)
       ORDER BY v.fecha, v.numero, p.codigo, va.color LIMIT 20000`,
      [desde, hasta, f.ubicacionId || null, pruebas],
    );
    return filas.map((x) => ({ ...x, tiquete: numeroTexto(String(x.tiendaCodigo), Number(x.numero)) }));
  }

  async detalle(id: string) {
    const venta = await this.ventaRepo.findOne({ where: { id }, relations: { lineas: true, pagos: true, ubicacion: true, cajero: true } });
    if (!venta) throw new NotFoundException('La venta no existe.');
    // Si su caja ya se cerró, la forma de pago ya no se puede corregir (el cierre guardó lo que había).
    const [caja] = venta.cajaId ? await this.dataSource.query('SELECT cerrada_en IS NOT NULL AS cerrada FROM pos_cajas WHERE id = $1', [venta.cajaId]) : [];
    return {
      id: venta.id,
      numero: venta.numero,
      numeroTexto: numeroTexto(venta.ubicacion.codigo, venta.numero),
      cajaCerrada: Boolean(caja?.cerrada),
      tienda: venta.ubicacion.nombre,
      cajero: venta.cajero.nombre,
      cliente: venta.clienteNombre ? { nombre: venta.clienteNombre, cedula: venta.clienteCedula } : null,
      fecha: venta.fecha,
      estado: venta.estado,
      motivoAnulacion: venta.motivoAnulacion,
      alerta: venta.alerta,
      prueba: venta.esPrueba,
      subtotal: venta.subtotal,
      descuento: venta.descuento,
      redondeo: venta.redondeo,
      total: venta.total,
      sinConexion: venta.creadaSinConexion,
      lineas: venta.lineas.map((l) => ({ codigo: l.codigo, descripcion: l.descripcion, color: l.color, cantidad: l.cantidad, precioUnitario: l.precioUnitario, descuento: l.descuento, subtotal: l.subtotal, lista: l.lista })),
      pagos: venta.pagos.map((p) => ({ id: p.id, medio: p.medio, monto: p.monto, referencia: p.referencia, recibido: p.recibido, vuelto: p.vuelto })),
    };
  }

  async resumen(f: { desde?: string; hasta?: string; ubicacionId?: string; pruebas?: boolean }) {
    const [desde, hasta] = this.rango(f);
    const pruebas = Boolean(f.pruebas) || (await this.obtenerConfig()).modoPrueba;
    const donde = `v.estado = 'vigente' AND ($4::boolean OR NOT v.es_prueba) AND ($1::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1) AND ($2::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2) AND ($3::uuid IS NULL OR v.ubicacion_id = $3::uuid)`;
    const p = [desde, hasta, f.ubicacionId || null, pruebas];
    const [[k], porMedio, porDia, porTienda, topProductos, [anuladas], pendientes] = await Promise.all([
      this.dataSource.query(`SELECT COALESCE(SUM(v.total), 0)::float8 AS total, COUNT(*)::int AS tiquetes, COALESCE(SUM((SELECT SUM(l.cantidad) FROM pos_venta_lineas l WHERE l.venta_id = v.id)), 0)::int AS pares FROM pos_ventas v WHERE ${donde}`, p),
      this.dataSource.query(`SELECT pg.medio AS etiqueta, SUM(pg.monto)::float8 AS monto FROM pos_pagos pg JOIN pos_ventas v ON v.id = pg.venta_id WHERE ${donde} GROUP BY 1 ORDER BY 2 DESC`, p),
      this.dataSource.query(`SELECT to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') AS etiqueta, SUM(v.total)::float8 AS monto, COUNT(*)::int AS tiquetes FROM pos_ventas v WHERE ${donde} GROUP BY 1 ORDER BY 1`, p),
      this.dataSource.query(`SELECT u.nombre AS etiqueta, SUM(v.total)::float8 AS monto, COUNT(*)::int AS tiquetes FROM pos_ventas v JOIN ubicaciones u ON u.id = v.ubicacion_id WHERE ${donde} GROUP BY 1 ORDER BY 2 DESC`, p),
      this.dataSource.query(`SELECT l.codigo || ' ' || l.color AS etiqueta, SUM(l.cantidad)::int AS pares, SUM(l.subtotal)::float8 AS monto FROM pos_venta_lineas l JOIN pos_ventas v ON v.id = l.venta_id WHERE ${donde} GROUP BY 1 ORDER BY 3 DESC LIMIT 10`, p),
      this.dataSource.query(`SELECT COUNT(*)::int AS n FROM pos_ventas v WHERE v.estado = 'anulada' AND ($4::boolean OR NOT v.es_prueba) AND ($1::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1) AND ($2::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2) AND ($3::uuid IS NULL OR v.ubicacion_id = $3::uuid)`, p),
      this.dataSource.query(`SELECT COUNT(*) FILTER (WHERE v.creada_sin_conexion)::int AS n, COUNT(*) FILTER (WHERE (v.creada_sin_conexion OR (v.recibida_en AT TIME ZONE 'UTC' - v.fecha) > interval '2 minutes'))::int AS tardias FROM pos_ventas v WHERE ${donde}`, p),
    ]);
    return {
      kpis: { total: redondear(Number(k.total)), tiquetes: Number(k.tiquetes), pares: Number(k.pares), ticketPromedio: k.tiquetes > 0 ? redondear(Number(k.total) / Number(k.tiquetes)) : 0, anuladas: Number(anuladas.n), sinConexion: Number(pendientes[0].n), tardias: Number(pendientes[0].tardias) },
      porMedio,
      porDia,
      porTienda,
      topProductos,
    };
  }

  async cajas(f: { desde?: string; hasta?: string; ubicacionId?: string; pruebas?: boolean }) {
    const [desde, hasta] = this.rango(f);
    const pruebas = Boolean(f.pruebas) || (await this.obtenerConfig()).modoPrueba;
    return this.dataSource.query(
      `SELECT c.id, u.nombre AS tienda, us.nombre AS cajero, to_char(c.abierta_en AT TIME ZONE '${ZONA}', 'YYYY-MM-DD HH24:MI') AS "abiertaEn",
              to_char(c.cerrada_en AT TIME ZONE '${ZONA}', 'YYYY-MM-DD HH24:MI') AS "cerradaEn", c.fondo_inicial::float8 AS "fondoInicial",
              c.efectivo_esperado::float8 AS "efectivoEsperado", c.efectivo_contado::float8 AS "efectivoContado", c.desglose_contado AS "desgloseContado", c.medios_contados AS "mediosContados", c.medios_esperados AS "mediosEsperados", c.diferencia::float8 AS diferencia, c.notas,
              (SELECT COALESCE(SUM(v.total), 0)::float8 FROM pos_ventas v WHERE v.caja_id = c.id AND v.estado = 'vigente') AS ventas
       FROM pos_cajas c JOIN ubicaciones u ON u.id = c.ubicacion_id JOIN usuarios us ON us.id = c.cajero_id
       WHERE ($1::text IS NULL OR to_char(c.abierta_en AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $1) AND ($2::text IS NULL OR to_char(c.abierta_en AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $2)
         AND ($3::uuid IS NULL OR c.ubicacion_id = $3::uuid) AND ($4::boolean OR NOT c.es_prueba)
       ORDER BY c.abierta_en DESC LIMIT 200`,
      [desde, hasta, f.ubicacionId || null, pruebas],
    );
  }

  async configuracionActual() {
    const cfg = await this.obtenerConfig();
    const cuentas: Array<{ id: string; nombre: string }> = await this.dataSource.query('SELECT id, nombre FROM cuentas_bancarias WHERE activa ORDER BY nombre');
    return { ...cfg, cuentasBancarias: cuentas };
  }

  // Termina una caja de prueba (solo el administrador del sistema): borra la caja, sus ventas y todo lo que generó.
  async terminarCajaPrueba(cajaId: string, usuarioId: string) {
    const r = await this.espejo.eliminarCajaPrueba(cajaId);
    await this.actividad.registrarPanel({ usuarioId, tipo: 'config_pos', detalle: `Caja de prueba terminada${r.cajas ? ' y borrada con todo lo que generó' : ' (no había llegado al servidor)'}${r.productos ? `; copia de prueba de la tienda borrada (${r.productos} productos)` : ''}` });
    return { ok: true, ...r };
  }

  async rehacerCopiaPrueba(esSistema: boolean, usuarioId: string) {
    if (!esSistema) throw new ForbiddenException('Solo el administrador del sistema maneja el modo de prueba.');
    if (!(await this.obtenerConfig()).modoPrueba) throw new BadRequestException('Primero encienda el modo de prueba.');
    const r = await this.espejo.regenerar(usuarioId);
    await this.actividad.registrarPanel({ usuarioId, tipo: 'config_pos', detalle: `Configuración del POS: copia de prueba del inventario rehecha (${r.productos} productos, ${r.unidades} unidades)` });
    return r;
  }

  async actualizarConfiguracion(dto: ActualizarPosConfigDto, esSistema = false, usuarioId?: string) {
    const cfg = await this.obtenerConfig();
    for (const k of ['cuentaTarjetaId', 'cuentaSinpeId', 'cuentaTransferenciaId'] as const) {
      if (dto[k] !== undefined) cfg[k] = dto[k] || null;
    }
    if (dto.pieTiquete !== undefined) cfg.pieTiquete = dto.pieTiquete.trim();
    const redondeoAntes = cfg.redondeoColones;
    if (dto.redondeoColones !== undefined) cfg.redondeoColones = dto.redondeoColones;
    const antesPrueba = cfg.modoPrueba;
    if (dto.modoPrueba !== undefined) {
      if (!esSistema) throw new ForbiddenException('Solo el administrador del sistema activa el modo de prueba.');
      cfg.modoPrueba = dto.modoPrueba;
    }
    const antes = await this.configRepo.findOneBy({ id: 'general' });
    const cambios: string[] = [];
    for (const [k, etiqueta] of [['cuentaTarjetaId', 'cuenta de tarjeta'], ['cuentaSinpeId', 'cuenta de SINPE'], ['cuentaTransferenciaId', 'cuenta de transferencia'], ['pieTiquete', 'mensaje al pie']] as const) {
      if (antes && antes[k] !== cfg[k]) cambios.push(`${etiqueta}: ${antes[k] ?? 'Caja y Bancos'} → ${cfg[k] ?? 'Caja y Bancos'}`);
    }
    if (redondeoAntes !== cfg.redondeoColones) cambios.push(`redondeo del total: ₡${redondeoAntes} → ₡${cfg.redondeoColones}`);
    if (antesPrueba !== cfg.modoPrueba) cambios.push(`modo de prueba: ${antesPrueba ? 'encendido' : 'apagado'} → ${cfg.modoPrueba ? 'encendido' : 'apagado'}`);
    await this.configRepo.save(cfg);
    // Modo de prueba: al encenderlo se copia el inventario real de cada tienda como productos de prueba; al apagarlo la copia se borra con todo lo hecho con ella.
    if (antesPrueba !== cfg.modoPrueba && usuarioId) {
      if (cfg.modoPrueba) {
        const r = await this.espejo.regenerar(usuarioId);
        cambios.push(`copia de prueba del inventario creada (${r.productos} productos, ${r.unidades} unidades)`);
      } else {
        const r = await this.espejo.eliminar();
        cambios.push(`copia de prueba del inventario eliminada (${r.productos} productos) junto con lo hecho con ella${r.cajas ? ` y ${r.cajas} caja(s) de prueba` : ''}`);
      }
    }
    if (cambios.length) await this.actividad.registrarPanel({ usuarioId, tipo: 'config_pos', detalle: `Configuración del POS: ${cambios.join('; ')}` });
    return this.configuracionActual();
  }
}
