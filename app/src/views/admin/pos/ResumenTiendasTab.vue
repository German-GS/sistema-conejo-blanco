<script setup>
import { onMounted, ref, watch } from 'vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { fechaHoyISO, formatearColones } from '../../../lib/format.js';

// Resumen para la oficina: lo vendido en caja de cada tienda, su costo y su utilidad bruta. No incluye gastos de la tienda.
const mesInicio = () => fechaHoyISO().slice(0, 8) + '01';
const desde = ref(mesInicio());
const hasta = ref(fechaHoyISO());
const filas = ref([]);
const cargando = ref(true);
const error = ref('');

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    filas.value = await api.get(`/pos/resumen-tiendas?desde=${desde.value}&hasta=${hasta.value}`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo cargar el resumen.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch([desde, hasta], cargar);
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="card flex flex-wrap items-end gap-3">
      <div><label class="label">Desde</label><input v-model="desde" type="date" class="input" /></div>
      <div><label class="label">Hasta</label><input v-model="hasta" type="date" class="input" /></div>
      <p class="pb-2 text-sm text-slate-500">Utilidad bruta = ventas − costo de lo vendido. Los gastos propios de cada tienda todavía no están incluidos.</p>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-if="cargando" texto="Cargando…" compacto />
    <p v-else-if="!filas.length" class="text-sm text-slate-500">No hay ventas en ese período.</p>
    <div v-else class="tabla-fija rounded-lg border border-slate-200">
      <table class="min-w-full text-sm">
        <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600">
          <tr><th class="px-3 py-2">Tienda</th><th class="px-3 py-2 text-right">Tiquetes</th><th class="px-3 py-2 text-right">Unidades</th><th class="px-3 py-2 text-right">Ventas</th><th class="px-3 py-2 text-right">Costo</th><th class="px-3 py-2 text-right">Utilidad bruta</th><th class="px-3 py-2 text-right">Margen</th><th class="px-3 py-2 text-right">Rebajado en caja</th></tr>
        </thead>
        <tbody>
          <tr v-for="f in filas" :key="f.codigo" class="border-t border-slate-100">
            <td class="px-3 py-2 font-semibold">{{ f.tienda }}<span class="ml-1 text-xs text-slate-500">{{ f.codigo }}</span></td>
            <td class="px-3 py-2 text-right tabular-nums">{{ f.tiquetes }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ f.pares }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ formatearColones(f.ventas) }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ formatearColones(f.costo) }}</td>
            <td class="px-3 py-2 text-right font-semibold tabular-nums">{{ formatearColones(f.utilidadBruta) }}</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ f.margen }} %</td>
            <td class="px-3 py-2 text-right tabular-nums">{{ formatearColones(f.rebajado) }} <span class="text-xs text-slate-500">({{ f.lineasRebajadas }} líneas)</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
