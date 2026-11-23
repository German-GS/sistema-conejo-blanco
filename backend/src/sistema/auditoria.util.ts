// Auditoría del sistema para el Panel Conejo: «quién hizo qué, cuándo y con qué resultado». Cada sistema guarda su
// bitácora a su manera; estas funciones solo normalizan filtros y redactan las peticiones en lenguaje claro.
// Es idéntico en los tres sistemas (los proyectos son independientes) y tiene pruebas.

export interface FilaAuditoria {
  id: string;
  creadoEn: string; // ISO
  usuario: string;
  rol: string | null;
  area: string;
  accion: string; // en lenguaje claro: «Creó factura»
  detalle: string;
  ip: string | null;
  resultado: 'ok' | 'error';
  cambios?: { campo: string; antes: string | null; despues: string | null }[] | null;
}

export interface RespuestaAuditoria {
  desde: string; // YYYY-MM-DD
  hasta: string;
  total: number;
  pagina: number;
  limite: number;
  areas: { area: string; total: number }[]; // con los demás filtros aplicados, para armar el selector
  filas: FilaAuditoria[];
}

export interface FiltroAuditoria {
  desde: string;
  hasta: string;
  desdeTs: string; // inicio del día «desde», hora de Costa Rica (UTC-6), ISO
  hastaTs: string; // inicio del día siguiente a «hasta», ISO (límite exclusivo)
  area?: string;
  usuario?: string;
  texto?: string;
  resultado?: 'ok' | 'error';
  pagina: number;
  limite: number;
}

const DIA_MS = 86_400_000;
const CR_OFFSET_H = 6; // Costa Rica no usa horario de verano: siempre UTC-6
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

const aFecha = (ms: number) => new Date(ms - CR_OFFSET_H * 3_600_000).toISOString().slice(0, 10);
// Inicio (00:00 de Costa Rica) de un día «YYYY-MM-DD», en milisegundos UTC.
const inicioDia = (f: string) => Date.parse(`${f}T00:00:00.000Z`) + CR_OFFSET_H * 3_600_000;

type Crudo = Partial<Record<'desde' | 'hasta' | 'area' | 'usuario' | 'texto' | 'resultado' | 'pagina' | 'limite', unknown>>;

const texto = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().slice(0, max);
  return t || undefined;
};

// Convierte lo que llega por la dirección en un filtro seguro. Sin fechas: los últimos 7 días. Como máximo 366 días.
export function filtroValido(q: Crudo, ahora = Date.now()): FiltroAuditoria {
  const hoy = aFecha(ahora);
  let hasta = typeof q.hasta === 'string' && FECHA.test(q.hasta) && !Number.isNaN(Date.parse(q.hasta)) ? q.hasta : hoy;
  if (hasta > hoy) hasta = hoy;
  let desde = typeof q.desde === 'string' && FECHA.test(q.desde) && !Number.isNaN(Date.parse(q.desde)) ? q.desde : aFecha(inicioDia(hasta) - 6 * DIA_MS);
  if (desde > hasta) desde = hasta;
  const minimo = aFecha(inicioDia(hasta) - 365 * DIA_MS);
  if (desde < minimo) desde = minimo;

  const limite = Math.min(Math.max(Math.trunc(Number(q.limite)) || 50, 1), 500);
  const pagina = Math.max(Math.trunc(Number(q.pagina)) || 1, 1);
  const resultado = q.resultado === 'ok' || q.resultado === 'error' ? q.resultado : undefined;
  const area = texto(q.area, 30);

  return {
    desde,
    hasta,
    desdeTs: new Date(inicioDia(desde)).toISOString(),
    hastaTs: new Date(inicioDia(hasta) + DIA_MS).toISOString(),
    area: area && /^[a-z_]+$/.test(area) ? area : undefined,
    usuario: texto(q.usuario, 80),
    texto: texto(q.texto, 80),
    resultado,
    pagina,
    limite,
  };
}

// Para un LIKE: los comodines del texto buscado se escapan, así «50%» busca «50%» y no «50 y lo que sea».
export const paraLike = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

const VERBO: Record<string, string> = { POST: 'Creó', PUT: 'Modificó', PATCH: 'Modificó', DELETE: 'Eliminó', GET: 'Consultó' };
const ACCION: Record<string, string> = {
  anular: 'Anuló', aprobar: 'Aprobó', cerrar: 'Cerró', reabrir: 'Reabrió', reversar: 'Reversó', pagar: 'Pagó', importar: 'Importó',
  exportar: 'Exportó', enviar: 'Envió', emitir: 'Emitió', activar: 'Activó', desactivar: 'Desactivó', cancelar: 'Canceló',
  confirmar: 'Confirmó', rechazar: 'Rechazó', recalcular: 'Recalculó', generar: 'Generó', registrar: 'Registró', cobrar: 'Cobró',
  conciliar: 'Concilió', restablecer: 'Restableció', bloquear: 'Bloqueó', desbloquear: 'Desbloqueó',
};
const esId = (p: string) => /^\d+$/.test(p) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p) || /^[0-9a-f]{16,}$/i.test(p) || p.startsWith(':');

// Rutas de acceso con nombre propio: «Creó · auth › login» no se entiende.
const FRASES: Record<string, string> = {
  'auth/login': 'Inició sesión',
  'auth/login-2fa': 'Inició sesión (dos pasos)',
  'auth/logout': 'Cerró sesión',
  'auth/refresh': 'Renovó la sesión',
  'auth/password': 'Cambió su contraseña',
  'auth/change-password': 'Cambió su contraseña',
  'auth/passkey/login/verify': 'Inició sesión con biometría',
};

// «POST /facturas/12/anular» → «Anuló · facturas»; «PATCH /clientes/9» → «Modificó · clientes».
export function describirPeticion(metodo: string, ruta: string): string {
  const partes = ruta.split('?')[0].split('/').filter((p) => p && !esId(p));
  const frase = FRASES[partes.join('/').toLowerCase()];
  if (frase && metodo.toUpperCase() !== 'GET') return frase;
  const ultima = partes[partes.length - 1]?.toLowerCase();
  const recurso = (ultima && ACCION[ultima] ? partes.slice(0, -1) : partes).map((p) => p.replace(/[-_]/g, ' ')).join(' › ') || 'sistema';
  const verbo = ultima && ACCION[ultima] ? ACCION[ultima] : (VERBO[metodo.toUpperCase()] ?? 'Ejecutó');
  return `${verbo} · ${recurso}`;
}
