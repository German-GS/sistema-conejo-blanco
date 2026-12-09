import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { Rol } from '../common/enums/rol.enum.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { TipoMovimientoInventario } from '../common/enums/tipo-movimiento-inventario.enum.js';
import { redondear } from '../common/utils/dinero.util.js';
import { hoyISO } from '../common/utils/fecha.util.js';
import { InventarioService } from '../inventario/inventario.service.js';
import { BitacoraService } from '../bitacora/bitacora.service.js';
import { VarianteProducto } from '../catalogo/variante-producto.entity.js';
import { StockUbicacion } from '../inventario/stock-ubicacion.entity.js';
import { ActividadTiendaService } from '../actividad-tienda/actividad-tienda.service.js';
import { EntradaFacturaTienda, EntradaFacturaTiendaLinea } from './entradas-factura.entities.js';
import { calcularCorreccionLinea, sumaDeLineas, textoCorreccionLinea } from './correccion-entrada.util.js';
import type { CorregirEntradaFacturaDto } from './dto/corregir-entrada.dto.js';
import type { PosEntradaFacturaDto } from './dto/pos.dto.js';
import { costoPromedioNuevo } from './costo-promedio.util.js';
import { NOMBRE_UNIDAD, esUnidadVenta } from '../catalogo/unidades-venta.js';

const REFERENCIA = 'entrada_factura_tienda';
// La foto llega reducida desde la terminal; este tope evita guardar cualquier cosa.
const FOTO_MAX_CARACTERES = 900_000;
const FOTO_FORMATO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export interface ResultadoEntradaSync {
  id: string;
  estado: 'ok' | 'duplicada' | 'error';
  mensaje?: string;
}

export type UsuarioConPermisos = { id: string; rol: string; permisos?: Set<Permiso> };

// Sin mayúsculas, tildes ni espacios de más (proveedor) o sin símbolos (número de factura).
export const claveProveedor = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const claveFactura = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Cuánto puede diferir la suma de (pares × costo por par) del total de la factura: ₡1, o medio céntimo por par si son muchos pares
// (el costo por par lleva solo dos decimales y al multiplicar por muchos pares se corre un poco).
export const toleranciaTotalFactura = (pares: number): number => Math.max(1, Math.round(Math.max(pares, 0) * 0.005 * 100) / 100);
export const totalCuadra = (suma: number, total: number, pares: number): boolean => Math.abs(redondear(suma) - redondear(total)) <= toleranciaTotalFactura(pares) + 1e-9;

export { costoPromedioNuevo };

export interface PreciosNuevos { p1?: number; p2?: number; p3?: number }

// Un precio nuevo no puede quedar por debajo del costo (la caja no vende por debajo del costo, redondeado hacia arriba).
// Devuelve el mensaje de error, o null si los precios sirven.
export function errorDePrecios(precios: PreciosNuevos, costo: number | null): string | null {
  if (costo === null || !(costo > 0)) return null;
  const piso = Math.ceil(costo);
  const nombres: Array<[number | undefined, string]> = [[precios.p1, 'precio 1 (detalle)'], [precios.p2, 'precio 2 (promoción)'], [precios.p3, 'precio 3 (mayorista)']];
  for (const [precio, nombre] of nombres) {
    if (precio !== undefined && precio < piso) return `el ${nombre} (₡${precio}) no puede ser menor que el costo (₡${piso}).`;
  }
  return null;
}

// Un precio 2 (promoción) o 3 (mayorista) solo se cobra si el producto está marcado para esa lista. Al anotar por primera vez uno de esos
// precios (el producto no lo tenía) se marca solo; si ya tenía precio y alguien lo había desmarcado a propósito, no se toca.
export function marcasPorPreciosNuevos(antes: { precioTienda2: string | null; precioTienda3: string | null } | null | undefined, precios: PreciosNuevos): { aplicaPromo?: true; aplicaMayorista?: true } {
  const marcas: { aplicaPromo?: true; aplicaMayorista?: true } = {};
  if (precios.p2 !== undefined && (antes?.precioTienda2 ?? null) === null) marcas.aplicaPromo = true;
  if (precios.p3 !== undefined && (antes?.precioTienda3 ?? null) === null) marcas.aplicaMayorista = true;
  return marcas;
}

