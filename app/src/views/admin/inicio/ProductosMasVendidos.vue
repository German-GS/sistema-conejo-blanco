<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { Trophy } from '@lucide/vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { formatearColones } from '../../../lib/format.js';
import { useAuthStore } from '../../../stores/auth.js';
import { RANGOS_RAPIDOS, rangoDe } from './RangoRapido.js';

// Los 10 productos que más ingresos dejaron, de la fábrica (facturas, sin IVA) o de las tiendas (ventas de caja).
const auth = useAuthStore();
const origenes = [
  ...(auth.tienePermiso('facturacion.gestionar') ? [['fabrica', 'Fábrica']] : []),
  ...(auth.tienePermiso('pos.ver') && auth.moduloActivo('pos') ? [['tiendas', 'Tiendas']] : []),
];
const origen = ref(origenes[0]?.[0] ?? '');
const rango = ref('mes');
const filas = ref([]);
const cargando = ref(true);
const error = ref('');

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    const { desde, hasta } = rangoDe(rango.value);
    if (origen.value === 'fabrica') {
      filas.value = await api.get(`/facturas/productos-mas-vendidos?desde=${desde}&hasta=${hasta}`);
    } else {
      const r = await api.get(`/pos/resumen?desde=${desde}&hasta=${hasta}`);
      filas.value = r.topProductos.map((p) => ({ producto: p.etiqueta, cantidad: p.pares, monto: p.monto }));
    }
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron leer los productos más vendidos.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch([origen, rango], cargar);
const maximo = computed(() => Math.max(1, ...filas.value.map((f) => f.monto)));
const boton = (activo) => ['rounded-lg border px-2.5 py-1 text-xs font-semibold', activo ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'];
</script>

<template>
  <div v-if="origenes.length" class="card flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2"><Trophy class="size-5 text-amber-500" /><h2 class="text-base font-bold text-slate-900">Productos más vendidos</h2></div>
      <div class="flex flex-wrap gap-1.5">
        <button v-for="o in origenes" :key="o[0]" type="button" :class="boton(origen === o[0])" @click="origen = o[0]">{{ o[1] }}</button>
        <span class="mx-1 w-px bg-slate-200" />
        <button v-for="r in RANGOS_RAPIDOS" :key="r.id" type="button" :class="boton(rango === r.id)" @click="rango = r.id">{{ r.etiqueta }}</button>
      </div>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-else-if="cargando" compacto texto="Calculando…" />
    <p v-else-if="!filas.length" class="text-sm text-slate-500">No hay ventas en este período.</p>
    <ol v-else class="flex flex-col gap-1.5">
      <li v-for="(f, i) in filas" :key="f.producto" class="grid grid-cols-[1.5rem_minmax(0,14rem)_1fr_auto] items-center gap-2 text-sm">
        <span class="text-xs font-bold text-slate-400">{{ i + 1 }}</span>
        <span class="truncate text-slate-800" :title="f.producto">{{ f.producto }}</span>
        <span class="h-3 overflow-hidden rounded bg-slate-100"><span class="block h-full rounded bg-amber-400" :style="{ width: `${Math.round((f.monto / maximo) * 100)}%` }" /></span>
        <span class="w-40 text-right font-semibold text-slate-900">{{ formatearColones(f.monto) }}<span class="ml-1 text-xs font-normal text-slate-400">({{ Math.round(f.cantidad) }} u.)</span></span>
      </li>
    </ol>
    <p class="text-xs text-slate-500">{{ origen === 'fabrica' ? 'Fábrica: sin IVA.' : 'Tiendas: lo cobrado en caja, ventas vigentes sin pruebas.' }}</p>
  </div>
</template>
