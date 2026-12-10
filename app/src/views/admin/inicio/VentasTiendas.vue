<script setup>
import { computed, onMounted, ref } from 'vue';
import { Store } from '@lucide/vue';
import Cargando from '../../../components/Cargando.vue';
import GraficoVentas from '../../../components/GraficoVentas.vue';
import { api, ApiError } from '../../../lib/api.js';
import { fechaHoyISO, formatearColones } from '../../../lib/format.js';
import { agrupar, periodos, sumarDias } from '../../../lib/series.js';

// Un gráfico por cada tienda activa (las nuevas aparecen solas): ventas diarias de los últimos 30 días,
// lo vendido hoy y la variación contra los 30 días anteriores.
const tiendas = ref([]);
const cargando = ref(true);
const error = ref('');
const hoy = fechaHoyISO();
const desde30 = sumarDias(hoy, -29);
const dias30 = periodos(desde30, hoy, 'dia');

onMounted(async () => {
  try {
    tiendas.value = await api.get(`/pos/serie-diaria?desde=${sumarDias(hoy, -59)}&hasta=${hoy}`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron leer las ventas de las tiendas.';
  } finally {
    cargando.value = false;
  }
});

const tarjetas = computed(() =>
  tiendas.value.map((t) => {
    const actual = t.serie.filter((p) => p.fecha >= desde30);
    const previo = t.serie.filter((p) => p.fecha < desde30);
    const suma = (l) => l.reduce((a, p) => a + p.monto, 0);
    const total = suma(actual);
    const antes = suma(previo);
    return {
      id: t.ubicacionId,
      nombre: t.nombre,
      total,
      hoy: suma(t.serie.filter((p) => p.fecha === hoy)),
      variacion: antes > 0 ? Math.round(((total - antes) / antes) * 100) : null,
      series: [{ nombre: t.nombre, color: '#2563eb', datos: agrupar(actual, dias30, 'dia') }],
    };
  }),
);
const etiquetas = dias30.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`);
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex items-center gap-2"><Store class="size-5 text-teal-600" /><h2 class="text-base font-bold text-slate-900">Tiendas — últimos 30 días</h2></div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-else-if="cargando" compacto texto="Cargando tiendas…" />
    <p v-else-if="!tarjetas.length" class="text-sm text-slate-500">Todavía no hay tiendas activas.</p>
    <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <div v-for="t in tarjetas" :key="t.id" class="card flex flex-col gap-2">
        <p class="text-sm font-bold text-slate-900">{{ t.nombre }}</p>
        <div class="flex items-end justify-between gap-2">
          <div><p class="text-xl font-bold text-slate-900">{{ formatearColones(t.total) }}</p><p class="text-xs text-slate-500">Hoy: {{ formatearColones(t.hoy) }}</p></div>
          <span v-if="t.variacion !== null" class="rounded-full px-2 py-0.5 text-xs font-bold" :class="t.variacion >= 0 ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'" title="Contra los 30 días anteriores">{{ t.variacion >= 0 ? '▲' : '▼' }} {{ Math.abs(t.variacion) }} %</span>
        </div>
        <GraficoVentas :series="t.series" :etiquetas="etiquetas" :alto="110" compacto />
      </div>
    </div>
  </div>
</template>
