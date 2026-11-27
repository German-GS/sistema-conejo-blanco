import { describe, expect, it } from 'vitest';
import { nivelImpresion, porcentaje } from './impresion-tienda.util.js';

describe('impresión de tiquetes: nivel según el porcentaje de reimpresión', () => {
  it('con pocas ventas no se juzga', () => {
    expect(nivelImpresion(10, 80)).toBe('pocos-datos');
  });
  it('hasta 10 % está bien, hasta 20 % se vigila y más es problema', () => {
    expect(nivelImpresion(50, 8)).toBe('bien');
    expect(nivelImpresion(50, 10)).toBe('bien');
    expect(nivelImpresion(50, 15)).toBe('vigilar');
    expect(nivelImpresion(50, 20)).toBe('vigilar');
    expect(nivelImpresion(50, 20.1)).toBe('problema');
  });
  it('el porcentaje usa un decimal y no divide por cero', () => {
    expect(porcentaje(8, 66)).toBe(12.1);
    expect(porcentaje(0, 0)).toBe(0);
  });
});
