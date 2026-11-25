import { describe, expect, it } from 'vitest';
import { Permiso } from '../common/enums/permiso.enum.js';
import { claveFactura, claveProveedor, EntradasFacturaService } from './entradas-factura.service.js';

describe('entradas por factura: claves para reconocer repetidas', () => {
  it('el proveedor no distingue mayúsculas, tildes ni espacios de más', () => {
    expect(claveProveedor('  Calzado  PÉREZ ')).toBe(claveProveedor('calzado perez'));
  });
  it('el número de factura no distingue ceros de formato ni símbolos', () => {
    expect(claveFactura('FE-001 234')).toBe(claveFactura('fe001234'));
    expect(claveFactura('A-1')).not.toBe(claveFactura('A-2'));
  });
});

describe('entradas por factura: permiso', () => {
  it('solo quien tiene el permiso de inventario puede cambiar el inventario', () => {
    expect(EntradasFacturaService.puedeCambiarInventario({ id: '1', rol: 'encargado_tienda', permisos: new Set() })).toBe(false);
    expect(EntradasFacturaService.puedeCambiarInventario({ id: '1', rol: 'encargado_tienda' })).toBe(false);
    expect(EntradasFacturaService.puedeCambiarInventario({ id: '1', rol: 'encargado_tienda', permisos: new Set([Permiso.POS_INVENTARIO]) })).toBe(true);
  });
});
