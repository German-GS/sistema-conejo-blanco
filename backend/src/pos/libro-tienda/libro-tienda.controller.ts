import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Modulo } from '../../auth/decorators/modulo.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { PermissionsGuard } from '../../auth/guards/permissions.guard.js';
import { RequireRole } from '../../auth/decorators/roles.decorator.js';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { UsuarioAutenticado } from '../../auth/usuario-autenticado.interface.js';
import { Permiso } from '../../common/enums/permiso.enum.js';
import { Rol } from '../../common/enums/rol.enum.js';
import { LibroTiendaService } from './libro-tienda.service.js';
import { ActualizarGastoDto, RechazarGastoDto, RegistrarDepositoDto, RegistrarGastoDto } from './dto.js';

// Libro propio de cada tienda: cierres, gastos, ingresos, depósitos y la verificación de la consolidación.
@Modulo('pos')
@Controller('pos/tienda')
@UseGuards(JwtAuthGuard)
export class LibroTiendaController {
  constructor(private readonly libro: LibroTiendaService) {}

  // ---- Lo que hace la caja (encargado de la tienda y administración)

  @Post('gastos')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  registrarGasto(@Body() dto: RegistrarGastoDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.libro.registrarGasto(usuario, dto);
  }

  @Post('depositos')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ENCARGADO_TIENDA, Rol.ADMINISTRACION)
  registrarDeposito(@Body() dto: RegistrarDepositoDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.libro.registrarDeposito(usuario, dto);
  }

  // ---- Administración

  @Post('gastos/:id/aprobar')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  aprobarGasto(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.libro.aprobarGasto(usuario.id, id);
  }

  // Corregir un gasto con constancia: queda anotado el antes y el después en la actividad de la tienda.
  @Patch('gastos/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  editarGasto(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarGastoDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.libro.editarGastoConstancia(usuario.id, id, dto);
  }

  @Post('gastos/:id/rechazar')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_GESTIONAR)
  rechazarGasto(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RechazarGastoDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.libro.rechazarGasto(usuario.id, id, dto.motivo);
  }

  @Get('gastos')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  gastos(@Query() q: Record<string, string>) {
    return this.libro.listarGastos({ ubicacionId: q.ubicacionId, desde: q.desde, hasta: q.hasta, estado: q.estado });
  }

  // Gastos con constancia (solo registro: sin asiento ni efecto en el cierre).
  @Get('gastos-constancia')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  gastosConstancia(@Query() q: Record<string, string>) {
    return this.libro.listarConstancias({ ubicacionId: q.ubicacionId, desde: q.desde, hasta: q.hasta, texto: q.texto });
  }

  @Get('depositos')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  depositos(@Query() q: Record<string, string>) {
    return this.libro.listarDepositos({ ubicacionId: q.ubicacionId, desde: q.desde, hasta: q.hasta });
  }

  @Get('ingresos')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  ingresos(@Query() q: Record<string, string>) {
    return this.libro.ingresos({ ubicacionId: q.ubicacionId, desde: q.desde, hasta: q.hasta });
  }

  @Get('libro')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  libroTienda(@Query() q: Record<string, string>) {
    return this.libro.libro({ ubicacionId: q.ubicacionId, desde: q.desde, hasta: q.hasta });
  }

  @Get('consolidacion')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.POS_VER)
  consolidacion(@Query('ubicacionId', ParseUUIDPipe) ubicacionId: string) {
    return this.libro.verificarConsolidacion(ubicacionId);
  }
}
