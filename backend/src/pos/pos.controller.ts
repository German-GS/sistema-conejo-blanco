import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Modulo } from '../auth/decorators/modulo.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { RequireRole } from '../auth/decorators/roles.decorator.js';
import { RequirePermissions } from '../auth/decorators/permissions.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado.interface.js';
import { Rol } from '../common/enums/rol.enum.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { PosService } from './pos.service.js';
import { OrdenesTiendaService } from './ordenes-tienda.service.js';
import { PruebasPosService } from './pruebas-pos.service.js';
import { PerfilesTiendaService } from './perfiles-tienda.service.js';
import { NotasCreditoTiendaService } from './notas-credito-tienda.service.js';
import { EntradasFacturaService } from './entradas-factura.service.js';
import { CorregirEntradaFacturaDto } from './dto/corregir-entrada.dto.js';
import { AnalisisTiendaService } from './analisis-tienda.service.js';
import { VigilanciaTiendaService } from './vigilancia-tienda.service.js';
import { ImpresionTiendaService } from './impresion-tienda.service.js';
import { rangoValido } from '../common/utils/rango-fechas.util.js';
import { UnidadesVentaService } from './unidades-venta.service.js';
import { ProductosTiendaService } from './productos-tienda.service.js';
import { AjustesTiendaService } from './ajustes-tienda.service.js';
import { TiendasAdminService } from './tiendas-admin.service.js';
import { ConexionTiendaService } from './conexion-tienda.service.js';
import { Req } from '@nestjs/common';
import type { Request } from 'express';
import { ActualizarTiendaDto, AjustarInventarioPanelDto, CrearTiendaDto, CambiarUnidadesDto, CrearProductoTiendaDto, CorregirFormaPagoDto, CrearNotaCreditoPosDto, RegistrarClientePosDto, RegistrarProveedorPosDto, ActualizarPerfilTiendaDto, ActualizarPosConfigDto, AnularPosVentaDto, EstadoOrdenDto, NotaOrdenDto, RecibirTiendaDto, RevisarOrdenDto, SincronizarPosDto, SubirFotoEntradaDto } from './dto/pos.dto.js';

@Modulo('pos')
@Controller('pos')
@UseGuards(JwtAuthGuard)
export class PosController {
  constructor(
    private readonly pos: PosService,
    private readonly ordenes: OrdenesTiendaService,
    private readonly pruebas: PruebasPosService,
    private readonly perfiles: PerfilesTiendaService,
    private readonly notasCredito: NotasCreditoTiendaService,
    private readonly entradasFactura: EntradasFacturaService,
    private readonly analisisTienda: AnalisisTiendaService,
    private readonly vigilancia: VigilanciaTiendaService,
    private readonly impresionTienda: ImpresionTiendaService,
    private readonly unidadesVenta: UnidadesVentaService,
    private readonly productosTienda: ProductosTiendaService,
    private readonly ajustesTienda: AjustesTiendaService,
    private readonly tiendasAdmin: TiendasAdminService,
    private readonly conexionTienda: ConexionTiendaService,
  ) {}

  // ---- Terminal de la tienda (cajero, gerencia y administrador del sistema)

  @Get('tiendas')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  tiendas(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.tiendas(usuario);
  }

  @Get('catalogo/:ubicacionId')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  catalogo(@Param('ubicacionId', ParseUUIDPipe) ubicacionId: string, @Query('prueba') prueba: string | undefined, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.catalogo(usuario, ubicacionId, prueba === '1');
  }

  // Entradas de mercadería por factura de compra (solo con el permiso de inventario de las tiendas; el servicio lo comprueba).
  @Get('entradas-factura')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  listarEntradas(@Query('ubicacionId', ParseUUIDPipe) ubicacionId: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.entradasFactura.listar(usuario, ubicacionId);
  }

