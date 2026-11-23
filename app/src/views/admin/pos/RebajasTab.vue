<script setup>
import { onMounted, ref, watch } from 'vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { fechaHoyISO, formatearColones } from '../../../lib/format.js';

// Auditoría de rebajas: cada línea que se vendió por debajo del precio de tienda. Las que pasan del 20 % salen marcadas para la oficina.
const props = defineProps({ ubicaciones: { type: Array, default: () => [] } });
const mesInicio = () => fechaHoyISO().slice(0, 8) + '01';
const desde = ref(mesInicio());
const hasta = ref(fechaHoyISO());
const ubicacionId = ref('');
const soloAlerta = ref(true);
const filas = ref([]);
const cargando = ref(true);
const error = ref('');

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    const q = new URLSearchParams({ desde: desde.value, hasta: hasta.value, ...(ubicacionId.value ? { ubicacionId: ubicacionId.value } : {}), ...(soloAlerta.value ? { soloAlerta: '1' } : {}) });
    filas.value = await api.get(`/pos/rebajas?${q}`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron cargar las rebajas.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch([desde, hasta, ubicacionId, soloAlerta], cargar);
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="card flex flex-wrap items-end gap-3">
      <div><label class="label">Desde</label><input v-model="desde" type="date" class="input" /></div>
      <div><label class="label">Hasta</label><input v-model="hasta" type="date" class="input" /></div>
      <div>
        <label class="label">Tienda</label>
        <select v-model="ubicacionId" class="input"><option value="">Todas</option><option v-for="u in props.ubicaciones" :key="u.id" :value="u.id">{{ u.nombre }}</option></select>
      </div>
      <label class="flex items-center gap-2 pb-2 text-sm"><input v-model="soloAlerta" type="checkbox" class="size-4" /> Solo rebajas de más del 20 %</label>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-if="cargando" texto="Cargando…" compacto />
    <p v-else-if="!filas.length" class="text-sm text-slate-500">No hay rebajas en ese período.</p>
    <div v-else class="tabla-fija rounded-lg border border-slate-200">
      <table class="min-w-full text-sm">
        <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600">
          <tr><th class="px-3 py-2">Fecha</th><th class="px-3 py-2">Tienda</th><th class="px-3 py-2">Tiquete</th><th class="px-3 py-2">Cajero</th><th class="px-3 py-2">Producto</th><th class="px-3 py-2 text-right">Cant.</th><th class="px-3 py-2 text-right">Precio tienda</th><th class="px-3 py-2 text-right">Cobrado</th><th class="px-3 py-2 text-right">Rebaja</th><th class="px-3 py-2 text-right">Monto</th></tr>
        </thead>
        <tbody>
          <tr v-for="(f, i) in filas" :key="i" class="border-t border-slate-100" :class="f.alerta ? 'bg-red-50' : ''">
            <td class="whitespace-nowrap px-3 py-2">{{ f.fecha }}</td>
            <td class="px-3 py-2">{{ f.tienda }}</td>
            <td class="px-3 py-2 tabular-nums">{{ f.numero }}</td>
            <td class="px-3 py-2">{{ f.cajero }}</td>
            <td class="px-3 py-2"><span class="font-semibold">{{ f.codigo }}</span> {{ f.color }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ f.cantidad }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ formatearColones(f.precioTienda) }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ formatearColones(f.precio) }}</td>
            <td class="px-3 py-2 text-right font-semibold tabular-nums" :class="f.alerta ? 'text-red-700' : ''">{{ f.porcentaje }} %<span v-if="f.alerta" class="ml-1 rounded-full bg-red-600 px-2 text-xs font-bold text-white">alerta</span></td>
            <td class="px-3 py-2 text-right tabular-nums">{{ formatearColones(f.montoRebajado) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
