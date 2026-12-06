import { describe, expect, it } from 'vitest';
import { avisosDeTarjeta, avisosGenerales, esEfectivoATarjeta } from './vigilancia-tienda.util.js';

describe('avisosDeTarjeta', () => {
  it('avisa si la tarjeta no trae voucher', () => {
    expect(avisosDeTarjeta([{ medio: 'tarjeta', monto: 3000 }], new Map())).toEqual(['Tarjeta sin número de voucher (₡3000)']);
    expect(avisosDeTarjeta([{ medio: 'tarjeta', monto: 3000, referencia: '   ' }], new Map())).toHaveLength(1);
  });
  it('avisa si el voucher ya está en otro tiquete', () => {
    const r = avisosDeTarjeta([{ medio: 'tarjeta', monto: 4000, referencia: '403666' }], new Map([['403666', 'T01-000661']]));
    expect(r).toEqual(['Voucher 403666 repetido: ya está en el tiquete T01-000661']);
  });
  it('no avisa en efectivo ni con voucher nuevo', () => {
    expect(avisosDeTarjeta([{ medio: 'efectivo', monto: 100 }, { medio: 'tarjeta', monto: 50, referencia: '111111' }], new Map())).toEqual([]);
  });
});

describe('esEfectivoATarjeta', () => {
  it('detecta el cambio de efectivo a tarjeta', () => {
    expect(esEfectivoATarjeta('efectivo', 'tarjeta')).toBe(true);
    expect(esEfectivoATarjeta('efectivo', 'efectivo + tarjeta')).toBe(true);
  });
  it('no lo marca en los demás casos', () => {
    expect(esEfectivoATarjeta('tarjeta', 'efectivo')).toBe(false);
    expect(esEfectivoATarjeta('efectivo', 'efectivo')).toBe(false);
    expect(esEfectivoATarjeta('efectivo', null)).toBe(false);
    expect(esEfectivoATarjeta('efectivo + tarjeta', 'tarjeta')).toBe(false);
  });
});

describe('avisosGenerales', () => {
  it('avisa por día con muchas anulaciones y por lo que hay que comprobar', () => {
    const r = avisosGenerales({ anuladasPorDia: [{ dia: '2026-12-04', anuladas: 3 }, { dia: '2026-12-05', anuladas: 2 }], efectivoATarjeta: 2, sinVoucher: 1, repetidos: 0 });
    expect(r).toHaveLength(3);
    expect(r[0]).toContain('2026-12-04');
  });
  it('sin novedades no avisa', () => {
    expect(avisosGenerales({ anuladasPorDia: [{ dia: 'x', anuladas: 2 }], efectivoATarjeta: 0, sinVoucher: 0, repetidos: 0 })).toEqual([]);
  });
});