  // Historial de entradas por factura para la oficina (Panel de tiendas → Inventario).
  @Get('entradas-factura-historial')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  historialEntradas(@Query('desde') desde?: string, @Query('hasta') hasta?: string, @Query('ubicacionId') ubicacionId?: string, @Query('texto') texto?: string) {
    return this.entradasFactura.historial({ desde, hasta, ubicacionId, texto });
  }

  // Corregir cantidades y costos de una entrada ya guardada (solo administración): deja el antes y el después anotados.
  @Patch('entradas-factura-historial/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  corregirEntrada(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CorregirEntradaFacturaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.entradasFactura.corregir(usuario.id, id, dto);
  }

  @Get('entradas-factura-historial/:id/foto')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  fotoHistorialEntrada(@Param('id', ParseUUIDPipe) id: string) {
    return this.entradasFactura.fotoHistorial(id);
  }

  // Cambiar la unidad de venta (par, pieza, juego…) de productos desde la caja (solo con el permiso de inventario; el servicio lo comprueba).
  @Post('unidades-venta')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  cambiarUnidades(@Body() dto: CambiarUnidadesDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.unidadesVenta.cambiar(usuario, dto);
  }

  // Producto nuevo desde la caja (al registrar una factura de mercadería que aún no está en el sistema).
  @Post('productos-nuevos')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  crearProducto(@Body() dto: CrearProductoTiendaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.productosTienda.crear(usuario, dto);
  }

  // Subir o bajar la existencia de un producto de una tienda desde el Panel, siempre con motivo (queda en kardex, bitácora y Actividad).
  @Post('ajuste-inventario')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  ajustarInventario(@Body() dto: AjustarInventarioPanelDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.ajustesTienda.ajustarDesdePanel(usuario, dto);
  }

  @Post('entradas-factura/:id/foto')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  subirFotoEntrada(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SubirFotoEntradaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.entradasFactura.guardarFoto(usuario, id, dto.foto);
  }

  @Get('entradas-factura/:id/foto')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  fotoEntrada(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.entradasFactura.foto(usuario, id);
  }

  // Libro diario de la caja abierta de la tienda (sus ventas y asientos), para el sobre al cerrar.
  @Get('tienda/libro-diario/:ubicacionId')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  libroDiarioTienda(@Param('ubicacionId', ParseUUIDPipe) ubicacionId: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.libroDiarioTienda(usuario, ubicacionId);
  }

  // Ventas de un día de la tienda (todas las cajas): la caja las baja para su lista del día.
  @Get('tienda/ventas-dia/:ubicacionId')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  ventasTiendaDia(@Param('ubicacionId', ParseUUIDPipe) ubicacionId: string, @Query('fecha') fecha: string | undefined, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.ventasTiendaDia(usuario, ubicacionId, fecha);
  }

  // Notas de crédito desde la caja: buscar el tiquete por su número, devolver pares y ver las notas de la tienda.
  @Get('notas-credito/tiquete')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  buscarTiqueteNota(@Query('ubicacionId', ParseUUIDPipe) ubicacionId: string, @Query('numero') numero: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.notasCredito.buscarTiquete(usuario, ubicacionId, numero ?? '');
  }

  @Post('notas-credito')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  crearNotaCredito(@Body() dto: CrearNotaCreditoPosDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.notasCredito.crear(usuario, dto);
  }

  @Get('notas-credito')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  listarNotasCredito(@Query('ubicacionId', ParseUUIDPipe) ubicacionId: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.notasCredito.listar(usuario, ubicacionId);
  }

  // Proveedores de la tienda (desde la caja): la tienda ve y registra solo los suyos.
  @Get('proveedores')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  proveedoresTienda(@Query('ubicacionId', ParseUUIDPipe) ubicacionId: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.proveedoresTienda(usuario, ubicacionId);
  }

  @Post('proveedores')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  registrarProveedorTienda(@Body() dto: RegistrarProveedorPosDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.registrarProveedorTienda(usuario, dto);
  }

