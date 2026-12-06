<script setup>
import { recordarFiltros } from '../../../lib/filtros.js';
import { confirmar } from '../../../lib/confirmar.js';
import { computed, onMounted, ref, watch } from 'vue';
import { api, ApiError } from '../../../lib/api.js';
import { useAuthStore } from '../../../stores/auth.js';
import { fechaHoyISO, formatearColones } from '../../../lib/format.js';
import { descargarCsv } from '../../../lib/csv.js';
import BarrasHorizontales from '../../../components/BarrasHorizontales.vue';
import BarrasPeriodo from '../../../components/BarrasPeriodo.vue';

const props = defineProps({ ubicaciones: { type: Array, default: () => [] } });
const auth = useAuthStore();
const hoy = fechaHoyISO();
const hace = (d) => {
  const f = new Date();
  f.setDate(f.getDate() - d);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};
const desde = ref(hace(6));
const hasta = ref(hoy);
const tienda = ref('');
const pruebas = ref(false);
const resumen = ref(null);
const ventas = ref([]);
const error = ref('');
const detalle = ref(null);
const motivo = ref('');
const anulando = ref(false);
// Motivos de siempre: un toque los escribe (se puede completar con quién lo pidió).
const MOTIVOS_ANULACION = ['Cobro duplicado', 'Producto o código equivocado', 'Precio equivocado', 'Devolución del cliente', 'El cliente no se llevó la compra'];

