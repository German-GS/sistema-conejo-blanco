// Listas de precio de la caja (POS). Reglas de negocio puras, sin base de datos, para poder probarlas.
//
// - detalle: precio 1 (precio de tienda). Es el único que admite rebajo por porcentaje.
// - promo: precio 2. Aplica a los pares de un mismo código (todos los colores juntos) cuando el tiquete lleva
//   al menos PROMO_MINIMO_PARES pares de ese código; aplica solo a productos marcados como «aplica promo».
// - mayorista: precio 3. Aplica a cualquier cantidad, cuando el cliente del tiquete es mayorista y el producto
//   está marcado como «aplica mayorista».
//
// La terminal decide la lista de cada línea (y el cajero puede pedir el precio normal). El servidor vuelve a
// calcular lo esperado: si no coincide con lo cobrado deja alerta en la venta; el piso (costo) y el rebajo
// sí se rechazan como antes.

export const PROMO_MINIMO_PARES = 3;

export const LISTAS_PRECIO = ['detalle', 'promo', 'mayorista'] as const;
export type ListaPrecio = (typeof LISTAS_PRECIO)[number];

export interface PreciosVariante {
  precioTienda: number | null; // precio 1
  precioTienda2: number | null; // precio 2 (promoción)
  precioTienda3: number | null; // precio 3 (mayorista)
  aplicaPromo: boolean;
  aplicaMayorista: boolean;
  promoMinimo?: number; // desde cuántas unidades del mismo código aplica la promoción (por defecto PROMO_MINIMO_PARES)
}

// Precio de la lista pedida para una variante. null si esa lista no aplica a ese producto.
export function precioDeLista(v: PreciosVariante, lista: ListaPrecio, clienteMayorista: boolean): number | null {
  if (lista === 'mayorista') return clienteMayorista && v.aplicaMayorista && v.precioTienda3 !== null ? v.precioTienda3 : null;
  if (lista === 'promo') return v.aplicaPromo && v.precioTienda2 !== null ? v.precioTienda2 : null;
  return v.precioTienda;
}

// Lista que corresponde a una línea. El mayorista gana sobre la promo; el precio normal (opción del cajero) no lleva lista.
export function listaEsperada(v: PreciosVariante, paresDelCodigo: number, clienteMayorista: boolean, precioNormal: boolean): ListaPrecio {
  if (precioNormal) return 'detalle';
  if (precioDeLista(v, 'mayorista', clienteMayorista) !== null) return 'mayorista';
  if (paresDelCodigo >= (v.promoMinimo ?? PROMO_MINIMO_PARES) && precioDeLista(v, 'promo', clienteMayorista) !== null) return 'promo';
  return 'detalle';
}

// Un rebajo en caja no puede dejar el precio por debajo del precio de promoción o mayorista del producto,
// ni por debajo del piso (costo). Devuelve el precio más bajo permitido para un rebajo.
export function pisoRebajo(v: PreciosVariante, piso: number): number {
  const referencias = [v.aplicaPromo ? v.precioTienda2 : null, v.aplicaMayorista ? v.precioTienda3 : null].filter(
    (p): p is number => p !== null && p !== undefined,
  );
  return Math.max(piso, ...referencias);
}
