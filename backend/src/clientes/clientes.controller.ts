import { NotFoundException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ClientesService } from './clientes.service.js';
import { CrearClienteDto } from './dto/crear-cliente.dto.js';
import { ActualizarClienteDto } from './dto/actualizar-cliente.dto.js';
import { ReemplazarDescuentosLineaDto } from './dto/reemplazar-descuentos-linea.dto.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { RequirePermissions } from '../auth/decorators/permissions.decorator.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { RequireRole } from '../auth/decorators/roles.decorator.js';
import { Rol } from '../common/enums/rol.enum.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';

// Qué clientes ve cada rol: el encargado de tienda solo los de tienda (compartidos entre tiendas); el vendedor de la fábrica solo
// los de la fábrica (llevan cédula jurídica y datos de factura electrónica); administración y gerencia ven todos.
function origenVisible(rol: Rol): 'fabrica' | 'tienda' | null {
  if (rol === Rol.ENCARGADO_TIENDA) return 'tienda';
  if (rol === Rol.VENDEDOR) return 'fabrica';
  return null;
}

// Cualquier cuenta de personal autenticada puede CONSULTAR clientes (el
// vendedor los busca al armar un pedido). Crear/editar es exclusivo de
// quien tenga clientes.gestionar — el vendedor no da de alta clientes
// directamente (ver flujo de clientePendiente en PedidosService), y
// desde acá también se asigna el descuento por cliente, que solo
// administración debe poder tocar.
@Controller('clientes')
@UseGuards(JwtAuthGuard)
export class ClientesController {
  constructor(private readonly clientesService: ClientesService) {}

  @Get()
  listar(@CurrentUser() u: { rol: Rol }, @Query('buscar') buscar?: string) {
    const origen = origenVisible(u.rol);
    if (buscar && buscar.trim().length > 0) {
      return this.clientesService.buscar(buscar.trim(), origen);
    }
    return this.clientesService.listar(origen);
  }

  // Descuentos fijos por línea del cliente (lectura: cualquier cuenta de personal).
  @Get(':id/descuentos-linea')
  listarDescuentosLinea(@Param('id', ParseUUIDPipe) id: string) {
    return this.clientesService.listarDescuentosLinea(id);
  }

  @Put(':id/descuentos-linea')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.CLIENTES_GESTIONAR)
  reemplazarDescuentosLinea(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReemplazarDescuentosLineaDto) {
    return this.clientesService.reemplazarDescuentosLinea(id, dto.items);
  }

  @Get(':id')
  async buscarPorId(@CurrentUser() u: { rol: Rol }, @Param('id') id: string) {
    const c = await this.clientesService.buscarPorIdOFallar(id);
    const origen = origenVisible(u.rol);
    if (origen && c.origen !== origen) throw new NotFoundException('El cliente no existe.');
    return c;
  }

  @Post()
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.CLIENTES_GESTIONAR)
  crear(@Body() dto: CrearClienteDto) {
    return this.clientesService.crear(dto);
  }

  @Patch(':id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permiso.CLIENTES_GESTIONAR)
  actualizar(@Param('id') id: string, @Body() dto: ActualizarClienteDto) {
    return this.clientesService.actualizar(id, dto);
  }

  // Eliminar un cliente (solo si nunca tuvo movimientos): gerencia y administrador del sistema.
  @Delete(':id')
  @UseGuards(RolesGuard)
  @RequireRole(Rol.ADMINISTRACION)
  async eliminar(@Param('id', ParseUUIDPipe) id: string) {
    await this.clientesService.eliminar(id);
    return { eliminado: true };
  }
}
