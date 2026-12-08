import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { ContabilidadService } from '../../contabilidad/contabilidad.service.js';
import { CuentaBancaria } from '../../pagos/cuenta-bancaria.entity.js';
import { Ubicacion } from '../../ubicaciones/ubicacion.entity.js';
import { Usuario } from '../../usuarios/usuario.entity.js';
import { Rol } from '../../common/enums/rol.enum.js';
import { hoyISO } from '../../common/utils/fecha.util.js';
import { ActividadTiendaService } from '../../actividad-tienda/actividad-tienda.service.js';
import { PosCaja } from '../pos-caja.entity.js';
import { CATEGORIAS_GASTO, CUENTA_TIENDA, CUENTAS_TIENDA, type LineaTienda, consolidarLineas } from './cuentas-tienda.js';
import { cambiosDeGasto, detalleDeCorreccion } from './gasto-edicion.util.js';
import { PosDeposito, PosGasto, TiendaAsiento, TiendaAsientoLinea } from './libro-tienda.entities.js';

const ZONA = 'America/Costa_Rica';
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const cent = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

// Estados de gasto que sacan efectivo de la gaveta en el cierre. Los gastos con constancia (1.49.0 en adelante) NO descuentan.
export const ESTADOS_GASTO_QUE_DESCUENTAN = "('pendiente', 'aprobado')";

@Injectable()
export class LibroTiendaService {
  constructor(
    @InjectRepository(TiendaAsiento) private readonly asientoRepo: Repository<TiendaAsiento>,
    @InjectRepository(PosGasto) private readonly gastoRepo: Repository<PosGasto>,
    @InjectRepository(PosDeposito) private readonly depositoRepo: Repository<PosDeposito>,
    @InjectRepository(PosCaja) private readonly cajaRepo: Repository<PosCaja>,
    @InjectRepository(CuentaBancaria) private readonly bancoRepo: Repository<CuentaBancaria>,
    @InjectRepository(Ubicacion) private readonly ubicacionRepo: Repository<Ubicacion>,
    @InjectRepository(Usuario) private readonly usuarioRepo: Repository<Usuario>,
    private readonly contabilidad: ContabilidadService,
    private readonly dataSource: DataSource,
    private readonly actividad: ActividadTiendaService,
  ) {}

  // ---------------------------------------------------------------- Asientos (núcleo)

