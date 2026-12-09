// Los números de referencia de SINPE Móvil empiezan con la fecha y la hora del pago: AAAAMMDDHHMMSS… (ej.: 2026120710284000667781238 = 7-dic-2026, 10:28:40).
// Sirve para avisar cuando el comprobante que se anotó no es de hoy. (Misma lógica que backend/src/pos/referencia-sinpe.util.ts.)

// «AAAA-MM-DD» de la referencia, o null si no parece una referencia con fecha (otro formato, o fecha imposible).
export function fechaDeReferenciaSinpe(referencia) {
  const dig = (referencia ?? '').replace(/[\s-]/g, '');
  if (!/^\d{14,30}$/.test(dig)) return null;
  const a = Number(dig.slice(0, 4));
  const m = Number(dig.slice(4, 6));
  const d = Number(dig.slice(6, 8));
  if (a < 2020 || a > 2099 || m < 1 || m > 12 || d < 1) return null;
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  const h = Number(dig.slice(8, 10));
  const mi = Number(dig.slice(10, 12));
  if (h > 23 || mi > 59) return null;
  return `${dig.slice(0, 4)}-${dig.slice(4, 6)}-${dig.slice(6, 8)}`;
}
