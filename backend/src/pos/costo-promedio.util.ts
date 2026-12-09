import { redondear } from '../common/utils/dinero.util.js';

// Costo promedio de la tienda tras recibir pares a un costo nuevo: lo que ya había (a su costo) más lo recibido, ponderado por pares.
// Sin existencias antes, queda el costo de lo recibido; sin costo anterior conocido, se toma el de lo recibido.
export function costoPromedioNuevo(antes: number, costoAntes: number | null, entran: number, costoEntra: number): number {
  const previos = Math.max(antes, 0);
  if (entran <= 0) return costoAntes ?? costoEntra;
  if (previos === 0) return redondear(costoEntra);
  return redondear((previos * (costoAntes ?? costoEntra) + entran * costoEntra) / (previos + entran));
}
