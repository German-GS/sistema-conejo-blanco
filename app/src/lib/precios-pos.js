// Listas de precio de la caja (copia de backend/src/pos/precios-pos.ts: las mismas reglas, para calcular el tiquete en la terminal).
// detalle = precio 1 (único que admite rebajo); promo = precio 2 (pares del mismo código, desde el mínimo);
// mayorista = precio 3 (cliente mayorista, cualquier cantidad). El servidor vuelve a validar al recibir la venta.

export const PROMO_MINIMO_PARES_POR_DEFECTO = 3;

// Precio de la lista pedida para una variante. null si esa lista no aplica a ese producto o cliente.
export function precioDeLista(v, lista, clienteMayorista) {
  if (lista === 'mayorista') return clienteMayorista && v.aplicaMayorista && v.precio3 != null ? Number(v.precio3) : null;
  if (lista === 'promo') return v.aplicaPromo && v.precio2 != null ? Number(v.precio2) : null;
  return Number(v.precio);
}

// Lista que corresponde a una línea. El mayorista gana sobre la promo; el precio normal (decisión del cajero) no lleva lista.
export function listaEsperada(v, paresDelCodigo, clienteMayorista, precioNormal, minimoPares = PROMO_MINIMO_PARES_POR_DEFECTO) {
  if (precioNormal) return 'detalle';
  if (precioDeLista(v, 'mayorista', clienteMayorista) !== null) return 'mayorista';
  const minimo = Number(v.promoMinimo) > 0 ? Number(v.promoMinimo) : minimoPares; // cada producto puede tener su propio mínimo (3, 6…)
  if (paresDelCodigo >= minimo && precioDeLista(v, 'promo', clienteMayorista) !== null) return 'promo';
  return 'detalle';
}

// Precio más bajo al que puede llegar un rebajo: ni el costo, ni el precio de promoción o mayorista del producto.
export function pisoRebajo(v, piso) {
  const referencias = [v.aplicaPromo ? v.precio2 : null, v.aplicaMayorista ? v.precio3 : null].filter((p) => p != null).map(Number);
  return Math.max(Number(piso) || 0, ...referencias);
}

export const NOMBRE_LISTA = { detalle: 'Precio normal', promo: 'Promoción', mayorista: 'Mayorista' };
