import { fechaHoyISO } from '../../../lib/format.js';
import { sumarDias } from '../../../lib/series.js';

// Rangos rápidos para los cuadros del inicio: devuelven { desde, hasta } en AAAA-MM-DD.
export const RANGOS_RAPIDOS = [
  { id: 'mes', etiqueta: 'Este mes' },
  { id: '30', etiqueta: '30 días' },
  { id: '90', etiqueta: '3 meses' },
];
export function rangoDe(id) {
  const hasta = fechaHoyISO();
  if (id === 'mes') return { desde: `${hasta.slice(0, 8)}01`, hasta };
  return { desde: sumarDias(hasta, -(Number(id) - 1)), hasta };
}
