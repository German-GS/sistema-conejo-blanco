import { describe, expect, it } from 'vitest';
import { baseSinIva, montoComision } from './comisiones.service.js';

describe('comisiones de vendedores', () => {
  it('3,5 % del subtotal sin IVA', () => {
    expect(montoComision(100_000, 3.5)).toBe(3500);
    expect(montoComision(18_000, 3.5)).toBe(630);
  });

  it('a contado suman 7 % (3,5 por colocar + 3,5 por cobrar)', () => {
    const base = 200_000;
    expect(montoComision(base, 3.5) + montoComision(base, 3.5)).toBe(14_000);
  });

  it('un cobro trae IVA incluido: la base es la parte sin IVA', () => {
    // Factura de 100.000 + 13 % = 113.000; el cliente paga 56.500 (la mitad) → base 50.000 → comisión 1.750
    const base = baseSinIva(56_500, 100_000, 113_000);
    expect(base).toBe(50_000);
    expect(montoComision(base, 3.5)).toBe(1750);
  });

  it('varios abonos suman lo mismo que un pago completo', () => {
    const partes = [30_000, 50_000, 33_000].map((m) => montoComision(baseSinIva(m, 100_000, 113_000), 3.5));
    const total = partes.reduce((a, b) => a + b, 0);
    expect(Math.abs(total - 3500)).toBeLessThanOrEqual(0.02);
  });

  it('sin IVA (Jojo Socks) la base es el mismo cobro', () => {
    expect(baseSinIva(18_000, 18_000, 18_000)).toBe(18_000);
  });
});
