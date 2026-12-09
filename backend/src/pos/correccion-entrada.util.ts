import { redondear } from '../common/utils/dinero.util.js';
import { costoPromedioNuevo } from './costo-promedio.util.js';

// Corregir una entrada por factura ya guardada (cantidad y costo de cada producto). Funciones puras: el servicio las usa dentro de la transacción.

export interface LineaGuardada {
  codigo: string;
  cantidad: number;
  costo: number | null;
  costoAntes: number | null;
  costoDespues: number | null;
  existenciaAntes: number | null;
}

export interface ResultadoCorreccionLinea {
  delta: number; // pares/unidades que se suman (+) o se rebajan (−) del inventario
  nuevoPromedio: number | null; // costo promedio nuevo de la tienda; null = no se toca
  motivoSinPromedio?: string;
}

// ¿Se puede corregir esta línea y cómo queda el inventario y el costo promedio?
// - No se puede rebajar más de lo que hay hoy en la tienda (ya se vendió el resto).
// - El costo promedio solo se recalcula si nadie lo ha movido desde esta entrada (si hubo otra compra después, queda como está).
export function calcularCorreccionLinea(
  l: LineaGuardada,
  nuevaCantidad: number,
  nuevoCosto: number | null,
  stockHoy: number,
  promedioHoy: number | null,
): ResultadoCorreccionLinea {
  if (!Number.isInteger(nuevaCantidad) || nuevaCantidad < 1) throw new Error(`La cantidad de ${l.codigo} debe ser un número entero de 1 o más.`);
  const delta = nuevaCantidad - l.cantidad;
  if (delta < 0 && stockHoy + delta < 0) {
    throw new Error(`${l.codigo}: no se pueden rebajar ${-delta}; hoy hay ${stockHoy} en la tienda (ya se vendió el resto). Corrija primero el inventario.`);
  }
  if (nuevoCosto === null || l.costo === null) return { delta, nuevoPromedio: null };
  const sinMover = l.costoDespues !== null && promedioHoy !== null && Math.abs(promedioHoy - l.costoDespues) < 0.005;
  if (!sinMover) return { delta, nuevoPromedio: null, motivoSinPromedio: `${l.codigo}: el costo promedio ya cambió con otra compra; no se recalculó.` };
  return { delta, nuevoPromedio: costoPromedioNuevo(l.existenciaAntes ?? 0, l.costoAntes, nuevaCantidad, nuevoCosto) };
}

export const textoCorreccionLinea = (codigo: string, antes: { cantidad: number; costo: number | null }, despues: { cantidad: number; costo: number | null }): string => {
  const partes: string[] = [];
  if (antes.cantidad !== despues.cantidad) partes.push(`cantidad ${antes.cantidad} → ${despues.cantidad}`);
  if ((antes.costo ?? null) !== (despues.costo ?? null)) partes.push(`costo ₡${antes.costo ?? '—'} → ₡${despues.costo ?? '—'}`);
  return `${codigo} ${partes.join(', ')}`;
};

export const sumaDeLineas = (ls: Array<{ cantidad: number; costo: number | null }>): number => redondear(ls.reduce((t, l) => t + l.cantidad * (l.costo ?? 0), 0));
