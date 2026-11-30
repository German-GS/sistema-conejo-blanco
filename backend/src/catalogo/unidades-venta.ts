// Unidad en que se vende y se cuenta un producto en la tienda. Antes todo era «par»; la ropa interior, las pijamas y otros se venden por pieza, juego, etc.
// La cantidad sigue siendo un entero en las mismas columnas: la unidad solo cambia cómo se nombra y se muestra.
export const UNIDADES_VENTA = ['par', 'pieza', 'juego', 'paquete', 'docena'] as const;
export type UnidadVenta = (typeof UNIDADES_VENTA)[number];
export const UNIDAD_POR_DEFECTO: UnidadVenta = 'par';

export const NOMBRE_UNIDAD: Record<UnidadVenta, { singular: string; plural: string }> = {
  par: { singular: 'par', plural: 'pares' },
  pieza: { singular: 'pieza', plural: 'piezas' },
  juego: { singular: 'juego', plural: 'juegos' },
  paquete: { singular: 'paquete', plural: 'paquetes' },
  docena: { singular: 'docena', plural: 'docenas' },
};

export const esUnidadVenta = (v: unknown): v is UnidadVenta => typeof v === 'string' && (UNIDADES_VENTA as readonly string[]).includes(v);
