// Formato estándar del código de producto:
//   2 letras mayúsculas + espacio + hasta 4 dígitos            KW 223
//   opcional: 1 a 3 letras pegadas a los dígitos               JK 013A, JK 013W
//   opcional: guion + hasta 2 dígitos                          KW 223-1
//   opcional: talla o letras (1 a 3) pegadas al guion/número   KW 223-1L, KW 223-1XS, JK 46-LA
export const CODIGO_PRODUCTO_REGEX = /^[A-Z]{2} \d{1,4}[A-Z]{0,3}(-(\d{1,2}[A-Z]{0,3}|[A-Z]{1,3}))?$/;

export const CODIGO_PRODUCTO_MENSAJE =
  'El código debe ser dos letras mayúsculas, un espacio y hasta 4 dígitos, opcionalmente con letras pegadas a los dígitos o seguido de -número y talla (o -letras). Ej. "KW 223", "JK 013A", "KW 223-1L", "KW 223-1XS" o "JK 46-LA".';

// Acomoda lo que teclea la gente al formato estándar antes de validar:
// mayúsculas, sin espacios de más, "KW223" → "KW 223", "kw 223 - 1 l" →
// "KW 223-1L". Si después de acomodarlo sigue sin cumplir el formato, la
// validación lo rechaza — esto solo evita rechazar por detalles de tipeo.
export function normalizarCodigoProducto(valor: unknown): unknown {
  if (typeof valor !== 'string') return valor;
  return valor
    .trim()
    .toUpperCase()
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^([A-Z]{2})\s*(\d)/, '$1 $2')
    .replace(/(-\d+)\s+([A-Z]+)$/, '$1$2')
    .replace(/^([A-Z]{2} \d{1,4})\s+([A-Z]{1,3})$/, '$1$2');
}
