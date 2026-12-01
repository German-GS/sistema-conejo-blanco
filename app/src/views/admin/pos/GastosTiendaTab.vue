<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { descargarCsv } from '../../../lib/csv.js';
import { fechaHoyISO, formatearColones, formatearFechaHora } from '../../../lib/format.js';

// Gastos que las tiendas anotan desde la caja, con su proveedor y su factura. Son SOLO CONSTANCIA: no generan asientos,
// no van al libro ni al mayor y no cambian el efectivo esperado del cierre (decisión de la empresa, 30-nov-2026).
defineProps({ ubicaciones: { type: Array, default: () => [] } });

const hoy = fechaHoyISO();
const aMs = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const hace = (dias) => new Date(aMs(hoy) - dias * 86_400_000).toISOString().slice(0, 10);
const desde = ref(hace(29));
const hasta = ref(hoy);
const tienda = ref('');
const texto = ref('');
const datos = ref(null);
const cargando = ref(true);
const error = ref('');

let temporizador = null;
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
    if (texto.value.trim()) q.set('texto', texto.value.trim());
    const r = await api.get(`/pos/tienda/gastos-constancia?${q}`);
    if (mia === version) datos.value = r;
  } catch (err) {
    if (mia === version) error.value = err instanceof ApiError ? err.message : 'No se pudieron cargar los gastos.';
  } finally {
    if (mia === version) cargando.value = false;
  }
}
onMounted(cargar);
watch([desde, hasta, tienda], cargar);
watch(texto, () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(cargar, 400);
});
onBeforeUnmount(() => clearTimeout(temporizador));

const filas = computed(() => datos.value?.gastos ?? []);

function exportar() {
  descargarCsv(`gastos-de-tienda-${desde.value || 'inicio'}-a-${hasta.value || 'hoy'}`, [
    ['Registrado', (g) => formatearFechaHora(g.creadoEn)],
    ['Tienda', (g) => g.tienda ?? ''],
    ['Proveedor', (g) => g.proveedor ?? ''],
    ['Factura', (g) => g.numeroFactura ?? ''],
    ['Fecha de la factura', (g) => g.fechaFactura ?? ''],
    ['Tipo', (g) => g.categoriaNombre],
    ['Descripción', (g) => g.descripcion],
    ['Monto', (g) => g.monto],
    ['Registró', (g) => g.registradoPor ?? ''],
  ], filas.value);
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <b>Solo constancia.</b> Estos gastos quedan registrados con su proveedor y su factura, pero no generan asientos, no van al libro ni al mayor y no cambian el
      efectivo esperado del cierre. Así lo decidió la empresa; conviene revisarlo cuando se haga una auditoría.
    </p>
    <div class="card flex flex-wrap items-end gap-3">
      <div><label class="label">Registrados desde</label><input v-model="desde" type="date" class="input" /></div>
      <div><label class="label">Hasta</label><input v-model="hasta" type="date" class="input" /></div>
      <div>
        <label class="label">Tienda</label>
        <select v-model="tienda" class="input"><option value="">Todas</option><option v-for="u in ubicaciones" :key="u.id" :value="u.id">{{ u.nombre }}</option></select>
      </div>
      <div class="min-w-[14rem] flex-1"><label class="label">Buscar</label><input v-model="texto" type="search" class="input" placeholder="Proveedor, número de factura o descripción" /></div>
      <button type="button" class="btn-secondary" :disabled="!filas.length" @click="exportar">Descargar CSV</button>
    </div>

    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-if="cargando" texto="Cargando…" compacto />
    <p v-else-if="!filas.length" class="text-sm text-slate-500">No hay gastos registrados con esos filtros.</p>
    <template v-else>
      <div class="grid grid-cols-2 gap-2 md:grid-cols-4">
        <div class="card !p-3"><p class="text-xs font-semibold uppercase text-slate-500">Total ({{ filas.length }})</p><p class="mt-1 text-lg font-bold text-slate-900">{{ formatearColones(datos.total) }}</p></div>
        <div v-for="p in datos.porProveedor.slice(0, 3)" :key="p.proveedor" class="card !p-3"><p class="truncate text-xs font-semibold uppercase text-slate-500">{{ p.proveedor }}</p><p class="mt-1 text-base font-bold text-slate-900">{{ formatearColones(p.monto) }}</p></div>
      </div>
      <p v-if="filas.length >= 500" class="text-sm text-slate-600">Se muestran los 500 más recientes: acote las fechas para ver el resto.</p>
      <div class="card overflow-x-auto !p-3">
        <table class="w-full min-w-[52rem] text-sm">
          <thead>
            <tr class="border-b border-slate-200 text-left text-xs text-slate-500">
              <th class="py-1 pr-2">Registrado</th><th class="py-1 pr-2">Tienda</th><th class="py-1 pr-2">Proveedor</th><th class="py-1 pr-2">Factura</th><th class="py-1 pr-2">Tipo</th><th class="py-1 pr-2">Descripción</th><th class="py-1 pr-2 text-right">Monto</th><th class="py-1">Registró</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="g in filas" :key="g.id" class="border-b border-slate-100 align-top">
              <td class="whitespace-nowrap py-1 pr-2">{{ formatearFechaHora(g.creadoEn) }}</td>
              <td class="py-1 pr-2">{{ g.tienda }}</td>
              <td class="py-1 pr-2 font-semibold">{{ g.proveedor }}</td>
              <td class="py-1 pr-2">{{ g.numeroFactura }}<span v-if="g.fechaFactura" class="block text-xs text-slate-500">del {{ g.fechaFactura }}</span></td>
              <td class="py-1 pr-2">{{ g.categoriaNombre }}</td>
              <td class="py-1 pr-2">{{ g.descripcion }}</td>
              <td class="py-1 pr-2 text-right font-semibold tabular-nums">{{ formatearColones(g.monto) }}</td>
              <td class="py-1 text-xs text-slate-600">{{ g.registradoPor ?? '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
