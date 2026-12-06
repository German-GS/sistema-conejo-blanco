<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { descargarCsv } from '../../../lib/csv.js';
import { fechaHoyISO, formatearColones } from '../../../lib/format.js';

// Vigilancia de la caja: todas las anulaciones y correcciones de forma de pago, y los vouchers de tarjeta (para compararlos con el reporte
// del datáfono). Solo lectura. Un aviso no prueba nada: dice dónde conviene mirar.
defineProps({ ubicaciones: { type: Array, default: () => [] } });

const hoy = fechaHoyISO();
const aMs = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const hace = (dias) => new Date(aMs(hoy) - dias * 86_400_000).toISOString().slice(0, 10);
const desde = ref(hace(13));
const hasta = ref(hoy);
const tienda = ref('');
const datos = ref(null);
const cargando = ref(true);
const error = ref('');
const soloProblemas = ref(false);

let version = 0;
async function cargar() {
  const mia = ++version;
  cargando.value = true;
  error.value = '';
  try {
    const q = new URLSearchParams();
    if (desde.value) q.set('desde', desde.value);
    if (hasta.value) q.set('hasta', hasta.value);
    if (tienda.value) q.set('ubicacionId', tienda.value);
    const r = await api.get(`/pos/vigilancia?${q}`);
    if (mia === version) datos.value = r;
  } catch (err) {
    if (mia === version) error.value = err instanceof ApiError ? err.message : 'No se pudo cargar la vigilancia.';
  } finally {
    if (mia === version) cargando.value = false;
  }
}
onMounted(cargar);
watch([desde, hasta, tienda], cargar);

const MEDIO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', sinpe: 'SINPE', transferencia: 'Transferencia', nota_credito: 'Nota de crédito' };
const medios = (t) => (t ? t.split(' + ').map((m) => MEDIO[m] ?? m).join(' + ') : '—');
const anuladas = computed(() => datos.value?.anuladas ?? []);
const tarjetas = computed(() => (datos.value?.tarjetas ?? []).filter((t) => !soloProblemas.value || t.sinVoucher || t.repetido));
const diasConMucho = computed(() => (datos.value?.porDia ?? []).filter((d) => d.anuladas >= 3).map((d) => d.dia));
const porcentaje = computed(() => (datos.value?.kpis.tiquetes ? Math.round((datos.value.kpis.anuladas / datos.value.kpis.tiquetes) * 1000) / 10 : 0));

