import { describe, expect, it } from 'vitest';
// @ts-expect-error: módulo JavaScript de la app (se prueba aquí porque la app no tiene su propio corredor de pruebas)
import { costoPorUnidad, docenasAUnidades, redondear2, sinIva, conIva, totalParece } from '../../../app/src/lib/iva.js';

// Las cuentas de la factura del recibo de Las Medias del 3-dic-2026 (precios con IVA 13 % incluido).
describe('IVA de la entrada por factura', () => {
  it('el IVA se quita dividiendo entre 1,13, no restando el 13 %', () => {
    expect(redondear2(sinIva(375, 13))).toBe(331.86);
    expect(redondear2(conIva(331.86, 13))).toBe(375);
    expect(redondear2(375 * 0.87)).toBe(326.25); // el error de restar el 13 %: da otro número
    expect(redondear2(sinIva(77500, 13))).toBe(68584.07);
  });

  it('saca el costo por par desde el total de la línea del papel', () => {
    expect(costoPorUnidad(22500, 60, 13, true)).toBe(331.86);
    expect(costoPorUnidad(20000, 120, 13, true)).toBe(147.49);
    expect(costoPorUnidad(17000, 60, 13, true)).toBe(250.74);
    expect(costoPorUnidad(18000, 120, 13, true)).toBe(132.74);
    expect(costoPorUnidad(20900, 24, 13, false)).toBe(870.83); // factura sin IVA: total de la línea ÷ unidades
    expect(costoPorUnidad(1000, 10, 1, true)).toBe(99.01); // IVA del 1 %
    expect(costoPorUnidad(0, 10, 13, true)).toBeNull();
    expect(costoPorUnidad(1000, 0, 13, true)).toBeNull();
  });

  it('los costos del recibo suman el total sin IVA de la factura (dentro de la tolerancia)', () => {
    const suma = 60 * 331.86 + 120 * 147.49 + 60 * 250.74 + 120 * 132.74;
    expect(Math.abs(suma - 68584)).toBeLessThan(1.8);
  });

  it('convierte docenas a unidades', () => {
    expect(docenasAUnidades(5)).toBe(60);
    expect(docenasAUnidades(10)).toBe(120);
    expect(docenasAUnidades(0)).toBe(0);
    expect(docenasAUnidades('')).toBe(0);
  });

  it('avisa cuando el total anotado es la otra forma del total', () => {
    // Factura 36652: subtotal sin IVA 597.049,92; con IVA 674.666,41. Anotó el «Total a pagar» como si fuera sin IVA.
    expect(totalParece(674666.5, 597049.92, 674666.41)).toBe('con');
    expect(totalParece(597050, 597049.92, 674666.41)).toBe('sin');
    expect(totalParece(500000, 597049.92, 674666.41)).toBeNull();
    expect(totalParece(0, 597049.92, 674666.41)).toBeNull();
    expect(totalParece(100, 0, 0)).toBeNull();
    // con IVA 0 % no hay nada que confundir
    expect(totalParece(1000, 1000, 1000)).toBeNull();
  });
});
