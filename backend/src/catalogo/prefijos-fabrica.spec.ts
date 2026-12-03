import { describe, expect, it } from 'vitest';
import { PREFIJOS_FABRICA, claveCodigo, prefijoDeLetras, prefijosReservados } from './prefijos-fabrica.js';

describe('prefijos de la fábrica', () => {
  it('saca las letras con que empieza un código', () => {
    expect(prefijoDeLetras('KW 072S')).toBe('KW');
    expect(prefijoDeLetras(' nkr 43')).toBe('NKR');
    expect(prefijoDeLetras('JK 46-LA')).toBe('JK');
    expect(prefijoDeLetras('35')).toBe('');
    expect(prefijoDeLetras('4521-A')).toBe('');
  });

  it('compara códigos sin espacios, guiones ni mayúsculas', () => {
    expect(claveCodigo('A 001')).toBe(claveCodigo('a-001'));
    expect(claveCodigo('NK 70N-2')).toBe('NK70N2');
  });

  it('la lista fija trae las letras de la fábrica y las dinámicas se suman', async () => {
    for (const p of ['KW', 'NK', 'NKR', 'JJ', 'ASA', 'KS', 'SD', 'NR', 'JK']) expect(PREFIJOS_FABRICA).toContain(p);
    const r = await prefijosReservados(async () => [{ p: 'ZZ' }, { p: null }, { p: 'KW' }]);
    expect(r).toContain('ZZ');
    expect(r.filter((p) => p === 'KW')).toHaveLength(1);
  });
});