  // Alta de cliente desde la caja (sobre todo mayoristas). Quien vende puede registrarlo; el módulo de clientes lo sigue viendo igual.
  @Post('clientes')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  registrarCliente(@Body() dto: RegistrarClientePosDto) {
    return this.pos.registrarCliente(dto);
  }

  @Post('sincronizar')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  sincronizar(@Body() dto: SincronizarPosDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.sincronizar(usuario, dto);
  }

  // ---- Administración (ventas, cajas, anulaciones y configuración)

  @Get('ventas')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  ventas(@Query() q: Record<string, string>) {
    return this.pos.listar({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId, estado: q.estado, pruebas: q.pruebas === '1' });
  }

  @Get('rebajas')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  rebajas(@Query() q: Record<string, string>) {
    return this.pos.rebajas({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId, soloAlerta: q.soloAlerta === '1' });
  }

  @Get('serie-diaria')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  serieDiaria(@Query('desde') desde: string, @Query('hasta') hasta: string) {
    return this.pos.serieDiariaTiendas(...rangoValido(desde, hasta));
  }

  @Get('resumen-tiendas')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  resumenTiendas(@Query() q: Record<string, string>) {
    return this.pos.resumenTiendas({ desde: q.desde, hasta: q.hasta });
  }

  // Vigilancia de la caja: anulaciones, correcciones de forma de pago y vouchers de tarjeta (solo lectura, para el panel).
  @Get('vigilancia')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  vigilanciaCaja(@Query() q: Record<string, string>) {
    return this.vigilancia.vigilancia({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId });
  }

  // Análisis de ventas de las tiendas (productos más vendidos, volumen, horas pico, etc.). Solo para el panel de administración.
  @Get('analisis')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  analisis(@Query() q: Record<string, string>) {
    return this.analisisTienda.analisis({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId, producto: q.producto, lista: q.lista, agrupar: q.agrupar });
  }

  // Vigilancia de la conexión de las cajas: caídas, cuelgues y sondeos perdidos, con lo que la caja mide y anota.
  @Get('conexion')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  conexion(@Query() q: Record<string, string>) {
    return this.conexionTienda.resumen({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId });
  }

  // Vigilancia de la impresión de tiquetes: reimpresiones, casos repetidos y lo que dice el navegador de cada caja.
  @Get('impresion')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  impresion(@Query() q: Record<string, string>) {
    return this.impresionTienda.resumen({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId });
  }

  @Get('ventas/lineas')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  lineasVentas(@Query() q: Record<string, string>) {
    return this.pos.lineasParaInforme({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId, pruebas: q.pruebas === '1' });
  }

  @Get('ventas/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  venta(@Param('id', ParseUUIDPipe) id: string) {
    return this.pos.detalle(id);
  }

  @Post('ventas/:id/anular')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  anular(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AnularPosVentaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.anular(id, dto.motivo, usuario.id);
  }

  // Corregir la forma de pago de un tiquete cobrado con otro medio por error (mientras su caja siga abierta).
  @Post('ventas/:id/forma-pago')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  corregirFormaPago(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CorregirFormaPagoDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.corregirFormaPago(id, dto, usuario.id);
  }

  @Get('resumen')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  resumen(@Query() q: Record<string, string>) {
    return this.pos.resumen({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId, pruebas: q.pruebas === '1' });
  }

  @Get('cajas')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  cajas(@Query() q: Record<string, string>) {
    return this.pos.cajas({ desde: q.desde, hasta: q.hasta, ubicacionId: q.ubicacionId, pruebas: q.pruebas === '1' });
  }

  @Get('configuracion')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  configuracion() {
    return this.pos.configuracionActual();
  }

  // Datos de cada tienda para su tiquete (cédula jurídica, razón social, teléfono…).
  // Administración de las tiendas (crear, renombrar, desactivar).
  @Get('tiendas-admin')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  listarTiendasAdmin() {
    return this.tiendasAdmin.listar();
  }

  @Post('tiendas-admin')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  crearTienda(@Body() dto: CrearTiendaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.tiendasAdmin.crear(usuario, dto);
  }

