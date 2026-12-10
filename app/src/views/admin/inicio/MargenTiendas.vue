<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { Percent } from '@lucide/vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { formatearColones } from '../../../lib/format.js';
import { RANGOS_RAPIDOS, rangoDe } from './RangoRapido.js';

// Margen bruto de cada tienda (ventas menos el costo de lo vendido), con ventas de prueba excluidas.
const rango = ref('mes');
const filas = ref([]);
const cargando = ref(true);
const error = ref('');

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    const { desde, hasta } = rangoDe(rango.value);
    filas.value = await api.get(`/pos/resumen-tiendas?desde=${desde}&hasta=${hasta}`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo leer el margen de las tiendas.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch(rango, cargar);

const maximo = computed(() => Math.max(1, ...filas.value.map((f) => f.ventas)));
const claseMargen = (m) => (m >= 35 ? 'text-green-700' : m >= 20 ? 'text-amber-600' : 'text-red-600');
</script>

<template>
  <div class="card flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2"><Percent class="size-5 text-green-600" /><h2 class="text-base font-bold text-slate-900">Margen por tienda</h2></div>
      <div class="flex gap-1.5"><button v-for="r in RANGOS_RAPIDOS" :key="r.id" type="button" class="rounded-lg border px-2.5 py-1 text-xs font-semibold" :class="rango === r.id ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'" @click="rango = r.id">{{ r.etiqueta }}</button></div>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-else-if="cargando" compacto texto="Calculando…" />
    <p v-else-if="!filas.length" class="text-sm text-slate-500">No hay ventas de tienda en este período.</p>
    <ul v-else class="flex flex-col gap-3">
      <li v-for="f in filas" :key="f.codigo" class="flex flex-col gap-1">
        <div class="flex items-baseline justify-between gap-2 text-sm"><span class="font-semibold text-slate-900">{{ f.tienda }}</span><span class="text-lg font-bold" :class="claseMargen(f.margen)">{{ f.margen }} %</span></div>
        <span class="flex h-3.5 overflow-hidden rounded bg-slate-100" :style="{ width: `${Math.max(8, Math.round((f.ventas / maximo) * 100))}%` }" title="Costo (gris) y utilidad (verde) sobre las ventas">
          <span class="h-full bg-slate-400" :style="{ width: `${f.ventas > 0 ? Math.max(0, Math.min(100, (f.costo / f.ventas) * 100)) : 0}%` }" />
          <span class="h-full flex-1 bg-green-500" />
        </span>
        <p class="text-xs text-slate-500">Ventas {{ formatearColones(f.ventas) }} · costo {{ formatearColones(f.costo) }} · utilidad <b class="text-slate-700">{{ formatearColones(f.utilidadBruta) }}</b></p>
      </li>
    </ul>
  </div>
</template>
