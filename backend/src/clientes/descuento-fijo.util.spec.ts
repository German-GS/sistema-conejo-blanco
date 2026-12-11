import { describe, expect, it } from 'vitest';
import { resolverDescuentoFijo } from './descuento-fijo.util.js';

describe('resolverDescuentoFijo', () => {
  it('usa el descuento de la línea y no lo apila con el general', () => {
    expect(resolverDescuentoFijo('10.00', '4.00')).toBe(4);
  });

  it('un descuento de línea de 0 gana sobre el general', () => {
    expect(resolverDescuentoFijo('10.00', '0.00')).toBe(0);
  });

  it('sin línea usa el general', () => {
    expect(resolverDescuentoFijo('5.00', null)).toBe(5);
  });

  it('un general de 0 o vacío no es descuento fijo', () => {
    expect(resolverDescuentoFijo('0.00', null)).toBeNull();
    expect(resolverDescuentoFijo(null, undefined)).toBeNull();
  });
});