  // Graba el asiento de la tienda y su consolidación en el libro de la empresa, en la misma transacción.
  // origenTipo/origenId son los mismos en los dos libros (así una reversa de la empresa también ubica la tienda).
  // Si el mes ya está cerrado, el asiento va a la fecha de hoy y la descripción recuerda la fecha original.
  async asentarEnTransaccion(
    manager: EntityManager,
    p: { ubicacionId: string; fecha: string; descripcion: string; origenTipo: string; origenId: string | null; usuarioId: string | null; lineas: LineaTienda[] },
  ): Promise<TiendaAsiento> {
    let empresa;
    try {
      empresa = consolidarLineas(p.lineas);
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'El asiento de la tienda no es válido.');
    }
    let fecha = p.fecha;
    let descripcion = p.descripcion;
    if (await this.contabilidad.estaCerrado(manager, fecha)) {
      descripcion = `${descripcion} (de ${fecha})`;
      fecha = hoyISO();
    }
    const asientoEmpresa = await this.contabilidad.registrarAsientoEnTransaccion(manager, {
      fecha,
      descripcion: descripcion.slice(0, 255),
      origenTipo: p.origenTipo,
      origenId: p.origenId ?? undefined,
      lineas: empresa,
    });
    const asiento = manager.create(TiendaAsiento, {
      ubicacionId: p.ubicacionId,
      fecha,
      descripcion: descripcion.slice(0, 255),
      origenTipo: p.origenTipo,
      origenId: p.origenId,
      asientoEmpresaId: asientoEmpresa.id,
      creadoPorId: p.usuarioId,
      lineas: p.lineas.map((l, i) =>
        manager.create(TiendaAsientoLinea, {
          cuenta: l.cuenta,
          cuentaEmpresa: empresa[i].codigoCuenta,
          debe: cent(Number(l.debe ?? 0)).toFixed(2),
          haber: cent(Number(l.haber ?? 0)).toFixed(2),
        }),
      ),
    });
    return manager.save(TiendaAsiento, asiento);
  }

  // Reversa el libro de la tienda de un origen: un asiento inverso por cada asiento original que aún no tenga reversa.
  // La reversa en el libro de la empresa la hace quien llama (con los mismos origenTipo/origenId).
  async reversarEnTransaccion(manager: EntityManager, origenTipo: string, origenId: string, motivo: string): Promise<void> {
    const originales = await manager.find(TiendaAsiento, { where: { origenTipo, origenId }, relations: { lineas: true } });
    for (const a of originales) {
      const yaRevertido = await manager.exists(TiendaAsiento, { where: { origenTipo: 'reversa', origenId: a.id } });
      if (yaRevertido) continue;
      const inverso = manager.create(TiendaAsiento, {
        ubicacionId: a.ubicacionId,
        fecha: hoyISO(),
        descripcion: `Reversa de «${a.descripcion}» — ${motivo.trim()}`.slice(0, 255),
        origenTipo: 'reversa',
        origenId: a.id,
        asientoEmpresaId: null,
        creadoPorId: null,
        lineas: a.lineas.map((l) =>
          manager.create(TiendaAsientoLinea, { cuenta: l.cuenta, cuentaEmpresa: l.cuentaEmpresa, debe: l.haber, haber: l.debe }),
        ),
      });
      await manager.save(TiendaAsiento, inverso);
    }
  }

  // ---------------------------------------------------------------- Cierre de caja: diferencias

  // Lleva el faltante o sobrante del cierre al libro de la tienda y al de la empresa.
  async asentarDiferenciaCierre(manager: EntityManager, ubicacionId: string, cajaId: string, fecha: string, diferencia: number): Promise<void> {
    if (diferencia === 0) return;
    const monto = Math.abs(diferencia);
    const lineas: LineaTienda[] =
      diferencia < 0
        ? [{ cuenta: CUENTA_TIENDA.FALTANTES, debe: monto }, { cuenta: CUENTA_TIENDA.GAVETA, haber: monto }]
        : [{ cuenta: CUENTA_TIENDA.GAVETA, debe: monto }, { cuenta: CUENTA_TIENDA.SOBRANTES, haber: monto }];
    await this.asentarEnTransaccion(manager, {
      ubicacionId,
      fecha,
      descripcion: `${diferencia < 0 ? 'Faltante' : 'Sobrante'} del cierre de caja`,
      origenTipo: 'pos_caja',
      origenId: cajaId,
      usuarioId: null,
      lineas,
    });
  }

  // Efectivo que sale o entra de la gaveta de una caja por gastos y depósitos (lo que suma el cierre).
  async movimientosDeCaja(manager: EntityManager, cajaId: string): Promise<{ gastos: number; depositos: number }> {
    const [g] = await manager.query(`SELECT COALESCE(SUM(monto), 0)::float8 AS n FROM pos_gastos WHERE caja_id = $1 AND estado IN ${ESTADOS_GASTO_QUE_DESCUENTAN}`, [cajaId]);
    const [d] = await manager.query(`SELECT COALESCE(SUM(monto), 0)::float8 AS n FROM pos_depositos WHERE caja_id = $1`, [cajaId]);
    return { gastos: cent(Number(g.n)), depositos: cent(Number(d.n)) };
  }

  // ---------------------------------------------------------------- Gastos

  private async exigirTienda(usuario: { id: string; rol: string }, ubicacionId: string): Promise<void> {
    if (usuario.rol !== Rol.ENCARGADO_TIENDA) return;
    const u = await this.usuarioRepo.findOne({ where: { id: usuario.id }, select: { id: true, ubicacionId: true } });
    if (!u?.ubicacionId || u.ubicacionId !== ubicacionId) throw new ForbiddenException('Esa no es la tienda asignada a su cuenta.');
  }

  // Con el modo de prueba encendido, los gastos y depósitos no se registran: no deben tocar los libros.
  private async exigirModoReal(): Promise<void> {
    const [cfg] = await this.dataSource.query(`SELECT modo_prueba AS "modoPrueba" FROM pos_configuracion WHERE id = 'general'`);
    if (cfg?.modoPrueba) throw new BadRequestException('Con el modo de prueba encendido no se registran gastos ni depósitos.');
  }

  private async cajaAbierta(ubicacionId: string): Promise<PosCaja> {
    const caja = await this.cajaRepo.findOne({ where: { ubicacionId, cerradaEn: IsNull() }, order: { abiertaEn: 'DESC' } });
    if (!caja) throw new BadRequestException('Abra la caja antes de registrar un gasto o un depósito: sale de la gaveta de la caja.');
    if (caja.esPrueba) throw new BadRequestException('En una caja de prueba no se registran gastos ni depósitos.');
    return caja;
  }

  // Gasto con constancia: queda anotado con proveedor y factura, pero no genera asiento ni descuenta del efectivo esperado
  // (decisión de la empresa, 30-nov-2026; revisar en auditoría).
  async registrarGasto(
    usuario: { id: string; rol: string },
    dto: { ubicacionId: string; categoria: string; monto: number; descripcion: string; proveedor: string; numeroFactura: string; fechaFactura?: string },
  ): Promise<PosGasto> {
    await this.exigirTienda(usuario, dto.ubicacionId);
    await this.exigirModoReal();
    if (!(CATEGORIAS_GASTO as readonly string[]).includes(dto.categoria)) throw new BadRequestException('La categoría del gasto no es válida.');
    if (!(dto.monto > 0)) throw new BadRequestException('El monto del gasto debe ser mayor que cero.');
    const proveedor = dto.proveedor?.trim();
    const numeroFactura = dto.numeroFactura?.trim();
    if (!proveedor) throw new BadRequestException('Indique el proveedor del gasto.');
    if (!numeroFactura) throw new BadRequestException('Indique el número de la factura del gasto.');
    if (dto.fechaFactura && !FECHA.test(dto.fechaFactura)) throw new BadRequestException('La fecha de la factura no es válida.');
    const caja = await this.cajaAbierta(dto.ubicacionId);
    const gasto = this.gastoRepo.create({
      ubicacionId: dto.ubicacionId,
      cajaId: caja.id,
      fecha: hoyISO(),
      categoria: dto.categoria,
      proveedor: proveedor.slice(0, 120),
      numeroFactura: numeroFactura.slice(0, 60),
      fechaFactura: dto.fechaFactura || null,
      monto: cent(dto.monto).toFixed(2),
      descripcion: dto.descripcion.trim().slice(0, 200),
      estado: 'constancia',
      registradoPorId: usuario.id,
    });
    return this.gastoRepo.save(gasto);
  }

  // Corrige un gasto con constancia (solo administración). No toca asientos ni el cierre: la constancia no los tiene.
  async editarGastoConstancia(
    usuarioId: string,
    id: string,
    dto: { categoria: string; monto: number; descripcion: string; proveedor: string; numeroFactura: string; fechaFactura?: string; motivo: string },
  ): Promise<PosGasto> {
    const g = await this.gastoRepo.findOne({ where: { id } });
    if (!g) throw new NotFoundException('El gasto no existe.');
    if (g.estado !== 'constancia') throw new BadRequestException('Solo se pueden corregir los gastos registrados como constancia.');
    if (!(CATEGORIAS_GASTO as readonly string[]).includes(dto.categoria)) throw new BadRequestException('La categoría del gasto no es válida.');
    if (!(dto.monto > 0)) throw new BadRequestException('El monto del gasto debe ser mayor que cero.');
    const proveedor = dto.proveedor?.trim();
    const numeroFactura = dto.numeroFactura?.trim();
    const descripcion = dto.descripcion?.trim();
    const motivo = dto.motivo?.trim();
    if (!proveedor) throw new BadRequestException('Indique el proveedor del gasto.');
    if (!numeroFactura) throw new BadRequestException('Indique el número de la factura del gasto.');
    if (!descripcion || descripcion.length < 3) throw new BadRequestException('Describa el gasto en al menos 3 letras.');
    if (!motivo || motivo.length < 5) throw new BadRequestException('Escriba el motivo de la corrección.');
    if (dto.fechaFactura && !FECHA.test(dto.fechaFactura)) throw new BadRequestException('La fecha de la factura no es válida.');
    const nombreCategoria = (c: string) => CUENTAS_TIENDA[c]?.nombre?.replace(/^Gasto: /, '') ?? c;
    const antes = { categoria: g.categoria, proveedor: g.proveedor ?? '', numeroFactura: g.numeroFactura ?? '', fechaFactura: g.fechaFactura ?? null, monto: Number(g.monto), descripcion: g.descripcion };
    const despues = { categoria: dto.categoria, proveedor: proveedor.slice(0, 120), numeroFactura: numeroFactura.slice(0, 60), fechaFactura: dto.fechaFactura || null, monto: cent(dto.monto), descripcion: descripcion.slice(0, 200) };
    const cambios = cambiosDeGasto(antes, despues, nombreCategoria);
    if (!cambios.length) throw new BadRequestException('No hay cambios que guardar.');
    await this.gastoRepo.update(g.id, { ...despues, monto: despues.monto.toFixed(2) });
    const tienda = (await this.ubicacionRepo.findOne({ where: { id: g.ubicacionId } }))?.nombre ?? 'la tienda';
    await this.actividad.registrarPanel({ ubicacionId: g.ubicacionId, usuarioId, tipo: 'gasto_corregido', detalle: detalleDeCorreccion(tienda, despues.numeroFactura, cambios, motivo) });
    return this.gastoRepo.findOneOrFail({ where: { id: g.id } });
  }

  async aprobarGasto(usuarioId: string, id: string): Promise<PosGasto> {
    return this.dataSource.transaction(async (manager) => {
      const g = await manager.findOne(PosGasto, { where: { id } });
      if (!g) throw new NotFoundException('El gasto no existe.');
      if (g.estado === 'constancia') throw new BadRequestException('Este gasto es solo constancia: no se aprueba ni genera asiento.');
      if (g.estado !== 'pendiente') throw new BadRequestException(`Este gasto ya está ${g.estado === 'aprobado' ? 'aprobado' : 'rechazado'}.`);
      const monto = Number(g.monto);
      const asiento = await this.asentarEnTransaccion(manager, {
        ubicacionId: g.ubicacionId,
        fecha: g.fecha,
        descripcion: `Gasto de tienda: ${g.descripcion}`,
        origenTipo: 'pos_gasto',
        origenId: g.id,
        usuarioId,
        lineas: [{ cuenta: g.categoria, debe: monto }, { cuenta: CUENTA_TIENDA.GAVETA, haber: monto }],
      });
      await manager.update(PosGasto, g.id, { estado: 'aprobado', aprobadoPorId: usuarioId, aprobadoEn: new Date(), asientoId: asiento.id });
      return manager.findOneOrFail(PosGasto, { where: { id: g.id } });
    });
  }

  async rechazarGasto(usuarioId: string, id: string, motivo: string): Promise<PosGasto> {
    if (!motivo.trim()) throw new BadRequestException('Escriba el motivo del rechazo.');
    const g = await this.gastoRepo.findOne({ where: { id } });
    if (!g) throw new NotFoundException('El gasto no existe.');
    if (g.estado === 'constancia') throw new BadRequestException('Este gasto es solo constancia: no se aprueba ni se rechaza.');
    if (g.estado !== 'pendiente') throw new BadRequestException('Solo se puede rechazar un gasto pendiente.');
    await this.gastoRepo.update(g.id, { estado: 'rechazado', aprobadoPorId: usuarioId, aprobadoEn: new Date(), motivoRechazo: motivo.trim().slice(0, 200) });
    return this.gastoRepo.findOneOrFail({ where: { id: g.id } });
  }

  async listarGastos(f: { ubicacionId?: string; desde?: string; hasta?: string; estado?: string }) {
    const qb = this.gastoRepo.createQueryBuilder('g').leftJoinAndSelect('g.ubicacion', 'u').orderBy('g.fecha', 'DESC').addOrderBy('g.creadoEn', 'DESC').limit(500);
    if (f.ubicacionId) qb.andWhere('g.ubicacion_id = :u', { u: f.ubicacionId });
    if (f.desde && FECHA.test(f.desde)) qb.andWhere('g.fecha >= :d', { d: f.desde });
    if (f.hasta && FECHA.test(f.hasta)) qb.andWhere('g.fecha <= :h', { h: f.hasta });
    if (f.estado) qb.andWhere('g.estado = :e', { e: f.estado });
    // Los gastos con constancia no son del libro (no tienen asiento): se ven en su propia lista.
    qb.andWhere("g.estado <> 'constancia'");
    const filas = await qb.getMany();
    const porCategoria = new Map<string, number>();
    for (const g of filas) if (g.estado !== 'rechazado') porCategoria.set(g.categoria, cent((porCategoria.get(g.categoria) ?? 0) + Number(g.monto)));
    return {
      gastos: filas.map((g) => ({ id: g.id, fecha: g.fecha, tienda: g.ubicacion?.nombre, categoria: g.categoria, proveedor: g.proveedor, numeroFactura: g.numeroFactura, monto: Number(g.monto), descripcion: g.descripcion, estado: g.estado, motivoRechazo: g.motivoRechazo })),
      total: cent(filas.filter((g) => g.estado !== 'rechazado').reduce((a, g) => a + Number(g.monto), 0)),
      porCategoria: [...porCategoria.entries()].map(([categoria, monto]) => ({ categoria, nombre: CUENTAS_TIENDA[categoria]?.nombre ?? categoria, monto })),
    };
  }

  // Gastos con constancia (solo registro: sin asiento ni efecto en el cierre), para el Panel de tiendas.
  async listarConstancias(f: { ubicacionId?: string; desde?: string; hasta?: string; texto?: string }) {
    const qb = this.gastoRepo
      .createQueryBuilder('g')
      .leftJoinAndSelect('g.ubicacion', 'u')
      .where("g.estado = 'constancia'")
      .orderBy('g.fecha', 'DESC')
      .addOrderBy('g.creadoEn', 'DESC')
      .limit(500);
    if (f.ubicacionId) qb.andWhere('g.ubicacion_id = :u', { u: f.ubicacionId });
    if (f.desde && FECHA.test(f.desde)) qb.andWhere('g.fecha >= :d', { d: f.desde });
    if (f.hasta && FECHA.test(f.hasta)) qb.andWhere('g.fecha <= :h', { h: f.hasta });
    const texto = f.texto?.trim();
    if (texto) qb.andWhere("(g.proveedor ILIKE :t OR g.numero_factura ILIKE :t OR g.descripcion ILIKE :t)", { t: `%${texto.replace(/[%_\\]/g, (c) => `\\${c}`)}%` });
    const filas = await qb.getMany();
    const ids = [...new Set(filas.map((g) => g.registradoPorId))];
    const usuarios = ids.length ? await this.usuarioRepo.find({ where: { id: In(ids) }, select: { id: true, nombre: true } }) : [];
    const nombres = new Map(usuarios.map((u) => [u.id, u.nombre]));
    const porProveedor = new Map<string, number>();
    for (const g of filas) porProveedor.set(g.proveedor ?? 'Sin proveedor', cent((porProveedor.get(g.proveedor ?? 'Sin proveedor') ?? 0) + Number(g.monto)));
    return {
      gastos: filas.map((g) => ({
        id: g.id,
        fecha: g.fecha,
        creadoEn: g.creadoEn,
        tienda: g.ubicacion?.nombre,
        categoria: g.categoria,
        categoriaNombre: CUENTAS_TIENDA[g.categoria]?.nombre?.replace(/^Gasto: /, '') ?? g.categoria,
        proveedor: g.proveedor,
        numeroFactura: g.numeroFactura,
        fechaFactura: g.fechaFactura,
        monto: Number(g.monto),
        descripcion: g.descripcion,
        registradoPor: nombres.get(g.registradoPorId) ?? null,
      })),
      total: cent(filas.reduce((a, g) => a + Number(g.monto), 0)),
      porProveedor: [...porProveedor.entries()].map(([proveedor, monto]) => ({ proveedor, monto })).sort((a, b) => b.monto - a.monto),
    };
  }

  // ---------------------------------------------------------------- Depósitos

  async registrarDeposito(
    usuario: { id: string; rol: string },
    dto: { ubicacionId: string; monto: number; cuentaBancariaId: string; referencia?: string },
  ): Promise<PosDeposito> {
    await this.exigirTienda(usuario, dto.ubicacionId);
    await this.exigirModoReal();
    if (!(dto.monto > 0)) throw new BadRequestException('El monto del depósito debe ser mayor que cero.');
    const banco = await this.bancoRepo.findOne({ where: { id: dto.cuentaBancariaId }, relations: { cuentaContable: true } });
    if (!banco || !banco.activa || !banco.cuentaContable) throw new BadRequestException('La cuenta bancaria no existe o no está activa.');
    const caja = await this.cajaAbierta(dto.ubicacionId);
    const monto = cent(dto.monto);
    return this.dataSource.transaction(async (manager) => {
      const asiento = await this.asentarEnTransaccion(manager, {
        ubicacionId: dto.ubicacionId,
        fecha: hoyISO(),
        descripcion: `Depósito a ${banco.nombre}${dto.referencia?.trim() ? ` (${dto.referencia.trim()})` : ''}`,
        origenTipo: 'pos_deposito',
        origenId: null,
        usuarioId: usuario.id,
        lineas: [
          { cuenta: CUENTA_TIENDA.BANCOS_TIENDA, debe: monto, cuentaEmpresa: banco.cuentaContable.codigo },
          { cuenta: CUENTA_TIENDA.GAVETA, haber: monto },
        ],
      });
      const deposito = manager.create(PosDeposito, {
        ubicacionId: dto.ubicacionId,
        cajaId: caja.id,
        fecha: asiento.fecha,
        monto: monto.toFixed(2),
        cuentaBancariaId: banco.id,
        referencia: dto.referencia?.trim() || null,
        registradoPorId: usuario.id,
        asientoId: asiento.id,
      });
      return manager.save(PosDeposito, deposito);
    });
  }

  async listarDepositos(f: { ubicacionId?: string; desde?: string; hasta?: string }) {
    const qb = this.depositoRepo.createQueryBuilder('d').leftJoinAndSelect('d.ubicacion', 'u').orderBy('d.fecha', 'DESC').addOrderBy('d.creadoEn', 'DESC').limit(500);
    if (f.ubicacionId) qb.andWhere('d.ubicacion_id = :u', { u: f.ubicacionId });
    if (f.desde && FECHA.test(f.desde)) qb.andWhere('d.fecha >= :d', { d: f.desde });
    if (f.hasta && FECHA.test(f.hasta)) qb.andWhere('d.fecha <= :h', { h: f.hasta });
    const filas = await qb.getMany();
    const bancos = await this.bancoRepo.find();
    const nombre = new Map(bancos.map((b) => [b.id, b.nombre]));
    return {
      depositos: filas.map((d) => ({ id: d.id, fecha: d.fecha, tienda: d.ubicacion?.nombre, banco: nombre.get(d.cuentaBancariaId) ?? '—', referencia: d.referencia, monto: Number(d.monto) })),
      total: cent(filas.reduce((a, d) => a + Number(d.monto), 0)),
    };
  }

  // ---------------------------------------------------------------- Ingresos, libro y verificación

  // Ingresos por día: lo cobrado en caja por medio de pago y los sobrantes del cierre (faltantes aparte).
  async ingresos(f: { ubicacionId: string; desde?: string; hasta?: string }) {
    const desde = f.desde && FECHA.test(f.desde) ? f.desde : null;
    const hasta = f.hasta && FECHA.test(f.hasta) ? f.hasta : null;
    const cobros: Array<{ dia: string; medio: string; monto: number }> = await this.dataSource.query(
      `SELECT to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') AS dia, p.medio, SUM(p.monto)::float8 AS monto
       FROM pos_pagos p JOIN pos_ventas v ON v.id = p.venta_id
       WHERE v.ubicacion_id = $1 AND v.estado = 'vigente' AND NOT v.es_prueba
         AND ($2::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') >= $2)
         AND ($3::text IS NULL OR to_char(v.fecha AT TIME ZONE '${ZONA}', 'YYYY-MM-DD') <= $3)
       GROUP BY 1, 2`,
      [f.ubicacionId, desde, hasta],
    );
    const movimientos: Array<{ fecha: string; cuenta: string; monto: number }> = await this.dataSource.query(
      `SELECT a.fecha::text AS fecha, l.cuenta, SUM(l.haber - l.debe)::float8 AS monto
       FROM tienda_asiento_lineas l JOIN tienda_asientos a ON a.id = l.asiento_id
       WHERE a.ubicacion_id = $1 AND l.cuenta IN ('4200', '5440')
         AND ($2::text IS NULL OR a.fecha >= $2::date) AND ($3::text IS NULL OR a.fecha <= $3::date)
       GROUP BY 1, 2`,
      [f.ubicacionId, desde, hasta],
    );
    type Columnas = { efectivo: number; tarjeta: number; sinpe: number; transferencia: number; sobrantes: number; faltantes: number };
    const dias = new Map<string, Columnas>();
    const fila = (dia: string): Columnas => {
      if (!dias.has(dia)) dias.set(dia, { efectivo: 0, tarjeta: 0, sinpe: 0, transferencia: 0, sobrantes: 0, faltantes: 0 });
      return dias.get(dia)!;
    };
    for (const c of cobros) {
      const medio = c.medio as 'efectivo' | 'tarjeta' | 'sinpe' | 'transferencia';
      fila(c.dia)[medio] = cent(fila(c.dia)[medio] + Number(c.monto));
    }
    for (const m of movimientos) {
      if (m.cuenta === '4200') fila(m.fecha).sobrantes = cent(fila(m.fecha).sobrantes + Number(m.monto));
      else fila(m.fecha).faltantes = cent(fila(m.fecha).faltantes - Number(m.monto));
    }
    const filas = [...dias.entries()]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([dia, v]) => ({ dia, ...v, total: cent(v.efectivo + v.tarjeta + v.sinpe + v.transferencia + v.sobrantes) }));
    const suma = (k: keyof Columnas | 'total') => cent(filas.reduce((a, r) => a + r[k], 0));
    return { dias: filas, totales: { efectivo: suma('efectivo'), tarjeta: suma('tarjeta'), sinpe: suma('sinpe'), transferencia: suma('transferencia'), sobrantes: suma('sobrantes'), faltantes: suma('faltantes'), total: suma('total') } };
  }

  // Libro de la tienda: sus asientos en el rango y el saldo de cada cuenta.
  async libro(f: { ubicacionId: string; desde?: string; hasta?: string }) {
    const qb = this.asientoRepo.createQueryBuilder('a').leftJoinAndSelect('a.lineas', 'l').where('a.ubicacion_id = :u', { u: f.ubicacionId }).orderBy('a.fecha', 'DESC').addOrderBy('a.creadoEn', 'DESC').limit(300);
    if (f.desde && FECHA.test(f.desde)) qb.andWhere('a.fecha >= :d', { d: f.desde });
    if (f.hasta && FECHA.test(f.hasta)) qb.andWhere('a.fecha <= :h', { h: f.hasta });
    const asientos = await qb.getMany();
    const saldos = new Map<string, number>();
    for (const a of asientos) for (const l of a.lineas) saldos.set(l.cuenta, cent((saldos.get(l.cuenta) ?? 0) + Number(l.debe) - Number(l.haber)));
    return {
      asientos: asientos.map((a) => ({
        id: a.id,
        fecha: a.fecha,
        descripcion: a.descripcion,
        origen: a.origenTipo,
        consolidado: Boolean(a.asientoEmpresaId),
        lineas: a.lineas.map((l) => ({ cuenta: l.cuenta, nombre: CUENTAS_TIENDA[l.cuenta]?.nombre ?? l.cuenta, cuentaEmpresa: l.cuentaEmpresa, debe: Number(l.debe), haber: Number(l.haber) })),
      })),
      saldos: [...saldos.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([cuenta, saldo]) => ({ cuenta, nombre: CUENTAS_TIENDA[cuenta]?.nombre ?? cuenta, saldo })),
    };
  }

  // Verifica que cada asiento de la tienda llegó al libro de la empresa con el mismo monto (y que los que no tienen
  // consolidación son reversas o están marcados para revisar).
  async verificarConsolidacion(ubicacionId: string) {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT a.id, a.fecha::text AS fecha, a.descripcion,
              COALESCE((SELECT SUM(l.debe) FROM tienda_asiento_lineas l WHERE l.asiento_id = a.id), 0)::text AS tienda,
              (SELECT SUM(x.debe)::text FROM lineas_asiento x WHERE x.asiento_id = a.asiento_empresa_id) AS empresa,
              (a.asiento_empresa_id IS NOT NULL AND EXISTS (SELECT 1 FROM asientos_contables ae WHERE ae.id = a.asiento_empresa_id)) AS existe
       FROM tienda_asientos a WHERE a.ubicacion_id = $1 AND a.origen_tipo <> 'reversa'`,
      [ubicacionId],
    );
    const filas = rows.map((r) => ({
      id: String(r.id),
      fecha: String(r.fecha),
      descripcion: String(r.descripcion),
      tienda: Number(r.tienda),
      empresa: r.empresa === null || r.empresa === undefined ? null : Number(r.empresa),
      ok: Boolean(r.existe) && Number(r.empresa) === Number(r.tienda),
    }));
    const conDiferencia = filas.filter((f) => !f.ok);
    return { revisados: filas.length, correctos: filas.length - conDiferencia.length, conDiferencia };
  }
}
