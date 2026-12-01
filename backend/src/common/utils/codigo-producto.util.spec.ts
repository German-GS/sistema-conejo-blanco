import { describe, expect, it } from 'vitest';
import { CODIGO_PRODUCTO_REGEX, normalizarCodigoProducto } from './codigo-producto.util.js';

const valido = (c: string): boolean => CODIGO_PRODUCTO_REGEX.test(normalizarCodigoProducto(c) as string);

describe('formato del código de producto', () => {
  it('acepta los formatos de siempre', () => {
    for (const c of ['KW 223', 'KW 223-1', 'KW 223-1L', 'KW 223-1XS', 'kw223', 'kw 223 - 1 l']) expect(valido(c), c).toBe(true);
  });

  it('acepta letras pegadas a los dígitos y letras después del guion (1-dic-2026)', () => {
    for (const c of ['JK 013A', 'JK 013W', 'JK 46-LA', 'jk013a', 'JK 013 A', 'jk 46 - la', 'JK 013A-1', 'JK 013-A']) expect(valido(c), c).toBe(true);
    expect(normalizarCodigoProducto('JK 013 A')).toBe('JK 013A');
    expect(normalizarCodigoProducto('jk 46 - la')).toBe('JK 46-LA');
  });

  it('sigue rechazando lo que no es un código', () => {
    for (const c of ['K 223', 'KWX 223', 'KW', 'KW 22345', 'KW 223ABCD', 'KW 223-', 'KW 223-1LLLL', 'KW 223-123', 'KW 223 ñ', '223 KW', 'KW 223/1']) expect(valido(c), c).toBe(false);
  });
});