  @Patch('tiendas-admin/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  actualizarTienda(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarTiendaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.tiendasAdmin.actualizar(usuario, id, dto);
  }

  @Get('tiendas-perfil')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  perfilesTienda() {
    return this.perfiles.listar();
  }

  @Patch('tiendas-perfil/:ubicacionId')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  actualizarPerfilTienda(@Param('ubicacionId', ParseUUIDPipe) ubicacionId: string, @Body() dto: ActualizarPerfilTiendaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.perfiles.actualizar(ubicacionId, dto, usuario.id);
  }

  @Patch('configuracion')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  actualizarConfiguracion(@Body() dto: ActualizarPosConfigDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.actualizarConfiguracion(dto, usuario.rol === Rol.SISTEMA, usuario.id);
  }

  // Con el modo de prueba ya encendido: borra la copia de prueba y la rehace con lo que hay hoy en el inventario real. Solo el administrador del sistema.
  // Termina la caja de prueba de esta terminal: se borra con todo lo que generó. Solo el administrador del sistema.
  @Post('caja-prueba/:id/terminar')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  terminarCajaPrueba(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.terminarCajaPrueba(id, usuario.id);
  }

  @Post('modo-prueba/copia')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  rehacerCopiaPrueba(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.pos.rehacerCopiaPrueba(usuario.rol === Rol.SISTEMA, usuario.id);
  }

  // ---- Pedidos de reposición de las tiendas (llegan desde el POS)

  @Get('ordenes/resumen')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  resumenOrdenes() {
    return this.ordenes.resumen();
  }

  @Get('ordenes')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  listarOrdenes(@Query() q: Record<string, string>) {
    return this.ordenes.listar({ estado: q.estado, ubicacionId: q.ubicacionId });
  }

  @Get('ordenes/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  orden(@Param('id', ParseUUIDPipe) id: string) {
    return this.ordenes.detalle(id);
  }

  // 1) La administración confirma que recibió el pedido.
  @Post('ordenes/:id/recibir')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  recibirOrden(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NotaOrdenDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.ordenes.recibir(id, dto.nota, usuario.id);
  }

  // 2) Revisa (aceptado o corregido), fija el costo especial de cada producto y arma el traspaso desde bodega.
  @Post('ordenes/:id/revisar')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR, Permiso.TRASPASOS_GESTIONAR)
  revisarOrden(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RevisarOrdenDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.ordenes.revisar(id, dto, usuario.id);
  }

  // 3) Bodega lo alista.
  @Post('ordenes/:id/alistar')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  alistarOrden(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NotaOrdenDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.ordenes.alistar(id, dto.nota, usuario.id);
  }

  // 4) Sale hacia la tienda (despacha el traspaso).
  @Post('ordenes/:id/enviar')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR, Permiso.TRASPASOS_GESTIONAR)
  enviarOrden(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.ordenes.enviar(id, usuario.id);
  }

  @Post('ordenes/:id/estado')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  estadoOrden(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EstadoOrdenDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.ordenes.cerrarSinEnviar(id, dto, usuario.id);
  }

  // 5) La tienda verifica lo que llegó contra lo que dice la orden y lo acepta (genera el asiento).
  @Post('ordenes/:id/recibir-tienda')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  recibirEnTienda(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RecibirTiendaDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.ordenes.recibirEnTienda(usuario, id, dto);
  }

  // ---- Durante las pruebas: borrar los asientos de una venta o pedido y dejarlo como "de prueba" (solo el administrador del sistema)

  @Post('ventas/:id/convertir-prueba')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  convertirVentaEnPrueba(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() usuario: UsuarioAutenticado, @Req() req: Request) {
    return this.pruebas.convertirVenta(id, usuario, req.ip);
  }

  @Post('ordenes/:id/convertir-prueba')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  convertirOrdenEnPrueba(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() usuario: UsuarioAutenticado, @Req() req: Request) {
    return this.pruebas.convertirOrden(id, usuario, req.ip);
  }
}
