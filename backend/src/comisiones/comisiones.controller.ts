import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { Modulo } from '../auth/decorators/modulo.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../auth/guards/permissions.guard.js';
import { RequirePermissions } from '../auth/decorators/permissions.decorator.js';
import { Permiso } from '../common/enums/permiso.enum.js';
import { ComisionesService } from './comisiones.service.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const limpiar = (v?: string) => (v && FECHA.test(v) ? v : undefined);

// Reporte de comisiones de los vendedores de la fábrica (por colocar y por cobrar).
@Modulo('contabilidad')
@Controller('comisiones')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions(Permiso.CONTABILIDAD_VER)
export class ComisionesController {
  constructor(private readonly comisiones: ComisionesService) {}

  @Get()
  reporte(@Query('desde') desde?: string, @Query('hasta') hasta?: string, @Query('vendedorId') vendedorId?: string, @Query('sociedad') sociedad?: string) {
    return this.comisiones.reporte({ desde: limpiar(desde), hasta: limpiar(hasta), vendedorId: vendedorId || undefined, sociedad: sociedad || undefined });
  }

  @Get('excel')
  async excel(
    @Res() res: Response,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('vendedorId') vendedorId?: string,
    @Query('sociedad') sociedad?: string,
  ) {
    const buffer = await this.comisiones.excel({ desde: limpiar(desde), hasta: limpiar(hasta), vendedorId: vendedorId || undefined, sociedad: sociedad || undefined });
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="comisiones.xlsx"',
    });
    res.send(buffer);
  }
}
