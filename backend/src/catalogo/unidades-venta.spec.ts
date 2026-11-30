import { describe, expect, it } from 'vitest';
import { NOMBRE_UNIDAD, UNIDADES_VENTA, UNIDAD_POR_DEFECTO, esUnidadVenta } from './unidades-venta.js';

describe('unidades de venta de la tienda', () => {
  it('la unidad por defecto es el par y todas las unidades tienen su singular y su plural', () => {
    expect(UNIDAD_POR_DEFECTO).toBe('par');
    for (const u of UNIDADES_VENTA) expect(NOMBRE_UNIDAD[u].singular && NOMBRE_UNIDAD[u].plural).toBeTruthy();
    expect(NOMBRE_UNIDAD.par.plural).toBe('pares');
  });
  it('solo acepta las unidades de la lista', () => {
    expect(esUnidadVenta('pieza')).toBe(true);
    expect(esUnidadVenta('metro')).toBe(false);
    expect(esUnidadVenta(undefined)).toBe(false);
  });
});
