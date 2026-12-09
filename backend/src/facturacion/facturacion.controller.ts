import { Modulo } from '../auth/decorators/modulo.decorator.js';
import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado.interface.js';
import { FacturacionService } from './facturacion.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { RequirePermissions } from '../auth/decorators/permissions.decorator.js';
import { Permiso } from '../common/enums/permiso.enum.js';

export class FacturarPedidoDto {
  // Sociedad con la que se factura; si se manda distinta a la del pedido, se cambia antes de facturar.
  @IsOptional()
  @IsString()
  @MaxLength(20)
  sociedadId?: string;
}

// Vive bajo /pedidos a propósito, igual que /pedidos/:id/cliente —
// facturar es una acción sobre un pedido concreto, no un recurso aparte.
@Modulo('facturacion')
@Controller('pedidos')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions(Permiso.FACTURACION_GESTIONAR)
export class FacturacionController {
  constructor(private readonly facturacionService: FacturacionService) {}

  @Post(':id/facturar')
  facturar(@Param('id') id: string, @Body() dto: FacturarPedidoDto, @CurrentUser() usuario: UsuarioAutenticado) {
    return this.facturacionService.facturarPedido(id, dto?.sociedadId, usuario.id);
  }
}
