import { describe, expect, it } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { Permiso } from '../common/enums/permiso.enum.js';
import { UnidadesVentaService } from './unidades-venta.service.js';

const dto = { ubicacionId: '00000000-0000-4000-8000-000000000001', unidad: 'pieza', varianteIds: ['00000000-0000-4000-8000-000000000002'] };

describe('cambiar la unidad de venta desde la caja', () => {
  const servicio = new UnidadesVentaService({} as never, {} as never);
  it('sin el permiso de inventario de las tiendas se rechaza', async () => {
    await expect(servicio.cambiar({ id: '1', rol: 'encargado_tienda', permisos: new Set() }, dto)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(servicio.cambiar({ id: '1', rol: 'encargado_tienda' }, dto)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(servicio.cambiar({ id: '1', rol: 'encargado_tienda', permisos: new Set([Permiso.POS_PRECIOS]) }, dto)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
