// Unidad en que se vende y se cuenta cada producto en la tienda (por defecto, par). La cantidad sigue siendo un entero: la unidad solo cambia
// cómo se nombra. Las listas y los totales que mezclan unidades se escriben por unidad («120 pares · 14 piezas»).
export const UNIDADES = [
  { valor: 'par', etiqueta: 'Par', singular: 'par', plural: 'pares' },
  { valor: 'pieza', etiqueta: 'Pieza', singular: 'pieza', plural: 'piezas' },
  { valor: 'juego', etiqueta: 'Juego (conjunto)', singular: 'juego', plural: 'juegos' },
  { valor: 'paquete', etiqueta: 'Paquete', singular: 'paquete', plural: 'paquetes' },
  { valor: 'docena', etiqueta: 'Docena', singular: 'docena', plural: 'docenas' },
];
const POR_VALOR = Object.fromEntries(UNIDADES.map((u) => [u.valor, u]));

// Una unidad desconocida o ausente (productos viejos, terminales sin actualizar) se trata como par.
export const unidadValida = (u) => (POR_VALOR[u] ? u : 'par');
export const etiquetaUnidad = (u) => POR_VALOR[unidadValida(u)].etiqueta;
export const nombreUnidad = (u, n = 2) => (Number(n) === 1 ? POR_VALOR[unidadValida(u)].singular : POR_VALOR[unidadValida(u)].plural);
// «1 par», «12 pares», «3 piezas».
export const textoCantidad = (n, u) => `${n} ${nombreUnidad(u, n)}`;

// Total de una lista de { unidad, cantidad }: una frase por unidad, de la que más hay a la que menos. Vacía = «0 pares».
export function textoTotales(items) {
  const suma = new Map();
  for (const x of items) {
    const u = unidadValida(x.unidad);
    suma.set(u, (suma.get(u) ?? 0) + (Number(x.cantidad) || 0));
  }
  const partes = [...suma].filter(([, n]) => n !== 0 || suma.size === 1).sort((a, b) => b[1] - a[1]).map(([u, n]) => textoCantidad(n, u));
  return partes.length ? partes.join(' · ') : '0 pares';
}
