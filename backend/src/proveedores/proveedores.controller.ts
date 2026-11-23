import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { RequirePermissions } from '../auth/decorators/permissions.decorator.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { ProveedoresService } from './proveedores.service.js';
import { ActualizarProveedorDto, CrearProveedorDto } from './dto/proveedor.dto.js';

// Administración de proveedores: alta, cambios y lista (la exportación se hace desde la pantalla).
@Controller('proveedores')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions(Permiso.PROVEEDORES_GESTIONAR)
export class ProveedoresController {
  constructor(private readonly proveedores: ProveedoresService) {}

  @Get()
  listar(@Query('buscar') buscar?: string, @Query('inactivos') inactivos?: string, @Query('ubicacionId') ubicacionId?: string, @Query('generales') generales?: string) {
    return this.proveedores.listar({ buscar, inactivos: inactivos === '1', ubicacionId: ubicacionId || undefined, generales: generales === '1' });
  }

  @Post()
  crear(@Body() dto: CrearProveedorDto) {
    return this.proveedores.crear(dto);
  }

  @Patch(':id')
  actualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarProveedorDto) {
    return this.proveedores.actualizar(id, dto);
  }
}
