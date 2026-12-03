import { describe, expect, it } from 'vitest';
import { PROMO_MINIMO_PARES, type PreciosVariante, listaEsperada, pisoRebajo, precioDeLista } from './precios-pos.js';

const producto: PreciosVariante = { precioTienda: 1000, precioTienda2: 600, precioTienda3: 500, aplicaPromo: true, aplicaMayorista: true };

describe('precioDeLista', () => {
  it('detalle es el precio 1', () => {
    expect(precioDeLista(producto, 'detalle', false)).toBe(1000);
  });
  it('promo es el precio 2 solo si el producto entra en la promoción', () => {
    expect(precioDeLista(producto, 'promo', false)).toBe(600);
    expect(precioDeLista({ ...producto, aplicaPromo: false }, 'promo', false)).toBeNull();
    expect(precioDeLista({ ...producto, precioTienda2: null }, 'promo', false)).toBeNull();
  });
  it('mayorista requiere cliente mayorista, marca y precio 3', () => {
    expect(precioDeLista(producto, 'mayorista', true)).toBe(500);
    expect(precioDeLista(producto, 'mayorista', false)).toBeNull();
    expect(precioDeLista({ ...producto, aplicaMayorista: false }, 'mayorista', true)).toBeNull();
    expect(precioDeLista({ ...producto, precioTienda3: null }, 'mayorista', true)).toBeNull();
  });
});

describe('listaEsperada', () => {
  it('la promoción aplica desde el mínimo de pares del mismo código, no solo en 3, 6 o 12', () => {
    expect(PROMO_MINIMO_PARES).toBe(3);
    expect(listaEsperada(producto, 2, false, false)).toBe('detalle');
    expect(listaEsperada(producto, 3, false, false)).toBe('promo');
    expect(listaEsperada(producto, 4, false, false)).toBe('promo');
    expect(listaEsperada(producto, 7, false, false)).toBe('promo');
  });
  it('el mayorista aplica a cualquier cantidad y gana sobre la promoción', () => {
    expect(listaEsperada(producto, 1, true, false)).toBe('mayorista');
    expect(listaEsperada(producto, 10, true, false)).toBe('mayorista');
  });
  it('el precio normal (elegido por el cajero) siempre es detalle', () => {
    expect(listaEsperada(producto, 6, true, true)).toBe('detalle');
    expect(listaEsperada(producto, 6, false, true)).toBe('detalle');
  });
  it('un producto sin marca siempre va a precio 1', () => {
    const sinMarca = { ...producto, aplicaPromo: false, aplicaMayorista: false };
    expect(listaEsperada(sinMarca, 12, true, false)).toBe('detalle');
  });
});

describe('pisoRebajo', () => {
  it('un rebajo no baja del precio de promoción ni del mayorista, aunque el costo sea más bajo', () => {
    expect(pisoRebajo(producto, 300)).toBe(600);
  });
  it('si el producto no tiene esas marcas, solo cuenta el costo', () => {
    expect(pisoRebajo({ ...producto, aplicaPromo: false, aplicaMayorista: false }, 300)).toBe(300);
  });
  it('si el costo es más alto que las listas, el costo manda', () => {
    expect(pisoRebajo(producto, 700)).toBe(700);
  });
});

describe('promoción desde N unidades (por producto)', () => {
  it('por defecto empieza en 3 y con promoMinimo 6 empieza en 6', () => {
    expect(listaEsperada(producto, 2, false, false)).toBe('detalle');
    expect(listaEsperada(producto, 3, false, false)).toBe('promo');
    const desdeSeis = { ...producto, promoMinimo: 6 };
    expect(listaEsperada(desdeSeis, 3, false, false)).toBe('detalle');
    expect(listaEsperada(desdeSeis, 5, false, false)).toBe('detalle');
    expect(listaEsperada(desdeSeis, 6, false, false)).toBe('promo');
  });
});
