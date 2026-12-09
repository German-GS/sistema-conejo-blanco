import { describe, expect, it } from 'vitest';
import { totalesDePedido, totalesPorSociedad } from './sociedades.util.js';

const tarifas = new Map([['general', 13], ['jojo-socks', 0]]);

describe('totalesPorSociedad', () => {
  it('sin sociedad en la línea cuenta como Conejo Dorado con 13 %', () => {
    const t = totalesPorSociedad([{ montoLinea: '1000.00' }, { montoLinea: 500 }], tarifas);
    expect(t).toEqual([{ sociedadId: 'general', subtotal: 1500, ivaPorcentaje: 13, ivaMonto: 195, total: 1695 }]);
  });

  it('separa por sociedad y Jojo Socks no lleva IVA', () => {
    const t = totalesPorSociedad(
      [{ sociedadId: 'jojo-socks', montoLinea: 2000 }, { sociedadId: 'general', montoLinea: 1000 }, { sociedadId: 'jojo-socks', montoLinea: 500 }],
      tarifas,
    );
    expect(t.map((x) => x.sociedadId)).toEqual(['general', 'jojo-socks']);
    expect(t[1]).toEqual({ sociedadId: 'jojo-socks', subtotal: 2500, ivaPorcentaje: 0, ivaMonto: 0, total: 2500 });
    expect(t[0].total).toBe(1130);
  });

  it('el pedido suma las dos facturas y da el porcentaje efectivo cuando se mezclan', () => {
    const t = totalesPorSociedad([{ sociedadId: 'general', montoLinea: 1000 }, { sociedadId: 'jojo-socks', montoLinea: 1000 }], tarifas);
    const p = totalesDePedido(t);
    expect(p).toEqual({ subtotal: 2000, ivaPorcentaje: 6.5, ivaMonto: 130, total: 2130 });
  });

  it('el pedido de una sola sociedad conserva su tarifa', () => {
    expect(totalesDePedido(totalesPorSociedad([{ montoLinea: 100 }], tarifas)).ivaPorcentaje).toBe(13);
    expect(totalesDePedido(totalesPorSociedad([{ sociedadId: 'jojo-socks', montoLinea: 100 }], tarifas)).ivaPorcentaje).toBe(0);
  });

  it('la suma de las facturas es exactamente el total del pedido (sin centavos perdidos)', () => {
    const t = totalesPorSociedad([{ sociedadId: 'general', montoLinea: 333.33 }, { sociedadId: 'jojo-socks', montoLinea: 111.11 }], tarifas);
    const p = totalesDePedido(t);
    expect(Math.round((t.reduce((a, x) => a + x.total, 0) - p.total) * 100)).toBe(0);
  });
});
