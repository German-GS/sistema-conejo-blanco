<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { TrendingUp } from '@lucide/vue';
import Cargando from '../../../components/Cargando.vue';
import GraficoVentas from '../../../components/GraficoVentas.vue';
import { api, ApiError } from '../../../lib/api.js';
import { fechaHoyISO, formatearColones } from '../../../lib/format.js';
import { agrupar, etiquetaPeriodo, periodos, sumarDias } from '../../../lib/series.js';
import { useAuthStore } from '../../../stores/auth.js';

// Gráfico lineal configurable de las ventas de la empresa: se elige el rango, cómo agrupar y qué líneas ver
// (la fábrica, las tiendas en conjunto, la empresa completa y cada tienda: las tiendas nuevas aparecen solas).
const auth = useAuthStore();
const puedeFabrica = auth.tienePermiso('facturacion.gestionar');
const puedeTiendas = auth.tienePermiso('pos.ver') && auth.moduloActivo('pos');

const RANGOS = [
  { dias: 7, etiqueta: '7 días', modo: 'dia' },
  { dias: 30, etiqueta: '30 días', modo: 'dia' },
  { dias: 90, etiqueta: '3 meses', modo: 'semana' },
  { dias: 180, etiqueta: '6 meses', modo: 'mes' },
  { dias: 365, etiqueta: '12 meses', modo: 'mes' },
];
const MODOS = [['dia', 'Por día'], ['semana', 'Por semana'], ['mes', 'Por mes']];
const COLORES = ['#2563eb', '#0d9488', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#65a30d', '#db2777'];
const CLAVE = 'cb-inicio-ventas';

const guardado = (() => {
  try { return JSON.parse(localStorage.getItem(CLAVE) ?? '{}'); } catch { return {}; }
})();
const dias = ref(RANGOS.some((r) => r.dias === guardado.dias) ? guardado.dias : 30);
const modo = ref(MODOS.some((m) => m[0] === guardado.modo) ? guardado.modo : 'dia');
const elegidas = ref(Array.isArray(guardado.series) ? guardado.series : null); // null = por defecto
watch([dias, modo, elegidas], () => {
  try { localStorage.setItem(CLAVE, JSON.stringify({ dias: dias.value, modo: modo.value, series: elegidas.value })); } catch { /* sin almacenamiento local */ }
}, { deep: true });

const fabrica = ref([]);
const tiendas = ref([]);
const cargando = ref(true);
const error = ref('');

const hasta = computed(() => fechaHoyISO());
const desde = computed(() => sumarDias(hasta.value, -(dias.value - 1)));

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    const q = `desde=${desde.value}&hasta=${hasta.value}`;
    const [f, t] = await Promise.all([
      puedeFabrica ? api.get(`/facturas/serie-diaria?${q}`) : [],
      puedeTiendas ? api.get(`/pos/serie-diaria?${q}`) : [],
    ]);
    fabrica.value = f;
    tiendas.value = t;
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron leer las ventas.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch(dias, cargar);

// Todas las líneas posibles; el color depende de la posición para que no cambie al marcar o desmarcar.
const disponibles = computed(() => {
  const l = [];
  if (puedeFabrica && puedeTiendas) l.push({ id: 'total', nombre: 'Empresa (total)' });
  if (puedeFabrica) l.push({ id: 'fabrica', nombre: 'Fábrica' });
  if (puedeTiendas) {
    l.push({ id: 'tiendas', nombre: 'Todas las tiendas' });
    for (const t of tiendas.value) l.push({ id: `t:${t.ubicacionId}`, nombre: t.nombre });
  }
  return l.map((s, i) => ({ ...s, color: COLORES[i % COLORES.length] }));
});
const porDefecto = computed(() => disponibles.value.filter((s) => ['total', 'fabrica', 'tiendas'].includes(s.id) || (!puedeFabrica && s.id === 'tiendas')).map((s) => s.id));
const activas = computed(() => new Set(elegidas.value ?? porDefecto.value));
function alternar(id) {
  const s = new Set(activas.value);
  if (s.has(id)) s.delete(id); else s.add(id);
  elegidas.value = [...s];
}

const claves = computed(() => periodos(desde.value, hasta.value, modo.value));
const etiquetas = computed(() => claves.value.map((c) => etiquetaPeriodo(c, modo.value)));
const todasTiendas = computed(() => tiendas.value.flatMap((t) => t.serie));
const datosDe = (id) => {
  if (id === 'fabrica') return agrupar(fabrica.value, claves.value, modo.value);
  if (id === 'tiendas') return agrupar(todasTiendas.value, claves.value, modo.value);
  if (id === 'total') return agrupar([...fabrica.value, ...todasTiendas.value], claves.value, modo.value);
  return agrupar(tiendas.value.find((t) => `t:${t.ubicacionId}` === id)?.serie ?? [], claves.value, modo.value);
};
const series = computed(() => disponibles.value.filter((s) => activas.value.has(s.id)).map((s) => ({ nombre: s.nombre, color: s.color, datos: datosDe(s.id) })));
const totales = computed(() => series.value.map((s) => ({ nombre: s.nombre, color: s.color, total: s.datos.reduce((a, b) => a + b, 0) })));

function elegirRango(r) {
  dias.value = r.dias;
  modo.value = r.modo;
}
</script>

<template>
  <div class="card flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2"><TrendingUp class="size-5 text-blue-600" /><h2 class="text-base font-bold text-slate-900">Ventas de la empresa</h2></div>
      <div class="flex flex-wrap gap-1.5">
        <button v-for="r in RANGOS" :key="r.dias" type="button" class="rounded-lg border px-2.5 py-1 text-xs font-semibold" :class="dias === r.dias ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'" @click="elegirRango(r)">{{ r.etiqueta }}</button>
        <select v-model="modo" class="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700" aria-label="Agrupar por">
          <option v-for="m in MODOS" :key="m[0]" :value="m[0]">{{ m[1] }}</option>
        </select>
      </div>
    </div>
    <div class="flex flex-wrap gap-1.5">
      <button v-for="s in disponibles" :key="s.id" type="button" class="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold" :class="activas.has(s.id) ? 'border-slate-400 bg-white text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-400'" :aria-pressed="activas.has(s.id)" @click="alternar(s.id)">
        <span class="inline-block size-2.5 rounded-full" :style="{ background: activas.has(s.id) ? s.color : '#cbd5e1' }" />{{ s.nombre }}
      </button>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-else-if="cargando" compacto texto="Cargando ventas…" />
    <template v-else>
      <GraficoVentas :series="series" :etiquetas="etiquetas" :alto="240" />
      <div class="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
        <span v-for="t in totales" :key="t.nombre"><span class="mr-1.5 inline-block size-2 rounded-full" :style="{ background: t.color }" />{{ t.nombre }}: <b class="text-slate-900">{{ formatearColones(t.total) }}</b></span>
      </div>
      <p class="text-xs text-slate-500">Montos con IVA. La fábrica cuenta las facturas no anuladas; las tiendas, las ventas de caja vigentes (sin pruebas).</p>
    </template>
  </div>
</template>
