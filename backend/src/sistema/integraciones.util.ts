import { connect } from 'node:net';

// Salud de los servicios externos que usa cada sistema (Hacienda, correo, almacenamiento…) para la pestaña
// «Integraciones» del Panel Conejo. Solo mide si responden y en cuánto tiempo: no envía facturas ni correos, ni usa
// credenciales. Es idéntico en los sistemas que lo comparten (los proyectos son independientes) y tiene pruebas.

export type EstadoIntegracion = 'ok' | 'lento' | 'error' | 'apagado' | 'no_aplica';
export type GrupoIntegracion = 'facturacion' | 'tipo_cambio' | 'correo' | 'almacenamiento';

export interface Integracion {
  id: string;
  grupo: GrupoIntegracion;
  nombre: string;
  estado: EstadoIntegracion;
  latenciaMs: number | null;
  detalle: string;
}

export interface RespuestaIntegraciones {
  revisadoEn: string; // ISO
  items: Integracion[];
}

export const LENTO_MS = 2_000;
export const TIEMPO_MAXIMO_MS = 6_000;

// Una respuesta correcta que tarda mucho es «lenta»; una que no llega o falla es «error».
export const estadoPorTiempo = (ms: number): EstadoIntegracion => (ms >= LENTO_MS ? 'lento' : 'ok');

export interface Medida {
  ok: boolean;
  ms: number;
  detalle: string;
}

export async function medirHttp(url: string, aceptar: (estado: number) => boolean = (e) => e < 500, tiempoMax = TIEMPO_MAXIMO_MS): Promise<Medida> {
  const inicio = Date.now();
  const control = new AbortController();
  const t = setTimeout(() => control.abort(), tiempoMax);
  try {
    const res = await fetch(url, { signal: control.signal, headers: { 'user-agent': 'PanelConejo-salud/1.0' } });
    const ms = Date.now() - inicio;
    // Hacienda responde 403/401 sin credenciales: significa que el servicio está arriba.
    return aceptar(res.status) ? { ok: true, ms, detalle: `Responde (HTTP ${res.status})` } : { ok: false, ms, detalle: `Respondió con error (HTTP ${res.status})` };
  } catch (err) {
    const ms = Date.now() - inicio;
    return { ok: false, ms, detalle: control.signal.aborted ? `No respondió en ${Math.round(tiempoMax / 1000)} s` : `No se pudo conectar (${err instanceof Error ? err.message.slice(0, 80) : 'error'})` };
  } finally {
    clearTimeout(t);
  }
}

export function medirTcp(host: string, puerto: number, tiempoMax = TIEMPO_MAXIMO_MS): Promise<Medida> {
  const inicio = Date.now();
  return new Promise((resolver) => {
    const s = connect({ host, port: puerto });
    const fin = (ok: boolean, detalle: string) => { s.destroy(); resolver({ ok, ms: Date.now() - inicio, detalle }); };
    s.setTimeout(tiempoMax, () => fin(false, `No respondió en ${Math.round(tiempoMax / 1000)} s`));
    s.once('connect', () => fin(true, `Conexión aceptada (${host}:${puerto})`));
    s.once('error', (e) => fin(false, `No se pudo conectar (${e.message.slice(0, 80)})`));
  });
}

export function aIntegracion(base: Pick<Integracion, 'id' | 'grupo' | 'nombre'>, m: Medida): Integracion {
  return { ...base, estado: m.ok ? estadoPorTiempo(m.ms) : 'error', latenciaMs: m.ms, detalle: m.detalle };
}

export const apagada = (base: Pick<Integracion, 'id' | 'grupo' | 'nombre'>, detalle: string): Integracion => ({ ...base, estado: 'apagado', latenciaMs: null, detalle });
export const noAplica = (base: Pick<Integracion, 'id' | 'grupo' | 'nombre'>, detalle: string): Integracion => ({ ...base, estado: 'no_aplica', latenciaMs: null, detalle });

const URL_RECEPCION = { pruebas: 'https://api-sandbox.comprobanteselectronicos.go.cr/recepcion/v1', produccion: 'https://api.comprobanteselectronicos.go.cr/recepcion/v1' } as const;
const REINO_IDP = { pruebas: 'rut-stag', produccion: 'rut' } as const;
export const URL_TIPO_CAMBIO = 'https://api.hacienda.go.cr/indicadores/tc/dolar';

// Las dos piezas de Hacienda que necesita la facturación electrónica: la recepción de comprobantes y el inicio de sesión (IDP).
export async function integracionesHacienda(modo: 'pruebas' | 'produccion'): Promise<Integracion[]> {
  const etiqueta = modo === 'produccion' ? 'producción' : 'pruebas';
  const [recepcion, idp] = await Promise.all([
    medirHttp(URL_RECEPCION[modo]),
    medirHttp(`https://idp.comprobanteselectronicos.go.cr/auth/realms/${REINO_IDP[modo]}/.well-known/openid-configuration`, (e) => e === 200),
  ]);
  return [
    aIntegracion({ id: 'hacienda_recepcion', grupo: 'facturacion', nombre: `Hacienda: recepción de facturas (${etiqueta})` }, recepcion),
    aIntegracion({ id: 'hacienda_idp', grupo: 'facturacion', nombre: `Hacienda: inicio de sesión (${etiqueta})` }, idp),
  ];
}

// Tamaño total de una lista de archivos, con tope para no recorrer miles de elementos en cada revisión.
export function resumirArchivos(archivos: { size: number }[], tope: number): { objetos: number; megas: number; truncado: boolean } {
  const total = archivos.reduce((a, f) => a + (Number.isFinite(f.size) ? f.size : 0), 0);
  return { objetos: archivos.length, megas: Math.round((total / 1_048_576) * 10) / 10, truncado: archivos.length >= tope };
}

export const detalleAlmacenamiento = (r: { objetos: number; megas: number; truncado: boolean }) =>
  `${r.truncado ? 'Más de ' : ''}${r.objetos.toLocaleString('es-CR')} archivos · ${r.megas.toLocaleString('es-CR')} MB`;