function exportarVouchers() {
  descargarCsv(`vouchers-tarjeta-${desde.value || 'inicio'}-a-${hasta.value || 'hoy'}`, [
    ['Fecha', (t) => t.dia],
    ['Hora', (t) => t.hora],
    ['Tiquete', (t) => t.tiquete],
    ['Estado', (t) => (t.estado === 'anulada' ? 'Anulado' : 'Vigente')],
    ['Voucher', (t) => t.voucher],
    ['Monto', (t) => t.monto],
    ['Sin voucher', (t) => (t.sinVoucher ? 'SÍ' : '')],
    ['Voucher repetido', (t) => (t.repetido ? 'SÍ' : '')],
  ], datos.value?.tarjetas ?? []);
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
      <div class="flex gap-1.5"><button type="button" class="btn-secondary" @click="desde = hoy; hasta = hoy">Hoy</button><button type="button" class="btn-secondary" @click="desde = hace(6); hasta = hoy">7 días</button><button type="button" class="btn-secondary" @click="desde = hace(13); hasta = hoy">14 días</button><button type="button" class="btn-secondary" @click="desde = hace(29); hasta = hoy">30 días</button></div>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-if="cargando && !datos" />

    <template v-if="datos">
      <div v-if="datos.avisos.length" class="rounded-xl border-2 border-amber-300 bg-amber-50 p-3">
        <p class="text-sm font-extrabold text-amber-900">Para revisar</p>
        <ul class="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900"><li v-for="a in datos.avisos" :key="a">{{ a }}</li></ul>
        <p class="mt-2 text-xs text-amber-800">Un aviso no prueba un problema: dice dónde conviene mirar. Lo más seguro es comparar los vouchers de la lista de abajo con el reporte del datáfono.</p>
      </div>
      <p v-else class="rounded-xl bg-green-50 px-3 py-2 text-sm font-semibold text-green-800">Sin avisos en este rango.</p>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Tiquetes</p><p class="mt-1 text-xl font-bold text-slate-900">{{ datos.kpis.tiquetes }}</p></div>
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Anulados</p><p class="mt-1 text-xl font-bold text-slate-900">{{ datos.kpis.anuladas }}</p><p class="mt-1 text-xs text-slate-500">{{ porcentaje }} % de los tiquetes</p></div>
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Forma de pago corregida</p><p class="mt-1 text-xl font-bold text-slate-900">{{ datos.kpis.correcciones }}</p></div>
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Efectivo → tarjeta</p><p class="mt-1 text-xl font-bold" :class="datos.kpis.efectivoATarjeta ? 'text-amber-600' : 'text-slate-900'">{{ datos.kpis.efectivoATarjeta }}</p><p class="mt-1 text-xs text-slate-500">anulaciones que pasaron a tarjeta</p></div>
        <div class="card"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Tarjeta sin voucher / repetido</p><p class="mt-1 text-xl font-bold" :class="datos.kpis.sinVoucher + datos.kpis.repetidos ? 'text-amber-600' : 'text-slate-900'">{{ datos.kpis.sinVoucher }} / {{ datos.kpis.repetidos }}</p></div>
      </div>

      <div class="card">
        <p class="mb-1 text-sm font-semibold text-slate-900">Anulaciones</p>
        <p class="mb-2 text-xs text-slate-500">Cada anulación con el tiquete que la reemplazó (mismos productos y cantidades). «Sin reemplazo» puede ser normal (un error de cobro, una devolución) pero conviene saber el motivo.</p>
        <div class="tabla-fija overflow-x-auto">
          <table class="w-full min-w-[56rem] text-sm">
            <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Tiquete</th><th class="py-1 pr-2">Cobrado</th><th class="py-1 pr-2">Anulado</th><th class="py-1 pr-2 text-right">Total</th><th class="py-1 pr-2">Cobro original</th><th class="py-1 pr-2">Reemplazo</th><th class="py-1">Motivo</th></tr></thead>
            <tbody>
              <tr v-for="a in anuladas" :key="a.tiquete" class="border-b border-slate-100 align-top" :class="a.efectivoATarjeta ? 'bg-amber-50' : ''">
                <td class="py-1 pr-2 font-mono text-xs">{{ a.tiquete }}<span class="block font-sans text-slate-500">{{ a.cajero }}</span></td>
                <td class="py-1 pr-2 whitespace-nowrap">{{ a.cobrado }}</td>
                <td class="py-1 pr-2 whitespace-nowrap">{{ a.anulado }}<span class="block text-xs text-slate-500">a los {{ a.minutos }} min · {{ a.anulo ?? '' }}</span></td>
                <td class="py-1 pr-2 text-right tabular-nums">{{ formatearColones(a.total) }}</td>
                <td class="py-1 pr-2">{{ medios(a.medios) }}<span v-if="a.referencia" class="block text-xs text-slate-500">voucher {{ a.referencia }}</span></td>
                <td class="py-1 pr-2">
                  <template v-if="a.reemplazo">
                    <span class="font-mono text-xs">{{ a.reemplazo.numeroTexto }}</span> · {{ medios(a.reemplazo.medios) }}
                    <span v-if="a.reemplazo.referencia" class="block text-xs text-slate-500">voucher {{ a.reemplazo.referencia }}</span>
                    <span class="block text-xs text-slate-500">{{ a.reemplazo.minutosDespues >= 0 ? `${a.reemplazo.minutosDespues} min después` : 'antes de la anulación' }}</span>
                    <span v-if="a.efectivoATarjeta" class="mt-0.5 inline-block rounded-full bg-amber-200 px-2 text-xs font-bold text-amber-900">efectivo → tarjeta: comparar con el datáfono</span>
                    <span v-if="a.mismoVoucher" class="mt-0.5 inline-block rounded-full bg-red-100 px-2 text-xs font-bold text-red-700">mismo voucher que el anulado</span>
                  </template>
                  <span v-else class="text-slate-500">Sin reemplazo</span>
                </td>
                <td class="py-1">{{ a.motivo }}</td>
              </tr>
              <tr v-if="!anuladas.length"><td colspan="7" class="py-3 text-slate-500">No hay anulaciones en este rango.</td></tr>
            </tbody>
          </table>
        </div>
        <p v-if="diasConMucho.length" class="mt-2 text-xs font-semibold text-amber-700">Días con 3 o más anulaciones: {{ diasConMucho.join(', ') }}.</p>
      </div>

      <div v-if="datos.correcciones.length" class="card">
        <p class="mb-2 text-sm font-semibold text-slate-900">Formas de pago corregidas desde el Panel</p>
        <ul class="space-y-1 text-sm"><li v-for="(c, i) in datos.correcciones" :key="i"><span class="text-slate-500">{{ c.fecha }}</span> · {{ c.detalle }}</li></ul>
      </div>

      <div class="card">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p class="text-sm font-semibold text-slate-900">Vouchers de tarjeta</p>
            <p class="text-xs text-slate-500">Descargue esta lista y compárela con el reporte del datáfono del banco: cada voucher debe aparecer allá con el mismo monto.</p>
          </div>
          <div class="flex items-center gap-3">
            <label class="flex items-center gap-1.5 text-sm text-slate-700"><input v-model="soloProblemas" type="checkbox" class="size-4" /> Solo sin voucher o repetidos</label>
            <button type="button" class="btn-secondary" @click="exportarVouchers">Descargar CSV</button>
          </div>
        </div>
        <div class="tabla-fija max-h-96 overflow-auto">
          <table class="w-full min-w-[32rem] text-sm">
            <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Fecha</th><th class="py-1 pr-2">Tiquete</th><th class="py-1 pr-2">Voucher</th><th class="py-1 pr-2 text-right">Monto</th><th class="py-1">Aviso</th></tr></thead>
            <tbody>
              <tr v-for="t in tarjetas" :key="t.tiquete" class="border-b border-slate-100" :class="t.estado === 'anulada' ? 'opacity-50' : ''">
                <td class="py-1 pr-2 whitespace-nowrap">{{ t.dia }} {{ t.hora }}</td>
                <td class="py-1 pr-2 font-mono text-xs">{{ t.tiquete }}<span v-if="t.estado === 'anulada'" class="ml-1 font-sans text-red-600">anulado</span></td>
                <td class="py-1 pr-2 font-mono">{{ t.voucher || '—' }}</td>
                <td class="py-1 pr-2 text-right tabular-nums">{{ formatearColones(t.monto) }}</td>
                <td class="py-1 text-xs font-semibold text-amber-700">{{ t.sinVoucher ? 'Sin voucher' : t.repetido ? 'Voucher repetido' : '' }}</td>
              </tr>
              <tr v-if="!tarjetas.length"><td colspan="5" class="py-3 text-slate-500">Nada que mostrar.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
