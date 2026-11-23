import { createPublicKey, verify } from 'node:crypto';

// Pase de acceso que firma el Panel Conejo (portal unificado) con una clave Ed25519.
// Este sistema solo conoce la clave PÚBLICA: puede comprobar un pase, nunca fabricarlo.
// Un pase sirve una sola vez, para un solo sistema (audiencia) y vive pocos minutos.

const EMISOR = 'conejo-portal';
const SUJETO = 'portal-superadmin';
const VIDA_MAXIMA_S = 300;
const TOLERANCIA_RELOJ_S = 60;

// jti → expiración (s). En memoria: con varias instancias un pase podría usarse una vez por
// instancia dentro de sus 2 minutos de vida, que se acepta a cambio de no depender de otra tabla.
const usados = new Map<string, number>();

export interface OpcionesPase {
  clavePublicaPem: string;
  audiencia: string;
  ahora?: number; // segundos; solo para pruebas
}

export class PaseInvalidoError extends Error {}

const json = (parte: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(Buffer.from(parte, 'base64url').toString('utf8'));
    if (v && typeof v === 'object') return v as Record<string, unknown>;
  } catch {
    /* cae al error de abajo */
  }
  throw new PaseInvalidoError('Pase mal formado.');
};

export function verificarPasePortal(pase: unknown, opciones: OpcionesPase): void {
  if (typeof pase !== 'string') throw new PaseInvalidoError('Pase mal formado.');
  const partes = pase.split('.');
  if (partes.length !== 3) throw new PaseInvalidoError('Pase mal formado.');
  const [cabecera, carga, firma] = partes;

  // Solo EdDSA: se descarta "none" y cualquier algoritmo simétrico.
  if (json(cabecera).alg !== 'EdDSA') throw new PaseInvalidoError('Algoritmo no permitido.');

  let firmaOk = false;
  try {
    firmaOk = verify(null, Buffer.from(`${cabecera}.${carga}`), createPublicKey(opciones.clavePublicaPem), Buffer.from(firma, 'base64url'));
  } catch {
    /* clave o firma ilegibles: cuenta como firma inválida */
  }
  if (!firmaOk) throw new PaseInvalidoError('Firma inválida.');

  const datos = json(carga);
  const ahora = opciones.ahora ?? Math.floor(Date.now() / 1000);
  const aud = Array.isArray(datos.aud) ? datos.aud : [datos.aud];
  const { exp, iat, jti } = datos as { exp?: unknown; iat?: unknown; jti?: unknown };

  if (datos.iss !== EMISOR || datos.sub !== SUJETO || datos.scope !== 'sistema') throw new PaseInvalidoError('Pase de otro origen.');
  if (!aud.includes(opciones.audiencia)) throw new PaseInvalidoError('Pase de otro sistema.');
  if (typeof exp !== 'number' || typeof iat !== 'number' || typeof jti !== 'string' || !jti) throw new PaseInvalidoError('Pase incompleto.');
  if (exp <= ahora) throw new PaseInvalidoError('Pase vencido.');
  if (iat > ahora + TOLERANCIA_RELOJ_S || exp - iat > VIDA_MAXIMA_S) throw new PaseInvalidoError('Pase con fechas inválidas.');

  for (const [id, vence] of usados) if (vence <= ahora) usados.delete(id);
  if (usados.has(jti)) throw new PaseInvalidoError('Pase ya usado.');
  usados.set(jti, exp);
}
