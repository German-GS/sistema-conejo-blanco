// Corrección de la forma de pago de un tiquete (efectivo ↔ tarjeta ↔ SINPE ↔ transferencia). Reglas puras, sin base de datos.
import { BadRequestException } from '@nestjs/common';

export const MEDIOS_CORREGIBLES = ['efectivo', 'tarjeta', 'sinpe', 'transferencia'] as const;
export const NOMBRE_MEDIO: Record<string, string> = { efectivo: 'efectivo', tarjeta: 'tarjeta', sinpe: 'SINPE', transferencia: 'transferencia', nota_credito: 'nota de crédito' };

export interface PagoActual {
  id: string;
  medio: string;
  monto: number;
  referencia: string | null;
  recibido: number | null;
  vuelto: number | null;
}
export interface CambioPago {
  pagoId: string;
  medio: string;
  referencia?: string | null;
}
export interface PagoNuevo {
  id: string;
  medio: string;
  referencia: string | null;
  recibido: number | null;
  vuelto: number | null;
  cambio: boolean;
  descripcion: string;
}

const plata = (n: number): string => `₡${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Devuelve cómo quedan los pagos tras los cambios pedidos, o lanza el error en español. Solo cambia el medio y la referencia: el monto no.
export function aplicarCambiosFormaPago(actuales: PagoActual[], cambios: CambioPago[]): PagoNuevo[] {
  if (!cambios.length) throw new BadRequestException('Indique qué pago se cambia.');
  const porId = new Map(actuales.map((p) => [p.id, p]));
  const vistos = new Set<string>();
  const pedidos = new Map<string, CambioPago>();
  for (const c of cambios) {
    if (!porId.has(c.pagoId)) throw new BadRequestException('Uno de los pagos no pertenece a ese tiquete.');
    if (vistos.has(c.pagoId)) throw new BadRequestException('Un mismo pago viene dos veces.');
    vistos.add(c.pagoId);
    pedidos.set(c.pagoId, c);
  }
  const salida = actuales.map((p): PagoNuevo => {
    const c = pedidos.get(p.id);
    const igual: PagoNuevo = { id: p.id, medio: p.medio, referencia: p.referencia, recibido: p.recibido, vuelto: p.vuelto, cambio: false, descripcion: '' };
    if (!c) return igual;
    if (p.medio === 'nota_credito') throw new BadRequestException('El pago con nota de crédito no se cambia aquí: afecta el saldo de la nota.');
    if (!(MEDIOS_CORREGIBLES as readonly string[]).includes(c.medio)) throw new BadRequestException(`«${c.medio}» no es una forma de pago que se pueda poner aquí.`);
    const referencia = c.medio === 'efectivo' ? null : (c.referencia ?? p.referencia ?? '').toString().trim().slice(0, 60) || null;
    if (c.medio === p.medio && referencia === (p.referencia ?? null)) return igual;
    if (p.medio === 'efectivo' && c.medio !== 'efectivo' && Number(p.vuelto ?? 0) > 0) {
      throw new BadRequestException('Ese pago en efectivo tuvo vuelto: no se puede pasar a otra forma de pago. Anule el tiquete y hágalo de nuevo.');
    }
    const nuevo: PagoNuevo = {
      id: p.id,
      medio: c.medio,
      referencia,
      recibido: c.medio === 'efectivo' ? p.monto : null,
      vuelto: c.medio === 'efectivo' ? 0 : null,
      cambio: true,
      descripcion: '',
    };
    nuevo.descripcion =
      c.medio === p.medio
        ? `${NOMBRE_MEDIO[p.medio]} ${plata(p.monto)}: referencia ${p.referencia ?? '—'} → ${referencia ?? '—'}`
        : `${NOMBRE_MEDIO[p.medio] ?? p.medio} ${plata(p.monto)} → ${NOMBRE_MEDIO[c.medio]}${referencia ? ` (ref ${referencia})` : ''}`;
    return nuevo;
  });
  if (!salida.some((p) => p.cambio)) throw new BadRequestException('No hay nada que cambiar: la forma de pago y la referencia son las mismas.');
  return salida;
}
