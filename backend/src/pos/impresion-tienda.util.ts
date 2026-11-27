// Cómo leer el porcentaje de reimpresión de las ventas que no son con tarjeta (con tarjeta se reimprime a propósito para sacar
// la copia del comercio). Las cajas funcionaron en producción con cerca de un 12 % en efectivo, así que ese es el punto de partida.
export type NivelImpresion = 'pocos-datos' | 'bien' | 'vigilar' | 'problema';

export const MINIMO_VENTAS = 20;
export const LIMITE_VIGILAR = 10; // % por encima del cual conviene vigilar
export const LIMITE_PROBLEMA = 20; // % por encima del cual conviene revisar el equipo

export function nivelImpresion(ventas: number, pct: number): NivelImpresion {
  if (ventas < MINIMO_VENTAS) return 'pocos-datos';
  if (pct > LIMITE_PROBLEMA) return 'problema';
  if (pct > LIMITE_VIGILAR) return 'vigilar';
  return 'bien';
}

export const porcentaje = (parte: number, total: number): number => (total > 0 ? Math.round((parte * 1000) / total) / 10 : 0);
