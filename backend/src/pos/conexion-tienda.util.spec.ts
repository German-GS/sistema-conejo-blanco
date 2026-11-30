import { describe, expect, it } from 'vitest';
import { leerBloque, leerCaida, leerDetencion, leerResumenHora, porcentaje } from './conexion-tienda.util.js';

describe('conexión de la caja: lectura de lo que anota la caja', () => {
  it('lee el bloque final con clave=valor', () => {
    expect(leerBloque('Se fue el internet 4 min [d=260 p=26 k=internet]')).toEqual({ d: '260', p: '26', k: 'internet' });
    expect(leerBloque('sin bloque')).toEqual({});
  });
  it('lee una caída, con causa conocida o no', () => {
    expect(leerCaida('x [d=95 p=9 k=servidor]')).toEqual({ segundos: 95, perdidos: 9, causa: 'servidor' });
    expect(leerCaida('x [d=95 p=9 k=raro]').causa).toBe('desconocida');
    expect(leerCaida('texto viejo sin bloque')).toEqual({ segundos: 0, perdidos: 0, causa: 'desconocida' });
  });
  it('lee una detención y si la ventana estaba oculta', () => {
    expect(leerDetencion('x [d=371 o=1]')).toEqual({ segundos: 371, oculta: true });
    expect(leerDetencion('x [d=60 o=0]').oculta).toBe(false);
  });
  it('lee el resumen de una hora y calcula el porcentaje perdido', () => {
    expect(leerResumenHora('x [e=360 p=2 m=85 x=1200 h=2026-11-30T16]')).toEqual({ enviados: 360, perdidos: 2, msMedio: 85, msMax: 1200, hora: '2026-11-30T16' });
    expect(porcentaje(2, 360)).toBe(0.6);
    expect(porcentaje(0, 0)).toBe(0);
  });
  it('ignora valores que no son números', () => {
    expect(leerCaida('x [d=abc p=-3 k=internet]')).toEqual({ segundos: 0, perdidos: 0, causa: 'internet' });
  });
});