// Entradas de mercadería a la tienda por factura de compra: suben el inventario y quedan en el kardex y en la bitácora.
// No generan asiento contable, no tocan bancos ni el cierre de caja.
@Injectable()
export class EntradasFacturaService {
  private readonly logger = new Logger(EntradasFacturaService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly inventario: InventarioService,
    private readonly bitacora: BitacoraService,
    private readonly actividad: ActividadTiendaService,
  ) {}

  // Solo quien tiene el permiso de modificar el inventario de las tiendas (la gerencia lo tiene siempre).
  static puedeCambiarInventario(usuario: UsuarioConPermisos): boolean {
    return Boolean(usuario.permisos?.has(Permiso.POS_INVENTARIO));
  }

  // Solo quien tiene el permiso de precios (la gerencia lo tiene siempre).
  static puedeCambiarPrecios(usuario: UsuarioConPermisos): boolean {
    return Boolean(usuario.permisos?.has(Permiso.POS_PRECIOS));
  }

  private async exigirPermisoYTienda(usuario: UsuarioConPermisos, ubicacionId: string): Promise<void> {
    if (!EntradasFacturaService.puedeCambiarInventario(usuario)) throw new ForbiddenException('Su cuenta no tiene permiso para cambiar el inventario de la tienda.');
    if (usuario.rol !== Rol.ENCARGADO_TIENDA) return;
    const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
    if (!u?.ubicacionId || u.ubicacionId !== ubicacionId) throw new ForbiddenException('Esa no es la tienda asignada a su cuenta.');
  }

