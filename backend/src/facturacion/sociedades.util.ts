import { redondear } from '../common/utils/dinero.util.js';
import { SOCIEDAD_PRINCIPAL } from '../common/sociedades.js';

export interface LineaConSociedad {
  sociedadId?: string | null;
  montoLinea: number | string;
}

export interface TotalesSociedad {
  sociedadId: string;
  subtotal: number;
  ivaPorcentaje: number;
  ivaMonto: number;
  total: number;
}

// Agrupa las líneas por la sociedad que factura cada una y calcula, por sociedad, subtotal + IVA (con la
// tarifa de ESA sociedad) + total. El orden es el de la primera aparición: la sociedad principal primero
// si tiene líneas, para que las facturas salgan siempre en el mismo orden.
export function totalesPorSociedad(lineas: LineaConSociedad[], tarifas: Map<string, number>): TotalesSociedad[] {
  const acumulado = new Map<string, number>();
  for (const l of lineas) {
    const id = l.sociedadId || SOCIEDAD_PRINCIPAL;
    acumulado.set(id, (acumulado.get(id) ?? 0) + Number(l.montoLinea));
  }
  const ids = [...acumulado.keys()].sort((a, b) => (a === SOCIEDAD_PRINCIPAL ? -1 : b === SOCIEDAD_PRINCIPAL ? 1 : a.localeCompare(b)));
  return ids.map((sociedadId) => {
    const subtotal = redondear(acumulado.get(sociedadId)!);
    const ivaPorcentaje = tarifas.get(sociedadId) ?? 13;
    const ivaMonto = redondear(subtotal * (ivaPorcentaje / 100));
    return { sociedadId, subtotal, ivaPorcentaje, ivaMonto, total: redondear(subtotal + ivaMonto) };
  });
}

// Totales del pedido completo (suma de lo de cada sociedad). Si todas las líneas llevan la misma tarifa,
// ivaPorcentaje es esa; si se mezclan, es el porcentaje efectivo sobre el subtotal.
export function totalesDePedido(porSociedad: TotalesSociedad[]): { subtotal: number; ivaPorcentaje: number; ivaMonto: number; total: number } {
  const subtotal = redondear(porSociedad.reduce((a, t) => a + t.subtotal, 0));
  const ivaMonto = redondear(porSociedad.reduce((a, t) => a + t.ivaMonto, 0));
  const tarifas = new Set(porSociedad.map((t) => t.ivaPorcentaje));
  const ivaPorcentaje = tarifas.size === 1 ? [...tarifas][0] : subtotal > 0 ? redondear((ivaMonto / subtotal) * 100) : 0;
  return { subtotal, ivaPorcentaje, ivaMonto, total: redondear(subtotal + ivaMonto) };
}
