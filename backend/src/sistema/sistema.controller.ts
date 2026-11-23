import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { OcultarSiNoAutorizado, RequireRole } from '../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Rol } from '../common/enums/rol.enum.js';
import { ActividadService, type FiltroActividad } from './actividad.service.js';
import { ConexionesService } from './conexiones.service.js';
import { ExportacionService } from './exportacion.service.js';
import { SaludService } from './salud.service.js';
import { MetricasService } from './metricas.service.js';
import { AccesosService } from './accesos.service.js';
import { AuditoriaService } from './auditoria.service.js';
import { IntegracionesService } from './integraciones.service.js';
import { SesionesService } from './sesiones.service.js';
import { limiteValido } from './accesos.util.js';
import { ETIQUETA_MODULO, MODULOS, SistemaConfigService } from './sistema-config.service.js';
import { ActualizarAjusteDto } from './dto/ajuste.dto.js';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado.interface.js';
import { BitacoraService } from '../bitacora/bitacora.service.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Todo lo de acá es EXCLUSIVO del administrador del sistema (registros de actividad, salud,
// políticas, módulos, mantenimiento, exportación). Ningún otro perfil lo ve ni sabe que existe.
@OcultarSiNoAutorizado()
@Controller('sistema')
@UseGuards(JwtAuthGuard)
export class SistemaController {
  constructor(
    private readonly config: SistemaConfigService,
    private readonly actividad: ActividadService,
    private readonly salud: SaludService,
    private readonly metricas: MetricasService,
    private readonly exportacion: ExportacionService,
    private readonly bitacora: BitacoraService,
    private readonly conexiones: ConexionesService,
    private readonly accesos: AccesosService,
    private readonly auditoria: AuditoriaService,
    private readonly integraciones: IntegracionesService,
    private readonly sesiones: SesionesService,
  ) {}

  // Lo único que ve cualquier cuenta: qué módulos están habilitados y el tiempo de inactividad.
  @Get('publico')
  async publico() {
    return {
      modulos: Object.fromEntries(await Promise.all(MODULOS.map(async (m) => [m, await this.config.moduloActivo(m)]))),
      inactividadMinutos: await this.config.get<number>('seguridad.inactividad_minutos'),
      claveLargoMinimo: await this.config.get<number>('seguridad.clave_largo_minimo'),
      mantenimiento: await this.config.enMantenimiento(),
    };
  }

  // Registro de ingresos (correctos, fallidos, bloqueos) para la vista «Accesos» del panel.
  @Get('accesos')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  verAccesos(@Query('limite') limite?: string) {
    return this.accesos.listar(limiteValido(limite));
  }

  // Errores del servidor (5xx) para la vista «Errores» del panel.
  @Get('errores')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  verErrores(@Query('limite') limite?: string) {
    return this.metricas.erroresRecientes(limiteValido(limite));
  }

  @Get('salud')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  estado() {
    return this.salud.estado();
  }

  // Hardware (CPU, memoria, swap, disco), latencia, errores HTTP, inicios de sesión y uso de privilegios.
  @Get('metricas')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  instantanea(@Query('minutos') minutos?: string) {
    return this.metricas.instantanea(Number(minutos) || 60);
  }

  @Get('conexiones')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  verConexiones() {
    return this.conexiones.listar();
  }

  @Post('integridad/ejecutar')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  ejecutarIntegridad() {
    return this.salud.verificarIntegridad('manual');
  }

  // Cierre de sesiones desde la pestaña «Conectados» del panel (misma forma en los tres sistemas).
  @Post('conexiones/cerrar-todas')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  cerrarTodas(@CurrentUser() usuario: UsuarioAutenticado) {
    return this.sesiones.cerrarTodas(usuario);
  }

  @Post('conexiones/:id/cerrar-sesion')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  cerrarSesionDe(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.sesiones.cerrarUna(id, usuario);
  }

  // Salud de los servicios externos que usa este sistema (pestaña «Integraciones» del panel).
  @Get('integraciones')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  verIntegraciones() {
    return this.integraciones.revisar();
  }

  // Auditoría con la misma forma en los tres sistemas (pestaña «Auditoría» del Panel Conejo).
  @Get('auditoria')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  verAuditoria(@Query() q: Record<string, unknown>) {
    return this.auditoria.listar(q);
  }

  @Get('actividad')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  listarActividad(@Query() q: Record<string, string>) {
    return this.actividad.listar(this.filtro(q));
  }

  @Get('actividad/excel')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  async actividadExcel(@Query() q: Record<string, string>, @Res({ passthrough: true }) res: Response) {
    const buffer = await this.actividad.exportar(this.filtro(q));
    res.set({ 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="actividad-${q.area ?? 'todo'}-${new Date().toISOString().slice(0, 10)}.xlsx"` });
    return new StreamableFile(buffer);
  }

  @Get('configuracion')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  async configuracion() {
    return { ajustes: await this.config.todos(), modulos: MODULOS.map((m) => ({ clave: m, etiqueta: ETIQUETA_MODULO[m] })) };
  }

  // Modo mantenimiento con la misma forma en los tres sistemas (lo maneja el Panel Conejo). Usa los ajustes de siempre.
  @Get('mantenimiento')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  verMantenimiento() {
    return this.config.enMantenimiento();
  }

  @Put('mantenimiento')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  async cambiarMantenimiento(@Body() body: { activo?: unknown; mensaje?: unknown }, @CurrentUser() usuario: UsuarioAutenticado) {
    const { activo, mensaje } = body ?? {};
    if (activo !== undefined && typeof activo !== 'boolean') throw new BadRequestException('«activo» debe ser verdadero o falso.');
    if (activo === undefined && mensaje === undefined) throw new BadRequestException('No hay nada que cambiar.');
    const antes = await this.config.enMantenimiento();
    if (mensaje !== undefined) await this.config.set('mantenimiento.mensaje', typeof mensaje === 'string' ? mensaje.trim() : mensaje);
    if (activo !== undefined) await this.config.set('mantenimiento.activo', activo);
    const despues = await this.config.enMantenimiento();
    await this.bitacora.registrar({ accion: 'usuario_editado', usuarioId: usuario.id, usuarioEmail: usuario.email, objetivo: 'ajuste mantenimiento', detalle: `${antes.activo ? 'activo' : 'apagado'} → ${despues.activo ? 'activo' : 'apagado'}` });
    return despues;
  }

  @Patch('configuracion')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  async actualizarConfiguracion(@Body() dto: ActualizarAjusteDto, @CurrentUser() usuario: UsuarioAutenticado) {
    const antes = await this.config.get(dto.clave);
    await this.config.set(dto.clave, dto.valor);
    await this.bitacora.registrar({ accion: 'usuario_editado', usuarioId: usuario.id, usuarioEmail: usuario.email, objetivo: `ajuste ${dto.clave}`, detalle: `${JSON.stringify(antes)} → ${JSON.stringify(dto.valor)}` });
    return { ok: true };
  }

  @Get('exportar')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.SISTEMA)
  async exportar(@Res({ passthrough: true }) res: Response) {
    const buffer = await this.exportacion.exportarTodo();
    res.set({ 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="datos-conejo-blanco-${new Date().toISOString().slice(0, 10)}.xlsx"` });
    return new StreamableFile(buffer);
  }

  private filtro(q: Record<string, string>): FiltroActividad {
    return { desde: q.desde, hasta: q.hasta, area: q.area, metodo: q.metodo, estado: q.estado, texto: q.texto, pagina: q.pagina ? Number(q.pagina) : undefined, limite: q.limite ? Number(q.limite) : undefined };
  }
}
