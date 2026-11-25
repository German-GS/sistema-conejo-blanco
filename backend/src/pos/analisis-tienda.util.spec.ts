import { describe, expect, it } from 'vitest';
import { agrupacionAutomatica, diasDelRango, fechaValida, inicioDePeriodo, rangoAnterior, rellenarPeriodos } from './analisis-tienda.util.js';

describe('análisis de tienda: fechas', () => {
  it('cuenta los días con ambos extremos', () => {
    expect(diasDelRango('2026-11-01', '2026-11-30')).toBe(30);
    expect(diasDelRango('2026-11-25', '2026-11-25')).toBe(1);
    expect(diasDelRango(null, '2026-11-25')).toBeNull();
  });

  it('el período anterior tiene el mismo largo y termina el día antes', () => {
    expect(rangoAnterior('2026-11-01', '2026-11-30')).toEqual(['2026-10-02', '2026-10-31']);
    expect(rangoAnterior('2026-11-25', '2026-11-25')).toEqual(['2026-11-24', '2026-11-24']);
    expect(rangoAnterior('2026-03-01', '2026-03-07')).toEqual(['2026-02-22', '2026-02-28']);
    expect(rangoAnterior('2026-11-01', null)).toBeNull();
  });

  it('escoge la agrupación según el largo', () => {
    expect(agrupacionAutomatica('2026-11-01', '2026-11-25')).toBe('dia');
    expect(agrupacionAutomatica('2026-08-01', '2026-11-25')).toBe('semana');
    expect(agrupacionAutomatica('2024-01-01', '2026-11-25')).toBe('mes');
    expect(agrupacionAutomatica(null, null)).toBe('mes');
  });

  it('rechaza fechas que no existen', () => {
    expect(fechaValida('2026-02-30')).toBe(false);
    expect(fechaValida('2026-11-25')).toBe(true);
    expect(fechaValida('25/11/2026')).toBe(false);
  });

  it('la semana empieza el lunes y el mes el día 1', () => {
    expect(inicioDePeriodo('2026-11-25', 'semana')).toBe('2026-11-23'); // miércoles → lunes
    expect(inicioDePeriodo('2026-11-23', 'semana')).toBe('2026-11-23');
    expect(inicioDePeriodo('2026-11-29', 'semana')).toBe('2026-11-23'); // domingo
    expect(inicioDePeriodo('2026-11-25', 'mes')).toBe('2026-11-01');
  });

  it('completa con ceros los períodos sin ventas', () => {
    const vacio = (periodo: string) => ({ periodo, ventas: 0 });
    const dias = rellenarPeriodos([{ periodo: '2026-11-02', ventas: 5 }], 'dia', '2026-11-01', '2026-11-04', vacio);
    expect(dias.map((d) => d.periodo)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']);
    expect(dias.map((d) => d.ventas)).toEqual([0, 5, 0, 0]);
    const meses = rellenarPeriodos([{ periodo: '2026-01-01', ventas: 1 }, { periodo: '2026-03-01', ventas: 3 }], 'mes', null, null, vacio);
    expect(meses.map((d) => d.periodo)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
    const semanas = rellenarPeriodos([], 'semana', '2026-11-25', '2026-12-02', vacio);
    expect(semanas.map((d) => d.periodo)).toEqual(['2026-11-23', '2026-11-30']);
    expect(rellenarPeriodos([], 'dia', null, null, vacio)).toEqual([]);
  });
});
