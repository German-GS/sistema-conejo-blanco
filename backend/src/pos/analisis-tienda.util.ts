// Fechas y agrupación del análisis de tienda (sin base de datos, para poder probarlas).

export type Agrupacion = 'dia' | 'semana' | 'mes';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MS_DIA = 86_400_000;

const aMs = (iso: string): number => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const aIso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const fechaValida = (v?: string | null): boolean => Boolean(v && FECHA.test(v) && aIso(aMs(v)) === v);

// Días que abarca el rango (ambos extremos incluidos). Sin uno de los extremos no hay duración.
export function diasDelRango(desde: string | null, hasta: string | null): number | null {
  if (!desde || !hasta) return null;
  return Math.round((aMs(hasta) - aMs(desde)) / MS_DIA) + 1;
}

// Período inmediatamente anterior y del mismo largo (para comparar). Solo existe si el rango está completo.
export function rangoAnterior(desde: string | null, hasta: string | null): [string, string] | null {
  const dias = diasDelRango(desde, hasta);
  if (!desde || !dias || dias < 1) return null;
  return [aIso(aMs(desde) - dias * MS_DIA), aIso(aMs(desde) - MS_DIA)];
}

// Agrupación por defecto de la tendencia según lo largo del rango: día hasta ~2 meses, semana hasta ~1 año, luego mes.
export function agrupacionAutomatica(desde: string | null, hasta: string | null): Agrupacion {
  const dias = diasDelRango(desde, hasta);
  if (dias === null) return 'mes';
  if (dias <= 62) return 'dia';
  if (dias <= 400) return 'semana';
  return 'mes';
}

export const esAgrupacion = (v: unknown): v is Agrupacion => v === 'dia' || v === 'semana' || v === 'mes';

const lunesDe = (ms: number): number => ms - ((new Date(ms).getUTCDay() + 6) % 7) * MS_DIA;

// Primer día del período al que pertenece una fecha (la semana empieza el lunes, igual que date_trunc de Postgres).
export function inicioDePeriodo(iso: string, agr: Agrupacion): string {
  if (agr === 'semana') return aIso(lunesDe(aMs(iso)));
  if (agr === 'mes') return `${iso.slice(0, 8)}01`;
  return iso;
}

function siguientePeriodo(iso: string, agr: Agrupacion): string {
  if (agr === 'dia') return aIso(aMs(iso) + MS_DIA);
  if (agr === 'semana') return aIso(aMs(iso) + 7 * MS_DIA);
  return aIso(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 1));
}

const MAX_PERIODOS = 800;

// Completa con ceros los períodos sin ventas, para que el gráfico muestre los huecos y no una línea engañosa.
export function rellenarPeriodos<T extends { periodo: string }>(filas: T[], agr: Agrupacion, desde: string | null, hasta: string | null, vacio: (periodo: string) => T): T[] {
  if (!filas.length && !(desde && hasta)) return [];
  const primero = inicioDePeriodo(desde ?? filas[0].periodo, agr);
  const ultimo = inicioDePeriodo(hasta ?? filas[filas.length - 1].periodo, agr);
  const porPeriodo = new Map(filas.map((f) => [f.periodo, f]));
  const salida: T[] = [];
  for (let p = primero; p <= ultimo; p = siguientePeriodo(p, agr)) {
    salida.push(porPeriodo.get(p) ?? vacio(p));
    if (salida.length > MAX_PERIODOS) return filas;
  }
  // Ventas fuera del rango pedido no deberían existir, pero si aparecen no se pierden.
  for (const f of filas) if (!salida.some((s) => s.periodo === f.periodo)) salida.push(f);
  return salida.sort((a, b) => a.periodo.localeCompare(b.periodo));
}
