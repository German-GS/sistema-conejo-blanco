import { generateKeyPairSync, randomUUID, sign, type KeyObject } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PaseInvalidoError, verificarPasePortal } from './portal-pase.js';

const par = generateKeyPairSync('ed25519');
const publicaPem = par.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const AHORA = 1_800_000_000;

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
function pase(carga: Record<string, unknown> = {}, { alg = 'EdDSA', clave = par.privateKey }: { alg?: string; clave?: KeyObject } = {}) {
  const datos = { iss: 'conejo-portal', sub: 'portal-superadmin', scope: 'sistema', aud: 'aquatics', jti: randomUUID(), iat: AHORA, exp: AHORA + 120, ...carga };
  const cuerpo = `${b64({ alg })}.${b64(datos)}`;
  return `${cuerpo}.${sign(null, Buffer.from(cuerpo), clave).toString('base64url')}`;
}
const verificar = (p: unknown, extra = {}) => verificarPasePortal(p, { clavePublicaPem: publicaPem, audiencia: 'aquatics', ahora: AHORA, ...extra });

describe('verificarPasePortal', () => {
  it('acepta un pase válido', () => {
    expect(() => verificar(pase())).not.toThrow();
  });

  it('rechaza un pase usado dos veces', () => {
    const p = pase();
    verificar(p);
    expect(() => verificar(p)).toThrow('Pase ya usado.');
  });

  it('rechaza un pase firmado con otra clave', () => {
    const otra = generateKeyPairSync('ed25519').privateKey;
    expect(() => verificar(pase({}, { clave: otra }))).toThrow('Firma inválida.');
  });

  it('rechaza un pase alterado', () => {
    const [c, , f] = pase().split('.');
    const falso = b64({ iss: 'conejo-portal', sub: 'portal-superadmin', scope: 'sistema', aud: 'aquatics', jti: 'x', iat: AHORA, exp: AHORA + 99999 });
    expect(() => verificar(`${c}.${falso}.${f}`)).toThrow('Firma inválida.');
  });

  it('rechaza un pase hecho para otro sistema', () => {
    expect(() => verificar(pase({ aud: 'blanco' }))).toThrow('Pase de otro sistema.');
  });

  it('rechaza un pase vencido', () => {
    expect(() => verificar(pase({ exp: AHORA - 1 }))).toThrow('Pase vencido.');
  });

  it('rechaza un pase con vida demasiado larga o emitido en el futuro', () => {
    expect(() => verificar(pase({ exp: AHORA + 3600 }))).toThrow('Pase con fechas inválidas.');
    expect(() => verificar(pase({ iat: AHORA + 600, exp: AHORA + 700 }))).toThrow('Pase con fechas inválidas.');
  });

  it('rechaza otros emisores, sujetos y alcances', () => {
    expect(() => verificar(pase({ iss: 'otro' }))).toThrow('Pase de otro origen.');
    expect(() => verificar(pase({ sub: 'alguien' }))).toThrow('Pase de otro origen.');
    expect(() => verificar(pase({ scope: 'lectura' }))).toThrow('Pase de otro origen.');
  });

  it('rechaza algoritmos que no sean EdDSA (incluido "none")', () => {
    expect(() => verificar(pase({}, { alg: 'none' }))).toThrow('Algoritmo no permitido.');
    expect(() => verificar(pase({}, { alg: 'HS256' }))).toThrow('Algoritmo no permitido.');
  });

  it('rechaza basura sin lanzar errores raros', () => {
    for (const x of [undefined, null, 42, '', 'a.b', 'a.b.c', '...']) {
      expect(() => verificar(x)).toThrow(PaseInvalidoError);
    }
  });
});