  // Lo que llega de la terminal al sincronizar (con o sin internet). Reenviar es seguro: lo ya recibido se reconoce por su id.
  async guardar(tienda: Ubicacion, usuario: UsuarioConPermisos, e: PosEntradaFacturaDto): Promise<ResultadoEntradaSync> {
    try {
      if (!EntradasFacturaService.puedeCambiarInventario(usuario)) throw new Error('Su cuenta no tiene permiso para cambiar el inventario de la tienda.');
      const proveedor = e.proveedor.trim().replace(/\s+/g, ' ');
      const numero = e.numeroFactura.trim();
      if (proveedor.length < 2) throw new Error('Falta el nombre del proveedor.');
      if (claveFactura(numero).length < 1) throw new Error('Falta el número de factura.');
      const monto = redondear(Number(e.monto));
      if (!(monto > 0)) throw new Error('Falta el monto de la factura.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fecha)) throw new Error('La fecha de la factura no es válida.');
      if (e.fecha > hoyISO()) throw new Error('La fecha de la factura no puede ser futura.');
      // Pares por producto y, si la factura trae costo, el costo por par (ponderado si el producto viene en varias líneas).
      // Los precios nuevos (1, 2 y 3) solo los puede fijar quien tiene el permiso de precios; si hay varias líneas del mismo producto vale la última.
      const porVariante = new Map<string, { cantidad: number; valor: number; conCosto: number; precios: PreciosNuevos }>();
      for (const l of e.lineas) {
        const a = porVariante.get(l.varianteId) ?? { cantidad: 0, valor: 0, conCosto: 0, precios: {} };
        if (l.precio1 || l.precio2 || l.precio3) {
          if (!EntradasFacturaService.puedeCambiarPrecios(usuario)) throw new Error('Su cuenta no tiene permiso para cambiar los precios de las tiendas.');
          if (l.precio1) a.precios.p1 = redondear(l.precio1);
          if (l.precio2) a.precios.p2 = redondear(l.precio2);
          if (l.precio3) a.precios.p3 = redondear(l.precio3);
        }
        a.cantidad += l.cantidad;
        if (l.costo && l.costo > 0) {
          a.valor += l.costo * l.cantidad;
          a.conCosto += l.cantidad;
        }
        porVariante.set(l.varianteId, a);
      }

      const detalle = await this.dataSource.transaction(async (manager) => {
        // Reintento por una respuesta perdida: no se suma otra vez.
        if (await manager.exists(EntradaFacturaTienda, { where: { id: e.id } })) return null;
        const repetida = await manager.findOne(EntradaFacturaTienda, { where: { ubicacionId: tienda.id, proveedorClave: claveProveedor(proveedor), numeroFacturaClave: claveFactura(numero) }, select: { id: true, creadoEn: true } });
        if (repetida) throw new Error(`La factura ${numero} de ${proveedor} ya fue registrada en esta tienda. Si es otra compra, revise el número.`);

        const lineas: EntradaFacturaTiendaLinea[] = [];
        const partes: string[] = [];
        const costos = new Map<string, number>();
        for (const [varianteId, a] of porVariante) {
          const v = await manager.findOne(VarianteProducto, { where: { id: varianteId }, relations: { producto: true } });
          if (!v) throw new Error('Un producto de la factura ya no existe en el catálogo.');
          // El costo por par (sin IVA, como dice la factura) es obligatorio en cada producto.
          if (a.conCosto !== a.cantidad) throw new Error(`Falta el costo por par de ${v.producto.codigo} ${v.color ?? ''}: anótelo sin IVA, como dice la factura.`.replace(/\s+/g, ' '));
          const costo = a.conCosto > 0 ? redondear(a.valor / a.conCosto) : null;
          if (costo !== null) costos.set(varianteId, costo);
          lineas.push(manager.create(EntradaFacturaTiendaLinea, {
            varianteId,
            codigo: v.producto.codigo,
            color: v.color ?? 'Único',
            cantidad: a.cantidad,
            costo: costo === null ? null : costo.toFixed(2),
            precio1: a.precios.p1 === undefined ? null : a.precios.p1.toFixed(2),
            precio2: a.precios.p2 === undefined ? null : a.precios.p2.toFixed(2),
            precio3: a.precios.p3 === undefined ? null : a.precios.p3.toFixed(2),
          }));
          partes.push(`${v.producto.codigo} ${v.color ?? ''} +${a.cantidad}${costo === null ? '' : ` a ₡${costo}`}`.replace(/\s+/g, ' '));
        }
        // La suma de los productos tiene que dar el total de la factura (sin IVA). Nada más: no toca la caja ni genera asientos.
        const suma = redondear([...porVariante.values()].reduce((t, a) => t + a.valor, 0));
        const paresTotal = [...porVariante.values()].reduce((t, a) => t + a.cantidad, 0);
        if (!totalCuadra(suma, monto, paresTotal)) {
          const f = (n: number): string => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          throw new Error(`La suma de los productos (₡${f(suma)}) no coincide con el total de la factura sin IVA (₡${f(monto)}). Revise los costos o el total.`);
        }
        await manager.save(EntradaFacturaTienda, manager.create(EntradaFacturaTienda, {
          id: e.id,
          ubicacionId: tienda.id,
          proveedorNombre: proveedor.slice(0, 120),
          proveedorClave: claveProveedor(proveedor).slice(0, 120),
          numeroFactura: numero.slice(0, 60),
          numeroFacturaClave: claveFactura(numero).slice(0, 60),
          fecha: e.fecha,
          monto: monto.toFixed(2),
          nota: e.nota?.trim().slice(0, 300) || null,
          creadaPorId: usuario.id,
          lineas,
        }));
        for (const l of lineas) {
          await this.inventario.registrarMovimientoEnTransaccion(manager, {
            ubicacionId: tienda.id,
            varianteId: l.varianteId,
            tipo: TipoMovimientoInventario.COMPRA_PROVEEDOR,
            cantidad: l.cantidad,
            referenciaTipo: REFERENCIA,
            referenciaId: e.id,
            creadoPorId: usuario.id,
          });
          // Con el costo de la factura se actualiza el costo promedio de la tienda (lo usan el costo de las ventas y el piso del precio).
          const costo = costos.get(l.varianteId);
          const precios = porVariante.get(l.varianteId)?.precios ?? {};
          const hayPrecios = precios.p1 !== undefined || precios.p2 !== undefined || precios.p3 !== undefined;
          let costoEfectivo: number | null = null;
          const constancia: Partial<EntradaFacturaTiendaLinea> = {};
          const stock = await manager.findOne(StockUbicacion, { where: { ubicacionId: tienda.id, varianteId: l.varianteId }, lock: { mode: 'pessimistic_write' } });
          if (stock) constancia.existenciaAntes = Math.max(stock.cantidad - l.cantidad, 0);
          let variante: VarianteProducto | null = null;
          if (costo !== undefined || hayPrecios) {
            variante = await manager.findOne(VarianteProducto, { where: { id: l.varianteId }, select: { id: true, costo: true, precioTienda: true, precioTienda2: true, precioTienda3: true } });
            constancia.precio1Antes = variante?.precioTienda ?? null;
            constancia.precio2Antes = variante?.precioTienda2 ?? null;
            constancia.precio3Antes = variante?.precioTienda3 ?? null;
            const costoAntes = stock?.costoPromedio ? Number(stock.costoPromedio) : variante?.costo ? Number(variante.costo) : null;
            costoEfectivo = costoAntes;
            if (costo !== undefined && stock) {
              costoEfectivo = costoPromedioNuevo(stock.cantidad - l.cantidad, costoAntes, l.cantidad, costo);
              await manager.update(StockUbicacion, stock.id, { costoPromedio: costoEfectivo.toFixed(2) });
              constancia.costoAntes = costoAntes === null ? null : costoAntes.toFixed(2);
              constancia.costoDespues = costoEfectivo.toFixed(2);
            }
          }
          if (Object.keys(constancia).length) await manager.update(EntradaFacturaTiendaLinea, { entradaId: e.id, varianteId: l.varianteId }, constancia);
          if (hayPrecios) {
            const error = errorDePrecios(precios, costoEfectivo);
            if (error) throw new Error(`${l.codigo} ${l.color}: ${error}`);
            const cambios: Partial<Pick<VarianteProducto, 'precioTienda' | 'precioTienda2' | 'precioTienda3' | 'aplicaPromo' | 'aplicaMayorista'>> = { ...marcasPorPreciosNuevos(variante, precios) };
            if (precios.p1 !== undefined) cambios.precioTienda = precios.p1.toFixed(2);
            if (precios.p2 !== undefined) cambios.precioTienda2 = precios.p2.toFixed(2);
            if (precios.p3 !== undefined) cambios.precioTienda3 = precios.p3.toFixed(2);
            await manager.update(VarianteProducto, l.varianteId, cambios);
            partes.push(`${l.codigo} ${l.color} precios: ${[precios.p1, precios.p2, precios.p3].map((p) => (p === undefined ? '—' : `₡${p}`)).join(' / ')}`);
          }
        }
        return partes.join('; ');
      });
      if (detalle === null) return { id: e.id, estado: 'duplicada' };
      const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuario.id }, select: { id: true, email: true } });
      await this.bitacora.registrar({
        accion: 'inventario_tienda_factura',
        usuarioId: usuario.id,
        usuarioEmail: u?.email ?? '',
        objetivo: tienda.nombre,
        detalle: `Factura ${numero} de ${proveedor} (₡${monto.toFixed(2)}): ${detalle}`.slice(0, 500),
      });
      return { id: e.id, estado: 'ok' };
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'No se pudo guardar la entrada.';
      this.logger.warn(`Entrada por factura ${e.id} rechazada: ${mensaje}`);
      return { id: e.id, estado: 'error', mensaje };
    }
  }

  // Corrige una entrada ya guardada (solo administración): cantidad y costo de cada producto. Ajusta el inventario con un movimiento del kardex,
  // recalcula el costo promedio si nadie lo movió después, guarda lo original y deja el antes y el después en Actividad y en la bitácora.
  async corregir(usuarioId: string, id: string, dto: CorregirEntradaFacturaDto): Promise<{ ok: true; avisos: string[] }> {
    const motivo = dto.motivo?.trim() ?? '';
    if (motivo.length < 5) throw new BadRequestException('Escriba el motivo de la corrección.');
    let resumen: { ubicacionId: string; numero: string; proveedor: string; cambios: string[]; avisos: string[] };
    try {
      resumen = await this.dataSource.transaction(async (manager) => {
        const e = await manager.findOne(EntradaFacturaTienda, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!e) throw new Error('La entrada no existe.');
        const guardadas = await manager.find(EntradaFacturaTiendaLinea, { where: { entradaId: id } });
        const nuevas = new Map(dto.lineas.map((l) => [l.varianteId, l]));
        if (nuevas.size !== dto.lineas.length || nuevas.size !== guardadas.length || guardadas.some((l) => !nuevas.has(l.varianteId))) {
          throw new Error('Deben venir todos los productos de la entrada, ni más ni menos.');
        }
        const unidadesHoy = new Map<string, string>(
          (await manager.query(`SELECT id, COALESCE(unidad_venta, 'par') AS unidad FROM variantes_producto WHERE id = ANY($1::uuid[])`, [guardadas.map((l) => l.varianteId)])).map((r: { id: string; unidad: string }) => [r.id, r.unidad]),
        );
        const filas = guardadas.map((l) => {
          const n = nuevas.get(l.varianteId)!;
          const unidadAntes = unidadesHoy.get(l.varianteId) ?? 'par';
          return { l, cantidad: n.cantidad, costo: redondear(n.costo), unidadAntes, unidad: n.unidad && esUnidadVenta(n.unidad) ? n.unidad : unidadAntes };
        });
        const monto = Number(e.monto);
        const paresTotal = filas.reduce((t, f) => t + f.cantidad, 0);
        const suma = sumaDeLineas(filas);
        if (!totalCuadra(suma, monto, paresTotal)) {
          throw new Error(`La suma de los productos (₡${suma.toFixed(2)}) no coincide con el total de la factura sin IVA (₡${monto.toFixed(2)}). Ajuste los costos.`);
        }
        const cambiadas = filas.filter((f) => f.cantidad !== f.l.cantidad || f.l.costo === null || Math.abs(f.costo - Number(f.l.costo)) > 0.004 || f.unidad !== f.unidadAntes);
        if (!cambiadas.length) throw new Error('No hay cambios que guardar.');
        const cambios: string[] = [];
        const avisos: string[] = [];
        const nombreUnidad = (u: string): string => (esUnidadVenta(u) ? NOMBRE_UNIDAD[u].singular : u);
        for (const f of cambiadas) {
          if (f.unidad !== f.unidadAntes) {
            // La unidad es del producto (todas las tiendas); no mueve existencias ni dinero.
            await manager.query(`UPDATE variantes_producto SET unidad_venta = $2 WHERE id = $1`, [f.l.varianteId, f.unidad]);
            cambios.push(`${f.l.codigo} unidad de venta ${nombreUnidad(f.unidadAntes)} → ${nombreUnidad(f.unidad)}`);
          }
          const soloUnidad = f.cantidad === f.l.cantidad && f.l.costo !== null && Math.abs(f.costo - Number(f.l.costo)) <= 0.004;
          if (soloUnidad) continue;
          const stock = await manager.findOne(StockUbicacion, { where: { ubicacionId: e.ubicacionId, varianteId: f.l.varianteId }, lock: { mode: 'pessimistic_write' } });
          const costoViejo = f.l.costo === null ? null : Number(f.l.costo);
          const r = calcularCorreccionLinea(
            { codigo: f.l.codigo, cantidad: f.l.cantidad, costo: costoViejo, costoAntes: f.l.costoAntes === null ? null : Number(f.l.costoAntes), costoDespues: f.l.costoDespues === null ? null : Number(f.l.costoDespues), existenciaAntes: f.l.existenciaAntes },
            f.cantidad,
            f.costo,
            stock?.cantidad ?? 0,
            stock?.costoPromedio ? Number(stock.costoPromedio) : null,
          );
          if (r.delta !== 0) {
            await this.inventario.registrarMovimientoEnTransaccion(manager, {
              ubicacionId: e.ubicacionId,
              varianteId: f.l.varianteId,
              tipo: TipoMovimientoInventario.AJUSTE_CONTEO,
              cantidad: r.delta,
              referenciaTipo: 'correccion_entrada_factura',
              referenciaId: e.id,
              creadoPorId: usuarioId,
            });
          }
          if (r.nuevoPromedio !== null) await manager.update(StockUbicacion, { ubicacionId: e.ubicacionId, varianteId: f.l.varianteId }, { costoPromedio: r.nuevoPromedio.toFixed(2) });
          if (r.motivoSinPromedio) avisos.push(r.motivoSinPromedio);
          await manager.update(EntradaFacturaTiendaLinea, { id: f.l.id }, {
            cantidad: f.cantidad,
            costo: f.costo.toFixed(2),
            ...(r.nuevoPromedio !== null ? { costoDespues: r.nuevoPromedio.toFixed(2) } : {}),
            cantidadOriginal: f.l.cantidadOriginal ?? f.l.cantidad,
            costoOriginal: f.l.costoOriginal ?? f.l.costo,
          });
          cambios.push(textoCorreccionLinea(f.l.codigo, { cantidad: f.l.cantidad, costo: costoViejo }, { cantidad: f.cantidad, costo: f.costo }));
        }
        await manager.update(EntradaFacturaTienda, { id: e.id }, { corregidaEn: new Date(), corregidaPorId: usuarioId, correccionMotivo: motivo.slice(0, 200) });
        return { ubicacionId: e.ubicacionId, numero: e.numeroFactura, proveedor: e.proveedorNombre, cambios, avisos };
      });
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(err instanceof Error ? err.message : 'No se pudo corregir la entrada.');
    }
    const u = await this.dataSource.getRepository(Usuario).findOne({ where: { id: usuarioId }, select: { id: true, email: true } });
    const detalle = `Factura ${resumen.numero} de ${resumen.proveedor} corregida: ${resumen.cambios.join('; ')}. Motivo: ${motivo}`;
    await this.bitacora.registrar({ accion: 'inventario_tienda_factura_corregida', usuarioId, usuarioEmail: u?.email ?? '', objetivo: resumen.numero, detalle: detalle.slice(0, 500) });
    await this.actividad.registrarPanel({ ubicacionId: resumen.ubicacionId, usuarioId, tipo: 'entrada_corregida', detalle });
    return { ok: true, avisos: resumen.avisos };
  }

  // La foto se sube aparte (la terminal la guarda hasta que el servidor ya tiene la entrada).
  async guardarFoto(usuario: UsuarioConPermisos, id: string, foto: string): Promise<{ ok: true }> {
    const e = await this.dataSource.getRepository(EntradaFacturaTienda).findOne({ where: { id }, select: { id: true, ubicacionId: true } });
    if (!e) throw new NotFoundException('La entrada todavía no está en el servidor.');
    await this.exigirPermisoYTienda(usuario, e.ubicacionId);
    if (typeof foto !== 'string' || foto.length > FOTO_MAX_CARACTERES || !FOTO_FORMATO.test(foto)) throw new BadRequestException('La foto no es válida o es demasiado grande.');
    await this.dataSource.query(`UPDATE entradas_factura_tienda SET foto = $2 WHERE id = $1`, [id, foto]);
    return { ok: true };
  }

  async foto(usuario: UsuarioConPermisos, id: string): Promise<{ foto: string | null }> {
    const [e] = await this.dataSource.query(`SELECT ubicacion_id AS "ubicacionId", foto FROM entradas_factura_tienda WHERE id = $1`, [id]);
    if (!e) throw new NotFoundException('La entrada no existe.');
    await this.exigirPermisoYTienda(usuario, e.ubicacionId);
    return { foto: e.foto ?? null };
  }

  // Historial para la oficina (Panel de tiendas → Inventario): cada factura con sus productos, lo que había antes y lo que se aplicó.
  // Filtra por la fecha en que se registró (hora de Costa Rica), tienda y un texto (proveedor, número de factura, código o color).
  async historial(f: { desde?: string; hasta?: string; ubicacionId?: string; texto?: string }) {
    const fecha = (v: string | undefined, nombre: string): string | null => {
      if (!v) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new BadRequestException(`La fecha «${nombre}» no es válida.`);
      return v;
    };
    const desde = fecha(f.desde, 'desde');
    const hasta = fecha(f.hasta, 'hasta');
    if (desde && hasta && desde > hasta) throw new BadRequestException('La fecha «desde» no puede ser posterior a «hasta».');
    if (f.ubicacionId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(f.ubicacionId)) throw new BadRequestException('La tienda no es válida.');
    const texto = f.texto?.trim().slice(0, 80) ?? '';
    const patron = texto ? `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const entradas = await this.dataSource.query(
      `SELECT e.id, e.ubicacion_id AS "ubicacionId", ub.nombre AS tienda, ub.codigo AS "tiendaCodigo", e.proveedor_nombre AS proveedor, e.numero_factura AS "numeroFactura",
              e.fecha::text AS fecha, e.monto::float8 AS monto, e.nota, (e.foto IS NOT NULL) AS "tieneFoto", e.creado_en AS "creadoEn", u.nombre AS usuario,
              e.corregida_en AS "corregidaEn", e.correccion_motivo AS "correccionMotivo",
              EXISTS (SELECT 1 FROM entrada_factura_tienda_lineas l JOIN variantes_producto v ON v.id = l.variante_id JOIN productos p ON p.id = v.producto_id WHERE l.entrada_id = e.id AND p.es_prueba) AS prueba
       FROM entradas_factura_tienda e
       JOIN ubicaciones ub ON ub.id = e.ubicacion_id
       LEFT JOIN usuarios u ON u.id = e.creada_por_id
       WHERE ($1::date IS NULL OR (e.creado_en AT TIME ZONE 'America/Costa_Rica')::date >= $1::date)
         AND ($2::date IS NULL OR (e.creado_en AT TIME ZONE 'America/Costa_Rica')::date <= $2::date)
         AND ($3::uuid IS NULL OR e.ubicacion_id = $3::uuid)
         AND ($4::text IS NULL OR e.proveedor_nombre ILIKE $4 OR e.numero_factura ILIKE $4
              OR EXISTS (SELECT 1 FROM entrada_factura_tienda_lineas l WHERE l.entrada_id = e.id AND (l.codigo ILIKE $4 OR l.color ILIKE $4)))
       ORDER BY e.creado_en DESC LIMIT 300`,
      [desde, hasta, f.ubicacionId ?? null, patron],
    );
    return this.conLineas(entradas);
  }

  // Agrega a cada entrada sus productos: pares, existencia anterior, costo y precios (antes y después).
  private async conLineas<T extends { id: string }>(entradas: T[]) {
    if (!entradas.length) return [];
    const lineas = await this.dataSource.query(
      `SELECT l.entrada_id AS "entradaId", l.variante_id AS "varianteId", l.codigo, l.color, p.nombre, l.cantidad::int AS pares,
              l.existencia_antes AS "existenciaAntes", l.costo::float8 AS costo, l.costo_antes::float8 AS "costoAntes", l.costo_despues::float8 AS "costoDespues",
              l.precio_1::float8 AS precio1, l.precio_2::float8 AS precio2, l.precio_3::float8 AS precio3,
              l.precio_1_antes::float8 AS "precio1Antes", l.precio_2_antes::float8 AS "precio2Antes", l.precio_3_antes::float8 AS "precio3Antes",
              COALESCE(v.unidad_venta, 'par') AS unidad, l.cantidad_original AS "paresOriginal", l.costo_original::float8 AS "costoOriginal"
       FROM entrada_factura_tienda_lineas l
       LEFT JOIN variantes_producto v ON v.id = l.variante_id LEFT JOIN productos p ON p.id = v.producto_id
       WHERE l.entrada_id = ANY($1::uuid[]) ORDER BY l.codigo, l.color`,
      [entradas.map((e) => e.id)],
    );
    const porEntrada = new Map<string, unknown[]>();
    for (const l of lineas as Array<{ entradaId: string }>) porEntrada.set(l.entradaId, [...(porEntrada.get(l.entradaId) ?? []), l]);
    return entradas.map((e) => ({ ...e, lineas: porEntrada.get(e.id) ?? [] }));
  }

  async fotoHistorial(id: string): Promise<{ foto: string | null }> {
    const [e] = await this.dataSource.query(`SELECT foto FROM entradas_factura_tienda WHERE id = $1`, [id]);
    if (!e) throw new NotFoundException('La entrada no existe.');
    return { foto: e.foto ?? null };
  }

  // Últimas entradas de una tienda (sin la foto), con sus productos para poder reimprimir el comprobante.
  async listar(usuario: UsuarioConPermisos, ubicacionId: string) {
    await this.exigirPermisoYTienda(usuario, ubicacionId);
    const entradas = await this.dataSource.query(
      `SELECT e.id, e.proveedor_nombre AS "proveedor", e.numero_factura AS "numeroFactura", e.fecha::text AS fecha, e.monto::float8 AS monto,
              e.nota, (e.foto IS NOT NULL) AS "tieneFoto", e.creado_en AS "creadoEn", u.nombre AS "usuario",
              (SELECT COALESCE(SUM(l.cantidad), 0)::int FROM entrada_factura_tienda_lineas l WHERE l.entrada_id = e.id) AS pares
       FROM entradas_factura_tienda e LEFT JOIN usuarios u ON u.id = e.creada_por_id
       WHERE e.ubicacion_id = $1 ORDER BY e.creado_en DESC LIMIT 30`,
      [ubicacionId],
    );
    return this.conLineas(entradas);
  }
}
