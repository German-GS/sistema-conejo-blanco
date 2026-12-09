import { describe, expect, it } from 'vitest';
import { avisosDeSinpe, avisosDeTarjeta, avisosGenerales, esEfectivoATarjeta } from './vigilancia-tienda.util.js';
import { fechaDeReferenciaSinpe } from './referencia-sinpe.util.js';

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

describe('SINPE: la referencia trae la fecha del pago', () => {
  it('lee la fecha de una referencia real', () => {
    expect(fechaDeReferenciaSinpe('2026120710284000667781238')).toBe('2026-12-07');
    expect(fechaDeReferenciaSinpe(' 2026112715183010100576647 ')).toBe('2026-11-27');
  });
  it('no inventa fecha si no parece referencia SINPE', () => {
    expect(fechaDeReferenciaSinpe('12345')).toBeNull();
    expect(fechaDeReferenciaSinpe('ABC123456789012345')).toBeNull();
    expect(fechaDeReferenciaSinpe('2026133210284000667781238')).toBeNull();
    expect(fechaDeReferenciaSinpe('2026123210284000667781238')).toBeNull();
    expect(fechaDeReferenciaSinpe(undefined)).toBeNull();
  });
  it('avisa si la referencia es de otro día, falta o se repite', () => {
    const p = (referencia?: string) => [{ medio: 'sinpe', monto: 13600, referencia }];
    expect(avisosDeSinpe(p('2026120710284000667781238'), '2026-12-08', new Map())).toEqual(['SINPE con referencia del 2026-12-07, no de hoy']);
    expect(avisosDeSinpe(p('2026120810284000667781238'), '2026-12-08', new Map())).toEqual([]);
    expect(avisosDeSinpe(p(), '2026-12-08', new Map())).toEqual(['SINPE sin número de referencia (₡13600)']);
    expect(avisosDeSinpe(p('2026120810284000667781238'), '2026-12-08', new Map([['2026120810284000667781238', 'T01-001200']]))).toEqual(['SINPE 2026120810284000667781238 repetido: ya está en el tiquete T01-001200']);
  });
});