// Corregir la forma de pago de un tiquete cobrado con otro medio por error (solo mientras su caja siga abierta).
const MEDIOS_CORREGIBLES = [['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['sinpe', 'SINPE Móvil'], ['transferencia', 'Transferencia']];
const corrigiendo = ref(false);
const guardandoPago = ref(false);
const cambios = ref([]);
const motivoPago = ref('');
const puedeCorregirPago = computed(() => detalle.value?.estado === 'vigente' && !detalle.value.cajaCerrada && auth.tienePermiso('pos.gestionar') && detalle.value.pagos.some((p) => p.medio !== 'nota_credito'));
function empezarCorreccion() {
  cambios.value = detalle.value.pagos.map((p) => ({ pagoId: p.id, medio: p.medio, referencia: p.referencia ?? '', original: p.medio, referenciaOriginal: p.referencia ?? '', fijo: p.medio === 'nota_credito' }));
  motivoPago.value = '';
  error.value = '';
  corrigiendo.value = true;
}
const hayCambioPago = computed(() => cambios.value.some((c) => !c.fijo && (c.medio !== c.original || (c.medio !== 'efectivo' && c.referencia.trim() !== c.referenciaOriginal))));
async function guardarFormaPago() {
  if (!hayCambioPago.value) return (error.value = 'No ha cambiado nada.');
  if (motivoPago.value.trim().length < 5) return (error.value = 'Escriba el motivo de la corrección.');
  const resumen = cambios.value.filter((c) => !c.fijo && (c.medio !== c.original || (c.medio !== 'efectivo' && c.referencia.trim() !== c.referenciaOriginal)))
    .map((c) => `${MEDIO[c.original] ?? c.original} → ${MEDIO[c.medio] ?? c.medio}`).join(', ');
  if (!await confirmar(`¿Cambiar la forma de pago del tiquete ${detalle.value.numeroTexto}? (${resumen}). Se rehace el asiento del ingreso y el efectivo esperado de la caja se ajusta.`, { aceptar: 'Sí, cambiar' })) return;
  guardandoPago.value = true;
  error.value = '';
  try {
    await api.post(`/pos/ventas/${detalle.value.id}/forma-pago`, {
      motivo: motivoPago.value.trim(),
      pagos: cambios.value.filter((c) => !c.fijo && (c.medio !== c.original || (c.medio !== 'efectivo' && c.referencia.trim() !== c.referenciaOriginal))).map((c) => ({ pagoId: c.pagoId, medio: c.medio, referencia: c.medio === 'efectivo' ? undefined : c.referencia.trim() || undefined })),
    });
    corrigiendo.value = false;
    detalle.value = await api.get(`/pos/ventas/${detalle.value.id}`);
    await cargar();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo corregir la forma de pago.';
  } finally {
    guardandoPago.value = false;
  }
}

const crc = (v) => new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(v ?? 0);
const MEDIO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', sinpe: 'SINPE Móvil', transferencia: 'Transferencia' };
const periodos = computed(() => (resumen.value?.porDia ?? []).map((d) => ({ etiqueta: d.etiqueta.slice(5), a: d.monto })));

async function cargar() {
  const q = new URLSearchParams();
  if (desde.value) q.set('desde', desde.value);
  if (hasta.value) q.set('hasta', hasta.value);
  if (tienda.value) q.set('ubicacionId', tienda.value);
  if (pruebas.value) q.set('pruebas', '1');
  try {
    [resumen.value, ventas.value] = await Promise.all([api.get(`/pos/resumen?${q}`), api.get(`/pos/ventas?${q}`)]);
    error.value = '';
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron leer las ventas.';
  }
}
recordarFiltros('ventas-tienda', { desde, hasta, tienda, pruebas });
onMounted(cargar);
watch([desde, hasta, tienda, pruebas], cargar);

async function ver(v) {
  motivo.value = '';
  try {
    corrigiendo.value = false;
    detalle.value = await api.get(`/pos/ventas/${v.id}`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo abrir la venta.';
  }
}
const exportando = ref(false);
// Informe de ventas en CSV: una fila por producto vendido, con el mismo rango y filtros de la pantalla.
async function exportarCsv() {
  exportando.value = true;
  try {
    const q = new URLSearchParams();
    if (desde.value) q.set('desde', desde.value);
    if (hasta.value) q.set('hasta', hasta.value);
    if (tienda.value) q.set('ubicacionId', tienda.value);
    if (pruebas.value) q.set('pruebas', '1');
    const filas = await api.get(`/pos/ventas/lineas?${q}`);
    const primera = new Set();
    const columnas = [
      ['Tienda', (f) => f.tienda],
      ['Tiquete', (f) => f.tiquete],
      ['Fecha', (f) => f.fecha],
      ['Hora', (f) => f.hora],
      ['Cajero', (f) => f.cajero],
      ['Cliente', (f) => f.cliente ?? ''],
      ['Cédula', (f) => f.clienteCedula ?? ''],
      ['Estado', (f) => (f.estado === 'anulada' ? 'Anulado' : 'Vigente')],
      ['Prueba', (f) => !!f.prueba],
      ['Código', (f) => f.codigo],
      ['Producto', (f) => f.producto],
      ['Lista de precio', (f) => ({ detalle: 'Precio normal', promo: 'Promoción', mayorista: 'Mayorista' })[f.lista] ?? f.lista],
      ['Color', (f) => f.color],
      ['Cantidad', (f) => f.cantidad],
      ['Precio unitario', (f) => f.precio],
      ['Subtotal', (f) => f.subtotal],
      ['Total del tiquete (solo en su primera línea)', (f) => (primera.has(f.tiquete) ? '' : (primera.add(f.tiquete), f.totalTiquete))],
      ['Formas de pago', (f) => (f.medios ?? '').split(', ').map((m) => MEDIO[m] ?? m).join(' + ')],
      ['Cobrado sin internet', (f) => !!f.sinConexion],
      ['Llegó tarde (más de 2 min)', (f) => !!f.tardia],
      ['Demora en llegar (seg)', (f) => f.demoraSeg ?? 0],
    ];
    descargarCsv(`ventas-tienda-${desde.value || 'inicio'}-a-${hasta.value || 'hoy'}`, columnas, filas);
    error.value = '';
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo generar el informe.';
  } finally {
    exportando.value = false;
  }
}

const convirtiendo = ref(false);
async function convertirEnPrueba() {
  if (!await confirmar(`¿Convertir el tiquete ${detalle.value.numeroTexto} en venta de PRUEBA?\n\nSe BORRAN sus asientos contables (y las reversas) y deja de contar en reportes y caja. Solo para la etapa de pruebas.`, { palabra: 'CONVERTIR', aceptar: 'Sí, convertir y borrar asientos' })) return;
  convirtiendo.value = true;
  try {
    await api.post(`/pos/ventas/${detalle.value.id}/convertir-prueba`, {});
    detalle.value = null;
    await cargar();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo convertir en prueba.';
  } finally {
    convirtiendo.value = false;
  }
}
async function anular() {
  if (!motivo.value.trim()) return (error.value = 'Escriba el motivo de la anulación.');
  // Un error de forma de pago se corrige sin anular: el tiquete queda igual y se anota el antes y el después (solo mientras la caja siga abierta).
  if (puedeCorregirPago.value && /pago|efectivo|tarjeta|voucher|datáfono|datafono/i.test(motivo.value) && !await confirmar('Parece un error de forma de pago. Con «Corregir forma de pago» el tiquete se queda igual y queda anotado el antes y el después; anular lo borra y obliga a cobrar de nuevo.\n\n¿Quiere anular de todos modos?', { aceptar: 'Sí, anular', cancelar: 'No, voy a corregir la forma de pago' })) return;
  if (!await confirmar(`¿Anular el tiquete ${detalle.value.numeroTexto}? Las existencias vuelven a la tienda y se reversa el asiento.`)) return;
  anulando.value = true;
  try {
    await api.post(`/pos/ventas/${detalle.value.id}/anular`, { motivo: motivo.value.trim() });
    detalle.value = null;
    await cargar();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo anular.';
  } finally {
    anulando.value = false;
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="card flex flex-wrap items-end gap-3">
      <label class="flex flex-col text-xs font-semibold text-slate-500">Desde<input v-model="desde" type="date" class="input mt-1" /></label>
      <label class="flex flex-col text-xs font-semibold text-slate-500">Hasta<input v-model="hasta" type="date" class="input mt-1" /></label>
      <label class="flex flex-col text-xs font-semibold text-slate-500">Tienda
        <select v-model="tienda" class="input mt-1"><option value="">Todas</option><option v-for="u in ubicaciones" :key="u.id" :value="u.id">{{ u.nombre }}</option></select>
      </label>
      <label v-if="auth.esSistema" class="flex items-center gap-2 pb-2 text-sm text-slate-700"><input v-model="pruebas" type="checkbox" class="size-4" /> Incluir ventas de prueba</label>
      <button type="button" class="btn-secondary" :disabled="exportando" @click="exportarCsv">{{ exportando ? 'Preparando…' : 'Descargar CSV' }}</button>
      <div class="flex gap-1.5"><button type="button" class="btn-secondary" @click="desde = hoy; hasta = hoy">Hoy</button><button type="button" class="btn-secondary" @click="desde = hace(6); hasta = hoy">7 días</button><button type="button" class="btn-secondary" @click="desde = hace(29); hasta = hoy">30 días</button></div>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>

    <template v-if="resumen">
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Vendido</p><p class="mt-1 text-xl font-bold text-slate-900">{{ crc(resumen.kpis.total) }}</p></div>
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Tiquetes</p><p class="mt-1 text-xl font-bold text-slate-900">{{ resumen.kpis.tiquetes }}</p><p class="mt-1 text-xs text-slate-500">{{ resumen.kpis.pares }} unidades</p></div>
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Tiquete promedio</p><p class="mt-1 text-xl font-bold text-slate-900">{{ crc(resumen.kpis.ticketPromedio) }}</p></div>
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Anulados</p><p class="mt-1 text-xl font-bold text-slate-900">{{ resumen.kpis.anuladas }}</p></div>
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Llegaron tarde</p><p class="mt-1 text-xl font-bold text-slate-900">{{ resumen.kpis.tardias ?? resumen.kpis.sinConexion }}</p><p class="mt-1 text-xs text-slate-500">más de 2 min en llegar{{ resumen.kpis.sinConexion ? ` · ${resumen.kpis.sinConexion} marcadas sin internet` : '' }}</p></div>
      </div>
      <div class="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <div class="card"><p class="mb-1 text-sm font-semibold text-slate-900">Venta por día</p><BarrasPeriodo :periodos="periodos" :nombres="['Ventas']" :formato="crc" /></div>
        <div class="card"><p class="mb-2 text-sm font-semibold text-slate-900">Por forma de pago</p><BarrasHorizontales :filas="resumen.porMedio.map((m) => ({ etiqueta: MEDIO[m.etiqueta] ?? m.etiqueta, valor: m.monto }))" :formato="crc" color="#0ea5e9" /></div>
        <div class="card xl:col-span-2"><p class="mb-2 text-sm font-semibold text-slate-900">Productos más vendidos</p><BarrasHorizontales :filas="resumen.topProductos.map((p) => ({ etiqueta: p.etiqueta, valor: p.monto, extra: `${p.pares} unidades` }))" :formato="crc" color="#10b981" /></div>
      </div>
    </template>

    <div class="card overflow-x-auto">
      <p class="mb-2 text-sm font-semibold text-slate-900">Tiquetes</p>
      <div class="tabla-fija">
      <table class="w-full min-w-[40rem] text-sm">
        <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Tiquete</th><th class="py-1 pr-2">Fecha</th><th class="py-1 pr-2">Cajero</th><th class="py-1 pr-2">Pago</th><th class="py-1 pr-2 text-right">Unidades</th><th class="py-1 pr-2 text-right">Total</th><th class="py-1">Estado</th></tr></thead>
        <tbody>
          <tr v-for="v in ventas" :key="v.id" class="cursor-pointer border-b border-slate-100 hover:bg-slate-50" :class="v.estado === 'anulada' ? 'opacity-60' : ''" @click="ver(v)">
            <td class="py-1 pr-2 font-mono text-xs">{{ v.numeroTexto }}<span v-if="v.prueba" class="ml-1 rounded-full bg-amber-500 px-1.5 text-[10px] font-extrabold text-white">PRUEBA</span></td><td class="py-1 pr-2">{{ v.fecha }}</td><td class="py-1 pr-2">{{ v.cajero }}<span v-if="v.cliente" class="block text-xs text-slate-500">{{ v.cliente }}</span></td><td class="py-1 pr-2 text-xs">{{ (v.medios ?? '').split(', ').map((m) => MEDIO[m] ?? m).join(', ') }}</td>
            <td class="py-1 pr-2 text-right">{{ v.pares }}</td><td class="py-1 pr-2 text-right font-semibold tabular-nums">{{ crc(v.total) }}</td>
            <td class="py-1 text-xs"><span :class="v.estado === 'anulada' ? 'font-semibold text-red-600' : 'text-green-600'">{{ v.estado === 'anulada' ? 'Anulado' : 'Vigente' }}</span><span v-if="v.sinConexion" class="ml-1 text-slate-500">· sin internet</span><span v-else-if="v.tardia" class="ml-1 text-slate-500" :title="`Se cobró y llegó al sistema ${Math.round((v.demoraSeg ?? 0) / 60)} min después`">· llegó tarde ({{ (v.demoraSeg ?? 0) >= 3600 ? `${Math.round(v.demoraSeg / 3600)} h` : `${Math.max(2, Math.round((v.demoraSeg ?? 0) / 60))} min` }})</span><span v-if="v.alerta" class="ml-1 font-semibold text-amber-600" :title="v.alerta">· revisar precio</span></td>
          </tr>
          <tr v-if="!ventas.length"><td colspan="7" class="py-3 text-slate-500">No hay tiquetes en este rango.</td></tr>
        </tbody>
      </table>
      </div>
    </div>

    <div v-if="detalle" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3" @click.self="detalle = null">
      <div class="max-h-full w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5">
        <p class="text-lg font-bold text-slate-900">Tiquete {{ detalle.numeroTexto }}</p>
        <p class="text-sm text-slate-500">{{ detalle.tienda }} · {{ detalle.cajero }} · {{ new Date(detalle.fecha).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica' }) }}</p>
        <p v-if="detalle.cliente" class="mt-1 text-sm text-slate-700">Cliente: <b>{{ detalle.cliente.nombre }}</b> · {{ detalle.cliente.cedula }}</p>
        <p v-if="detalle.estado === 'anulada'" class="mt-1 text-sm font-semibold text-red-600">Anulado: {{ detalle.motivoAnulacion }}</p>
        <p v-if="detalle.alerta" class="mt-1 text-sm font-semibold text-amber-600">Revisar: {{ detalle.alerta }}</p>
        <table class="mt-3 w-full text-sm"><tbody>
          <tr v-for="(l, i) in detalle.lineas" :key="i" class="border-b border-slate-100"><td class="py-1">{{ l.cantidad }} × {{ l.codigo }} {{ l.color }}<span v-if="l.lista && l.lista !== 'detalle'" class="ml-1 rounded-full bg-violet-100 px-2 text-xs font-bold text-violet-800">{{ l.lista === 'promo' ? 'Promoción' : 'Mayorista' }}</span></td><td class="py-1 text-right tabular-nums">{{ crc(l.subtotal) }}</td></tr>
          <tr class="font-bold"><td class="py-1">Total</td><td class="py-1 text-right tabular-nums">{{ crc(detalle.total) }}</td></tr>
        </tbody></table>
        <p v-for="(p, i) in detalle.pagos" :key="i" class="text-sm text-slate-600">{{ MEDIO[p.medio] ?? p.medio }}: {{ crc(p.monto) }}<span v-if="p.referencia"> · ref. {{ p.referencia }}</span></p>
        <p v-if="detalle.estado === 'vigente' && detalle.cajaCerrada && auth.tienePermiso('pos.gestionar')" class="mt-2 text-xs text-slate-500">La caja de este tiquete ya se cerró: su forma de pago ya no se puede cambiar.</p>
        <button v-if="puedeCorregirPago && !corrigiendo" type="button" class="btn-secondary mt-2 w-full" @click="empezarCorreccion">Corregir forma de pago</button>
        <div v-if="corrigiendo" class="mt-3 rounded-xl border border-slate-300 p-3">
          <p class="text-sm font-semibold text-slate-800">Corregir forma de pago</p>
          <p class="mb-2 text-xs text-slate-500">Sirve cuando se cobró con un medio y era otro (por ejemplo, efectivo en vez de tarjeta). No cambia los productos ni el monto. El efectivo de la caja y el libro se ajustan solos.</p>
          <div v-for="c in cambios" :key="c.pagoId" class="mb-2 flex flex-wrap items-center gap-2">
            <span class="w-24 text-sm text-slate-700">{{ crc(detalle.pagos.find((p) => p.id === c.pagoId)?.monto) }}</span>
            <span v-if="c.fijo" class="text-sm text-slate-500">Nota de crédito (no se cambia aquí)</span>
            <template v-else>
              <select v-model="c.medio" class="input !w-auto"><option v-for="m in MEDIOS_CORREGIBLES" :key="m[0]" :value="m[0]">{{ m[1] }}</option></select>
              <input v-if="c.medio !== 'efectivo'" v-model="c.referencia" type="text" maxlength="60" placeholder="Voucher o comprobante (opcional)" class="input !w-auto flex-1" />
            </template>
          </div>
          <input v-model="motivoPago" type="text" maxlength="200" placeholder="Motivo de la corrección" class="input" />
          <p v-if="error" class="mt-2 text-sm font-semibold text-red-600">{{ error }}</p>
          <div class="mt-2 flex gap-2">
            <button type="button" class="btn-secondary flex-1" :disabled="guardandoPago" @click="corrigiendo = false">Cancelar</button>
            <button type="button" class="btn-primary flex-[2]" :disabled="guardandoPago || !hayCambioPago" @click="guardarFormaPago">{{ guardandoPago ? 'Guardando…' : 'Guardar corrección' }}</button>
          </div>
        </div>
        <template v-if="detalle.estado === 'vigente' && auth.tienePermiso('pos.gestionar')">
          <p v-if="puedeCorregirPago" class="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">¿Se cobró con el medio equivocado (efectivo en vez de tarjeta, o al revés)? Use <b>Corregir forma de pago</b> en vez de anular: el tiquete se queda igual y queda anotado el antes y el después.</p>
          <div class="mt-3 flex flex-wrap gap-1.5"><button v-for="m in MOTIVOS_ANULACION" :key="m" type="button" class="rounded-full border border-slate-300 px-2.5 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-100" @click="motivo = m">{{ m }}</button></div>
          <input v-model="motivo" type="text" maxlength="200" placeholder="Motivo de la anulación (y quién la pidió)" class="input mt-2" />
          <button type="button" class="btn-danger mt-2 w-full" :disabled="anulando" @click="anular">{{ anulando ? 'Anulando…' : 'Anular tiquete' }}</button>
        </template>
        <button v-if="auth.esSistema && !detalle.prueba" type="button" class="btn-secondary mt-2 w-full !border-amber-500 !text-amber-700" :disabled="convirtiendo" @click="convertirEnPrueba">{{ convirtiendo ? 'Convirtiendo…' : 'Convertir en prueba (borra sus asientos)' }}</button>
        <button type="button" class="btn-secondary mt-2 w-full" @click="detalle = null">Cerrar</button>
      </div>
    </div>
  </div>
</template>
