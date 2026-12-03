// Letras con las que empiezan los códigos de la fábrica (sacadas de la lista de ítems de Alegra de Conejo Dorado, dic-2026).
// Los productos que se crean desde la caja de una tienda NO pueden empezar con estas letras: así no se confunden ni se pisan
// con los códigos de la fábrica y sus precios. Además se suman, al momento de validar, las letras de todos los productos generales
// (de fábrica) que existan en el catálogo, de modo que una línea nueva de la fábrica queda protegida sola.
export const PREFIJOS_FABRICA: readonly string[] = [
  'A', 'ALGODON', 'ARTES', 'ASA', 'B', 'BASICA', 'BLUSA', 'BR', 'CAMISETAS', 'CARETAS', 'CB', 'CF', 'CR', 'CW', 'DC', 'DEC', 'DESCUENTO', 'DH',
  'ELASTICO', 'FS', 'HOSP', 'HULTEC', 'JJ', 'JK', 'JM', 'JMK', 'JS', 'K', 'KS', 'KT', 'KW', 'NH', 'NK', 'NKR', 'NR', 'NYLON', 'PATAS',
  'PERSONALIZACION', 'PG', 'PU', 'R', 'SAP', 'SD', 'SL', 'SOR', 'SOX', 'SUBLIMADO', 'VARIOS', 'WG', 'Y', 'YM', 'ZAP',
];

// Las letras con que empieza un código: «KW 072S» → «KW», «NKR 43» → «NKR», «35» → «» (sin letras).
export function prefijoDeLetras(codigo: string): string {
  return (/^[A-Za-z]+/.exec(codigo.trim())?.[0] ?? '').toUpperCase();
}

// Forma comparable de un código: sin espacios, guiones, guiones bajos ni puntos y en mayúsculas («A 001» = «A001» = «a-001»).
export function claveCodigo(codigo: string): string {
  return codigo.toUpperCase().replace(/[\s\-_.]+/g, '');
}

// Todas las letras reservadas: las de la lista fija más las de los productos generales (de fábrica) que hay en el catálogo.
export async function prefijosReservados(consultar: (sql: string) => Promise<Array<{ p: string | null }>>): Promise<string[]> {
  const filas = await consultar(
    `SELECT DISTINCT upper(substring(codigo from '^[A-Za-z]+')) AS p FROM productos WHERE ubicacion_exclusiva_id IS NULL AND NOT es_prueba`,
  );
  return [...new Set([...PREFIJOS_FABRICA, ...filas.map((f) => f.p).filter((p): p is string => Boolean(p))])].sort();
}
