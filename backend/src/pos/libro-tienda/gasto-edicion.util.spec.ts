import { describe, expect, it } from 'vitest';
import { cambiosDeGasto, detalleDeCorreccion, type DatosGasto } from './gasto-edicion.util.js';

const base: DatosGasto = { categoria: '5915', proveedor: 'Seguridad SA', numeroFactura: '5608', fechaFactura: '2026-11-30', monto: 6000, descripcion: 'SERVICIO ( AGUINALDO )' };

describe('cambios de un gasto con constancia', () => {
  it('sin cambios no devuelve nada', () => {
    expect(cambiosDeGasto(base, { ...base })).toEqual([]);
  });

  it('anota solo lo que cambió, con antes y después', () => {
    const c = cambiosDeGasto(base, { ...base, descripcion: 'SERVICIO DE SEGURIDAD NOCTURNA', monto: 6000.004 });
    expect(c).toHaveLength(1);
    expect(c[0]).toEqual({ campo: 'descripción', antes: 'SERVICIO ( AGUINALDO )', despues: 'SERVICIO DE SEGURIDAD NOCTURNA' });
  });

  it('usa el nombre del tipo y marca vacíos', () => {
    const c = cambiosDeGasto(base, { ...base, categoria: '5914', fechaFactura: null }, (x) => (x === '5914' ? 'papelería' : 'otros'));
    expect(c.find((x) => x.campo === 'tipo')).toEqual({ campo: 'tipo', antes: 'otros', despues: 'papelería' });
    expect(c.find((x) => x.campo === 'fecha de la factura')?.despues).toBe('(vacío)');
  });

  it('el detalle incluye el motivo', () => {
    const c = cambiosDeGasto(base, { ...base, numeroFactura: '5609' });
    expect(detalleDeCorreccion('Soxlandia', '5609', c, 'error de digitación')).toBe('Gasto de Soxlandia (factura 5609) corregido — factura: «5608» → «5609». Motivo: error de digitación');
  });
});
