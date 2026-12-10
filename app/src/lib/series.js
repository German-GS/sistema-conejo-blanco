// Utilidades para los gráficos del inicio: fechas AAAA-MM-DD, rangos y agrupación (día, semana, mes).
const MS_DIA = 86_400_000;
const aMs = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const aIso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const sumarDias = (iso, n) => aIso(aMs(iso) + n * MS_DIA);

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

// Clave del período al que pertenece un día: el mismo día, el lunes de su semana o el mes (AAAA-MM).
export function clavePeriodo(iso, modo) {
  if (modo === 'mes') return iso.slice(0, 7);
  if (modo === 'semana') {
    const dow = (new Date(aMs(iso)).getUTCDay() + 6) % 7; // lunes = 0
    return sumarDias(iso, -dow);
  }
  return iso;
}

export function etiquetaPeriodo(clave, modo) {
  if (modo === 'mes') return `${MESES[Number(clave.slice(5, 7)) - 1]} ${clave.slice(2, 4)}`;
  const d = `${clave.slice(8, 10)}/${clave.slice(5, 7)}`;
  return modo === 'semana' ? `sem. ${d}` : d;
}

// Todas las claves de período entre dos fechas, en orden (así los períodos sin ventas salen en cero).
export function periodos(desde, hasta, modo) {
  const claves = [];
  for (let ms = aMs(desde); ms <= aMs(hasta); ms += MS_DIA) {
    const c = clavePeriodo(aIso(ms), modo);
    if (claves[claves.length - 1] !== c) claves.push(c);
  }
  return claves;
}

// puntos: [{ fecha, monto }] → un valor por período de `claves`.
export function agrupar(puntos, claves, modo) {
  const suma = new Map(claves.map((c) => [c, 0]));
  for (const p of puntos) {
    const c = clavePeriodo(p.fecha, modo);
    if (suma.has(c)) suma.set(c, suma.get(c) + Number(p.monto));
  }
  return claves.map((c) => Math.round(suma.get(c) * 100) / 100);
}

// «₡1,2 M», «₡350 mil», «₡900»: para los ejes de los gráficos.
export function colonesCortos(n) {
  const v = Math.abs(n);
  const f = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
  if (v >= 1_000_000) return `₡${f(n / 1_000_000)} M`;
  if (v >= 1_000) return `₡${f(n / 1_000)} mil`;
  return `₡${Math.round(n)}`;
}
