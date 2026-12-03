// Cuentas de IVA de la entrada por factura. La persona copia lo que dice el papel y la caja hace las cuentas:
// el IVA NO se quita restando el 13 % del precio, se quita DIVIDIENDO entre 1,13.
export const TASAS_IVA = [13, 4, 2, 1, 0];

export const redondear2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// Precio sin IVA a partir de uno que ya lo trae incluido (375 con IVA 13 % → 331,86).
export const sinIva = (conIva, tasa = 13) => Number(conIva) / (1 + (Number(tasa) || 0) / 100);
// Precio con IVA a partir de uno sin IVA (331,86 → 375,00).
export const conIva = (sin, tasa = 13) => Number(sin) * (1 + (Number(tasa) || 0) / 100);

// Costo de UNA unidad (par, pieza…) sin IVA, con 2 decimales, a partir del total de la línea que dice el papel.
// preciosConIva: el papel trae los precios con el IVA incluido.
export function costoPorUnidad(totalLinea, cantidad, tasa, preciosConIva) {
  const total = Number(totalLinea);
  const cant = Math.round(Number(cantidad)) || 0;
  if (!(total > 0) || cant <= 0) return null;
  return redondear2((preciosConIva ? sinIva(total, tasa) : total) / cant);
}

// Unidades a partir de docenas (1 docena = 12).
export const docenasAUnidades = (docenas) => (Number(docenas) > 0 ? Math.round(Number(docenas) * 12) : 0);

// ¿El número que se anotó como total se parece a la OTRA forma del total? Sirve para avisar cuando se anotó el «Total a pagar»
// (con IVA) en la casilla de sin IVA, o al revés. Devuelve 'con' si se parece al total con IVA de los productos, 'sin' si se parece
// al total sin IVA, o null.
export function totalParece(tipeado, sumaSin, sumaCon) {
  const t = Number(tipeado);
  if (!(t > 0) || !(sumaSin > 0)) return null;
  const margen = (suma) => Math.max(1, suma * 0.002);
  if (Math.abs(t - sumaCon) <= margen(sumaCon) && Math.abs(sumaCon - sumaSin) > margen(sumaSin)) return 'con';
  if (Math.abs(t - sumaSin) <= margen(sumaSin) && Math.abs(sumaCon - sumaSin) > margen(sumaSin)) return 'sin';
  return null;
}
