// Descuento fijo que aplica a una línea de un cliente. Nunca se apila:
// un solo porcentaje por línea.
//  1) Si el cliente tiene un descuento por línea para ese producto, gana ese (incluso 0).
//  2) Si no, el general del cliente, si es mayor que 0.
//  3) Si no, null: no hay descuento fijo y aplica la regla del vendedor.
export function resolverDescuentoFijo(
  descuentoGeneral: string | number | null | undefined,
  descuentoDeLinea: string | number | null | undefined,
): number | null {
  if (descuentoDeLinea !== null && descuentoDeLinea !== undefined) return Number(descuentoDeLinea);
  if (descuentoGeneral !== null && descuentoGeneral !== undefined && Number(descuentoGeneral) > 0) return Number(descuentoGeneral);
  return null;
}
