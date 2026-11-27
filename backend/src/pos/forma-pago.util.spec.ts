import { describe, expect, it } from 'vitest';
import { aplicarCambiosFormaPago, type PagoActual } from './forma-pago.util.js';

const efectivo: PagoActual = { id: 'p1', medio: 'efectivo', monto: 4800, referencia: null, recibido: 4800, vuelto: 0 };
const tarjeta: PagoActual = { id: 'p2', medio: 'tarjeta', monto: 1000, referencia: '1234', recibido: null, vuelto: null };

describe('corregir la forma de pago de un tiquete', () => {
  it('pasa de efectivo a tarjeta con su referencia y limpia lo del efectivo', () => {
    const r = aplicarCambiosFormaPago([efectivo], [{ pagoId: 'p1', medio: 'tarjeta', referencia: ' 854424 ' }]);
    expect(r[0]).toMatchObject({ medio: 'tarjeta', referencia: '854424', recibido: null, vuelto: null, cambio: true });
    expect(r[0].descripcion).toContain('efectivo');
    expect(r[0].descripcion).toContain('tarjeta');
  });
  it('de tarjeta a efectivo deja el recibido igual al monto y sin referencia', () => {
    const r = aplicarCambiosFormaPago([tarjeta], [{ pagoId: 'p2', medio: 'efectivo' }]);
    expect(r[0]).toMatchObject({ medio: 'efectivo', referencia: null, recibido: 1000, vuelto: 0 });
  });
  it('solo cambia el pago indicado y no toca el monto', () => {
    const r = aplicarCambiosFormaPago([efectivo, tarjeta], [{ pagoId: 'p1', medio: 'sinpe', referencia: 'S-9' }]);
    expect(r[1]).toMatchObject({ medio: 'tarjeta', referencia: '1234', cambio: false });
  });
  it('permite corregir solo la referencia', () => {
    const r = aplicarCambiosFormaPago([tarjeta], [{ pagoId: 'p2', medio: 'tarjeta', referencia: '9999' }]);
    expect(r[0]).toMatchObject({ medio: 'tarjeta', referencia: '9999', cambio: true });
  });
  it('rechaza lo que no se puede', () => {
    expect(() => aplicarCambiosFormaPago([efectivo], [])).toThrow(/qué pago/);
    expect(() => aplicarCambiosFormaPago([efectivo], [{ pagoId: 'x', medio: 'tarjeta' }])).toThrow(/no pertenece/);
    expect(() => aplicarCambiosFormaPago([efectivo], [{ pagoId: 'p1', medio: 'bitcoin' }])).toThrow(/no es una forma de pago/);
    expect(() => aplicarCambiosFormaPago([efectivo], [{ pagoId: 'p1', medio: 'efectivo' }])).toThrow(/nada que cambiar/);
    expect(() => aplicarCambiosFormaPago([{ ...efectivo, medio: 'nota_credito' }], [{ pagoId: 'p1', medio: 'tarjeta' }])).toThrow(/nota de crédito/);
    expect(() => aplicarCambiosFormaPago([{ ...efectivo, vuelto: 200 }], [{ pagoId: 'p1', medio: 'tarjeta' }])).toThrow(/vuelto/);
    expect(() => aplicarCambiosFormaPago([efectivo, tarjeta], [{ pagoId: 'p1', medio: 'sinpe' }, { pagoId: 'p1', medio: 'tarjeta' }])).toThrow(/dos veces/);
  });
});
