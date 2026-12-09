import { describe, expect, it } from 'vitest';
import { calcularCorreccionLinea, sumaDeLineas, textoCorreccionLinea } from './correccion-entrada.util.js';

const linea = { codigo: 'MA-T-0001', cantidad: 60, costo: 548.67, costoAntes: 1033.33, costoDespues: 699.08, existenciaAntes: 27 };

describe('corregir una entrada por factura', () => {
  it('rebaja las unidades y recalcula el costo promedio', () => {
    const r = calcularCorreccionLinea(linea, 36, 914.45, 39, 699.08);
    expect(r.delta).toBe(-24);
    expect(r.nuevoPromedio).toBeCloseTo((27 * 1033.33 + 36 * 914.45) / 63, 1);
  });

  it('sin existencia anterior el costo promedio es el costo de lo recibido', () => {
    const r = calcularCorreccionLinea({ ...linea, existenciaAntes: 0, costoAntes: null, costoDespues: 579.65 }, 36, 966.08, 48, 579.65);
    expect(r.nuevoPromedio).toBe(966.08);
  });

  it('no deja rebajar más de lo que hay hoy', () => {
    expect(() => calcularCorreccionLinea(linea, 36, 914.45, 10, 699.08)).toThrow(/hoy hay 10/);
  });

  it('si el costo promedio ya cambió con otra compra, no lo toca', () => {
    const r = calcularCorreccionLinea(linea, 36, 914.45, 39, 800);
    expect(r.delta).toBe(-24);
    expect(r.nuevoPromedio).toBeNull();
    expect(r.motivoSinPromedio).toMatch(/otra compra/);
  });

  it('aumentar la cantidad también se permite', () => {
    expect(calcularCorreccionLinea(linea, 72, 457.22, 0, 699.08).delta).toBe(12);
  });

  it('rechaza cantidades que no son enteros de 1 o más', () => {
    expect(() => calcularCorreccionLinea(linea, 0, 1, 99, 699.08)).toThrow(/entero/);
    expect(() => calcularCorreccionLinea(linea, 2.5, 1, 99, 699.08)).toThrow(/entero/);
  });

  it('suma y texto de la corrección', () => {
    expect(sumaDeLineas([{ cantidad: 36, costo: 914.45 }, { cantidad: 36, costo: 966.08 }])).toBeCloseTo(67_699.08, 1);
    expect(textoCorreccionLinea('MA-T-0001', { cantidad: 60, costo: 548.67 }, { cantidad: 36, costo: 914.45 })).toBe('MA-T-0001 cantidad 60 → 36, costo ₡548.67 → ₡914.45');
  });
});
