// Avisos de vigilancia de la caja (puros, para probarlos sin base de datos).
import { fechaDeReferenciaSinpe } from './referencia-sinpe.util.js';

export interface PagoParaAviso {
  medio: string;
  monto: number;
  referencia?: string | null;
}

// Avisos de un tiquete recién cobrado: tarjeta sin número de voucher, o con un voucher que ya está en otro tiquete vigente.
// `repetidos` trae, por número de voucher, el tiquete donde ya estaba.
export function avisosDeTarjeta(pagos: PagoParaAviso[], repetidos: Map<string, string>): string[] {
  const avisos: string[] = [];
  for (const p of pagos) {
    if (p.medio !== 'tarjeta') continue;
    const ref = (p.referencia ?? '').trim();
    if (!ref) avisos.push(`Tarjeta sin número de voucher (₡${Number(p.monto).toFixed(0)})`);
    else if (repetidos.has(ref)) avisos.push(`Voucher ${ref} repetido: ya está en el tiquete ${repetidos.get(ref)}`);
  }
  return avisos;
}

// Avisos de un tiquete cobrado con SINPE: sin número de referencia, con una referencia de otro día (el número trae la fecha del pago)
// o con una referencia que ya está en otro tiquete vigente. `dia` es el día de la venta (AAAA-MM-DD, hora de Costa Rica).
export function avisosDeSinpe(pagos: PagoParaAviso[], dia: string, repetidos: Map<string, string>): string[] {
  const avisos: string[] = [];
  for (const p of pagos) {
    if (p.medio !== 'sinpe') continue;
    const ref = (p.referencia ?? '').trim();
    if (!ref) {
      avisos.push(`SINPE sin número de referencia (₡${Number(p.monto).toFixed(0)})`);
      continue;
    }
    const fecha = fechaDeReferenciaSinpe(ref);
    if (fecha && fecha !== dia) avisos.push(`SINPE con referencia del ${fecha}, no de hoy`);
    if (repetidos.has(ref)) avisos.push(`SINPE ${ref} repetido: ya está en el tiquete ${repetidos.get(ref)}`);
  }
  return avisos;
}

// ¿Una anulación movió plata de efectivo a tarjeta? (el cobro original solo en efectivo y el reemplazo con tarjeta).
// Es justo el caso que hay que comprobar contra el reporte del datáfono.
export function esEfectivoATarjeta(medioOriginal: string | null | undefined, medioReemplazo: string | null | undefined): boolean {
  const o = (medioOriginal ?? '').split(' + ');
  const r = (medioReemplazo ?? '').split(' + ');
  return o.includes('efectivo') && !o.includes('tarjeta') && r.includes('tarjeta');
}

// Resumen para la parte de arriba de la pantalla: qué merece atención.
export interface DatosParaAvisos {
  anuladasPorDia: Array<{ dia: string; anuladas: number }>;
  efectivoATarjeta: number;
  sinVoucher: number;
  repetidos: number;
  umbralDia?: number;
}
export function avisosGenerales(d: DatosParaAvisos): string[] {
  const umbral = d.umbralDia ?? 3;
  const a: string[] = [];
  for (const x of d.anuladasPorDia.filter((x) => x.anuladas >= umbral)) a.push(`El ${x.dia} hubo ${x.anuladas} anulaciones (el aviso salta desde ${umbral} en un día).`);
  if (d.efectivoATarjeta > 0) a.push(`${d.efectivoATarjeta} anulación(es) pasaron un cobro de efectivo a tarjeta: compare esos vouchers con el reporte del datáfono.`);
  if (d.sinVoucher > 0) a.push(`${d.sinVoucher} cobro(s) con tarjeta no traen número de voucher: no se pueden comprobar contra el datáfono.`);
  if (d.repetidos > 0) a.push(`${d.repetidos} cobro(s) con tarjeta repiten el voucher de otro tiquete.`);
  return a;
}
