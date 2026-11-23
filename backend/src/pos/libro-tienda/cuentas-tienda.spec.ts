import { describe, expect, it } from 'vitest';
import { CUENTA_TIENDA, consolidarLineas } from './cuentas-tienda.js';

describe('consolidarLineas', () => {
  it('traduce las cuentas de la tienda a las de la empresa', () => {
    const r = consolidarLineas([
      { cuenta: CUENTA_TIENDA.GAVETA, debe: 10000 },
      { cuenta: CUENTA_TIENDA.VENTAS, haber: 10000 },
    ]);
    expect(r).toEqual([
      { codigoCuenta: '1100', debe: 10000, haber: undefined },
      { codigoCuenta: '4100', debe: undefined, haber: 10000 },
    ]);
  });

  it('un gasto por categoría va a la cuenta de gastos de la empresa', () => {
    const r = consolidarLineas([
      { cuenta: '5911', debe: 5000 },
      { cuenta: CUENTA_TIENDA.GAVETA, haber: 5000 },
    ]);
    expect(r[0].codigoCuenta).toBe('5900');
  });

  it('los cobros con tarjeta, SINPE o depósitos usan la cuenta de la empresa que indica cada línea', () => {
    const r = consolidarLineas([
      { cuenta: CUENTA_TIENDA.COBROS_ELECTRONICOS, debe: 23400, cuentaEmpresa: '1112' },
      { cuenta: CUENTA_TIENDA.VENTAS, haber: 23400 },
    ]);
    expect(r[0].codigoCuenta).toBe('1112');
  });

  it('una cuenta que necesita cuenta de la empresa y no la trae se rechaza', () => {
    expect(() => consolidarLineas([{ cuenta: CUENTA_TIENDA.COBROS_ELECTRONICOS, debe: 100 }, { cuenta: CUENTA_TIENDA.VENTAS, haber: 100 }])).toThrow(/cuenta de la empresa/);
  });

  it('un asiento que no cuadra se rechaza', () => {
    expect(() => consolidarLineas([{ cuenta: CUENTA_TIENDA.GAVETA, debe: 100 }, { cuenta: CUENTA_TIENDA.VENTAS, haber: 90 }])).toThrow(/no cuadra/);
  });

  it('una cuenta que no existe se rechaza', () => {
    expect(() => consolidarLineas([{ cuenta: '9999', debe: 1 }, { cuenta: CUENTA_TIENDA.VENTAS, haber: 1 }])).toThrow(/no existe/);
  });

  it('una línea sin debe ni haber o con ambos se rechaza', () => {
    expect(() => consolidarLineas([{ cuenta: CUENTA_TIENDA.GAVETA, debe: 0 }, { cuenta: CUENTA_TIENDA.VENTAS, haber: 0 }])).toThrow();
    expect(() => consolidarLineas([{ cuenta: CUENTA_TIENDA.GAVETA, debe: 5, haber: 5 }, { cuenta: CUENTA_TIENDA.VENTAS, haber: 0 }])).toThrow();
  });
});
