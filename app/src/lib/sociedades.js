// Las sociedades con las que factura la fábrica (Conejo Dorado, Jojo Socks): nombre y tarifa de IVA.
// Se piden una sola vez y se reutilizan. Las tiendas (POS) no usan sociedades.
import { ref } from 'vue';
import { api } from './api.js';

export const SOCIEDAD_PRINCIPAL = 'general';

export const sociedades = ref([]); // [{ id, nombreCorto, razonSocial, ivaPorcentaje }]
let pendiente = null;

export function cargarSociedades(forzar = false) {
  if (!pendiente || forzar) {
    pendiente = api
      .get('/sociedades')
      .then((lista) => {
        sociedades.value = lista;
        return lista;
      })
      .catch(() => {
        pendiente = null; // sin red: se vuelve a intentar la próxima vez
        return sociedades.value;
      });
  }
  return pendiente;
}

export const nombreSociedad = (id) => sociedades.value.find((s) => s.id === (id || SOCIEDAD_PRINCIPAL))?.nombreCorto ?? '';
export const tarifaSociedad = (id) => sociedades.value.find((s) => s.id === (id || SOCIEDAD_PRINCIPAL))?.ivaPorcentaje ?? 13;

// Subtotal + IVA por sociedad (cada una con su tarifa), en el orden en que las devuelve el servidor.
// `lineas` necesita { sociedadId, montoLinea }. Igual que el cálculo del servidor; el definitivo es el suyo.
export function totalesPorSociedad(lineas, redondear = (n) => Math.round(n * 100) / 100) {
  const acumulado = new Map();
  for (const l of lineas) {
    const id = l.sociedadId || SOCIEDAD_PRINCIPAL;
    acumulado.set(id, (acumulado.get(id) ?? 0) + Number(l.montoLinea));
  }
  const ids = [...acumulado.keys()].sort((a, b) => (a === SOCIEDAD_PRINCIPAL ? -1 : b === SOCIEDAD_PRINCIPAL ? 1 : a.localeCompare(b)));
  return ids.map((id) => {
    const subtotal = redondear(acumulado.get(id));
    const iva = tarifaSociedad(id);
    const ivaMonto = redondear(subtotal * (iva / 100));
    return { id, nombre: nombreSociedad(id), subtotal, iva, ivaMonto, total: subtotal + ivaMonto };
  });
}
