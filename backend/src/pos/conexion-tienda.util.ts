// La caja anota en Actividad lo que mide de su conexión con un texto legible seguido de un bloque «[clave=valor …]» que esta función lee.
// Tipos: internet_caido (se cortó la comunicación con el servidor), caja_detenida (la caja dejó de correr un rato: se colgó o se cerró) y
// red_resumen (resumen de los sondeos de una hora; no se muestra en Actividad).
export const TIPOS_CONEXION = ['internet_caido', 'caja_detenida', 'red_resumen'] as const;

export function leerBloque(detalle: string): Record<string, string> {
  const m = /\[([^\]]*)\]\s*$/.exec(detalle ?? '');
  const salida: Record<string, string> = {};
  if (!m) return salida;
  for (const par of m[1].split(/\s+/)) {
    const i = par.indexOf('=');
    if (i > 0) salida[par.slice(0, i)] = par.slice(i + 1);
  }
  return salida;
}

const entero = (v: string | undefined): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
};

export interface Caida { segundos: number; perdidos: number; causa: 'internet' | 'servidor' | 'desconocida' }
export interface Detencion { segundos: number; oculta: boolean }
export interface ResumenHora { enviados: number; perdidos: number; msMedio: number; msMax: number; hora: string }

export const leerCaida = (detalle: string): Caida => {
  const b = leerBloque(detalle);
  return { segundos: entero(b.d), perdidos: entero(b.p), causa: b.k === 'internet' || b.k === 'servidor' ? b.k : 'desconocida' };
};
export const leerDetencion = (detalle: string): Detencion => {
  const b = leerBloque(detalle);
  return { segundos: entero(b.d), oculta: b.o === '1' };
};
export const leerResumenHora = (detalle: string): ResumenHora => {
  const b = leerBloque(detalle);
  return { enviados: entero(b.e), perdidos: entero(b.p), msMedio: entero(b.m), msMax: entero(b.x), hora: b.h ?? '' };
};

export const porcentaje = (parte: number, total: number): number => (total > 0 ? Math.round((parte * 1000) / total) / 10 : 0);
