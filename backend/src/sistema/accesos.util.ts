// Registro de ingresos al sistema («quién entró, quién falló, quién fue bloqueado») para la vista «Accesos» del
// Panel Conejo. Cada sistema guarda sus eventos a su manera; esta función solo los ordena en una forma común.
// Es idéntica en los tres sistemas (los proyectos son independientes) y tiene pruebas.

export type ResultadoAcceso = 'ok' | 'fallido' | 'bloqueo' | 'denegado';

export interface EventoAcceso {
  id: string;
  creadoEn: string; // ISO
  resultado: ResultadoAcceso;
  usuario: string | null; // correo con el que se intentó entrar
  ip: string | null;
  detalle: string;
}

export interface RespuestaAccesos {
  // Conteo de las últimas 24 horas (no solo de los eventos devueltos).
  resumen24h: { correctos: number; fallidos: number; bloqueos: number; denegados: number };
  eventos: EventoAcceso[];
}

export interface FilaEvento {
  id: string;
  creadoEn: Date | string;
  accion: string;
  usuario: string | null;
  ip: string | null;
  detalle: string | null;
}

export type MapaAcciones = Record<string, ResultadoAcceso>;

// Cuántos eventos devolver: entero entre 1 y `max`; si no es válido, `porDefecto`.
export function limiteValido(valor: unknown, porDefecto = 50, max = 200): number {
  const n = Math.trunc(Number(valor));
  if (!Number.isFinite(n) || n < 1) return porDefecto;
  return Math.min(n, max);
}

export function construirAccesos(a: { mapa: MapaAcciones; conteos24h: Array<{ accion: string; n: number | string }>; filas: FilaEvento[] }): RespuestaAccesos {
  const resumen24h = { correctos: 0, fallidos: 0, bloqueos: 0, denegados: 0 };
  const clave = { ok: 'correctos', fallido: 'fallidos', bloqueo: 'bloqueos', denegado: 'denegados' } as const;
  for (const c of a.conteos24h) {
    const resultado = a.mapa[c.accion];
    if (resultado) resumen24h[clave[resultado]] += Number(c.n) || 0;
  }

  const eventos: EventoAcceso[] = [];
  for (const f of a.filas) {
    const resultado = a.mapa[f.accion];
    if (!resultado) continue; // acciones que no son ingresos (cambios de clave, permisos…) no van aquí
    eventos.push({
      id: String(f.id),
      creadoEn: new Date(f.creadoEn).toISOString(),
      resultado,
      usuario: f.usuario || null,
      ip: f.ip || null,
      detalle: f.detalle ?? '',
    });
  }
  return { resumen24h, eventos };
}
