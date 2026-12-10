<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { UserRound } from '@lucide/vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { formatearColones } from '../../../lib/format.js';
import { RANGOS_RAPIDOS, rangoDe } from './RangoRapido.js';

// Lo facturado por cada vendedor (subtotal sin IVA, la misma base de las comisiones), sin contar facturas anuladas.
const rango = ref('mes');
const filas = ref([]);
const cargando = ref(true);
const error = ref('');

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    const { desde, hasta } = rangoDe(rango.value);
    filas.value = await api.get(`/facturas/ventas-vendedor?desde=${desde}&hasta=${hasta}`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron leer las ventas por vendedor.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch(rango, cargar);

const maximo = computed(() => Math.max(1, ...filas.value.map((f) => f.monto)));
const total = computed(() => filas.value.reduce((a, f) => a + f.monto, 0));
</script>

<template>
  <div class="card flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2"><UserRound class="size-5 text-purple-600" /><h2 class="text-base font-bold text-slate-900">Ventas por vendedor</h2></div>
      <div class="flex gap-1.5"><button v-for="r in RANGOS_RAPIDOS" :key="r.id" type="button" class="rounded-lg border px-2.5 py-1 text-xs font-semibold" :class="rango === r.id ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'" @click="rango = r.id">{{ r.etiqueta }}</button></div>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-else-if="cargando" compacto texto="Calculando…" />
    <p v-else-if="!filas.length" class="text-sm text-slate-500">No hay ventas facturadas en este período.</p>
    <template v-else>
      <ul class="flex flex-col gap-2">
        <li v-for="f in filas" :key="f.vendedorId ?? 'sin'" class="grid grid-cols-[9rem_1fr_auto] items-center gap-2 text-sm">
          <span class="truncate text-slate-700" :title="f.vendedor">{{ f.vendedor }}</span>
          <span class="h-3.5 overflow-hidden rounded bg-slate-100"><span class="block h-full rounded bg-purple-500" :style="{ width: `${Math.round((f.monto / maximo) * 100)}%` }" /></span>
          <span class="w-36 text-right font-semibold text-slate-900">{{ formatearColones(f.monto) }}<span class="ml-1 text-xs font-normal text-slate-400">({{ f.facturas }})</span></span>
        </li>
      </ul>
      <p class="text-xs text-slate-500">Total {{ formatearColones(total) }} sin IVA · entre paréntesis, las facturas.</p>
    </template>
  </div>
</template>
