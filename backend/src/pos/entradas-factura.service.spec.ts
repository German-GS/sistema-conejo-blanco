import { describe, expect, it } from 'vitest';
import { Permiso } from '../common/enums/permiso.enum.js';
import { claveFactura, claveProveedor, costoPromedioNuevo, EntradasFacturaService, errorDePrecios, marcasPorPreciosNuevos, toleranciaTotalFactura, totalCuadra } from './entradas-factura.service.js';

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

describe('entradas por factura: costo promedio de la tienda', () => {
  it('pondera por pares lo que había y lo que entra', () => {
    expect(costoPromedioNuevo(10, 8000, 10, 9000)).toBe(8500);
    expect(costoPromedioNuevo(30, 8000, 10, 9000)).toBe(8250);
  });
  it('sin existencias antes (o negativas) queda el costo de la factura', () => {
    expect(costoPromedioNuevo(0, 8000, 5, 9000)).toBe(9000);
    expect(costoPromedioNuevo(-4, 8000, 5, 9000)).toBe(9000);
  });
  it('sin costo anterior conocido toma el de la factura', () => {
    expect(costoPromedioNuevo(10, null, 10, 9000)).toBe(9000);
  });
  it('redondea a céntimos', () => {
    expect(costoPromedioNuevo(1, 100, 2, 101)).toBe(100.67);
  });
});

describe('entradas por factura: precios nuevos', () => {
  it('solo quien tiene el permiso de precios los puede cambiar', () => {
    expect(EntradasFacturaService.puedeCambiarPrecios({ id: '1', rol: 'encargado_tienda', permisos: new Set([Permiso.POS_INVENTARIO]) })).toBe(false);
    expect(EntradasFacturaService.puedeCambiarPrecios({ id: '1', rol: 'encargado_tienda', permisos: new Set([Permiso.POS_PRECIOS]) })).toBe(true);
  });
  it('ningún precio puede quedar por debajo del costo', () => {
    expect(errorDePrecios({ p1: 12000, p2: 10000, p3: 9000 }, 8500.4)).toBeNull();
    expect(errorDePrecios({ p1: 12000, p2: 8000 }, 8500.4)).toMatch(/precio 2 \(promoción\)/);
    expect(errorDePrecios({ p3: 8500 }, 8500.4)).toMatch(/precio 3 \(mayorista\)/);
    expect(errorDePrecios({ p1: 1 }, null)).toBeNull();
  });
});

describe('entradas por factura: el total de la factura cuadra con los productos', () => {
  it('la tolerancia es de ₡1, o medio céntimo por par si son muchos', () => {
    expect(toleranciaTotalFactura(12)).toBe(1);
    expect(toleranciaTotalFactura(1000)).toBe(5);
  });
  it('cuadra cuando la suma y el total coinciden o difieren por redondeo', () => {
    expect(totalCuadra(45000, 45000, 30)).toBe(true);
    expect(totalCuadra(999.99, 1000, 3)).toBe(true);
    expect(totalCuadra(400000.8, 400000, 240)).toBe(true);
  });
  it('no cuadra cuando la diferencia es de verdad', () => {
    expect(totalCuadra(44000, 45000, 30)).toBe(false);
    expect(totalCuadra(1002, 1000, 3)).toBe(false);
  });
});

describe('marcas de promoción y mayoreo al anotar precios 2 y 3', () => {
  it('un precio 2 o 3 que el producto no tenía lo deja entrar en la promoción y el mayoreo', () => {
    expect(marcasPorPreciosNuevos({ precioTienda2: null, precioTienda3: null }, { p1: 1000, p2: 750, p3: 700 })).toEqual({ aplicaPromo: true, aplicaMayorista: true });
    expect(marcasPorPreciosNuevos({ precioTienda2: null, precioTienda3: null }, { p2: 750 })).toEqual({ aplicaPromo: true });
    expect(marcasPorPreciosNuevos(undefined, { p3: 700 })).toEqual({ aplicaMayorista: true });
  });
  it('si el producto ya tenía ese precio no se cambia su marca (pudo desmarcarla la oficina a propósito)', () => {
    expect(marcasPorPreciosNuevos({ precioTienda2: '800.00', precioTienda3: '700.00' }, { p2: 750, p3: 650 })).toEqual({});
  });
  it('sin precios 2 ni 3 no hay marcas', () => {
    expect(marcasPorPreciosNuevos({ precioTienda2: null, precioTienda3: null }, { p1: 1000 })).toEqual({});
  });
});
