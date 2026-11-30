<script setup>
import { onMounted, ref, watch } from 'vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { fechaHoyISO, formatearFechaHora } from '../../../lib/format.js';

// Vigilancia de la conexión de las cajas. Cada caja sondea al servidor cada 10 segundos y anota lo que mide: cuándo se cortó la comunicación (y si fue el
// internet o solo nuestro servidor), cuándo la caja dejó de responder un rato (se colgó o se cerró) y cuántos sondeos se perdieron cada hora.
defineProps({ ubicaciones: { type: Array, default: () => [] } });

const hoy = fechaHoyISO();
const aMs = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const hace = (dias) => new Date(aMs(hoy) - dias * 86_400_000).toISOString().slice(0, 10);
const desde = ref(hace(6));
const hasta = ref(hoy);
const tienda = ref('');
const datos = ref(null);
const cargando = ref(true);
const error = ref('');

let version = 0;
async function cargar() {
  const mia = ++version;
  cargando.value = true;
  error.value = '';
  try {
    const q = new URLSearchParams({ desde: desde.value, hasta: hasta.value });
    if (tienda.value) q.set('ubicacionId', tienda.value);
    const r = await api.get(`/pos/conexion?${q}`);
    if (mia === version) datos.value = r;
  } catch (err) {
    if (mia === version) error.value = err instanceof ApiError ? err.message : 'No se pudo cargar la conexión.';
  } finally {
    if (mia === version) cargando.value = false;
  }
}
onMounted(cargar);
watch([desde, hasta, tienda], cargar);

const PRESETS = [['Últimos 7 días', 6], ['Últimos 14 días', 13], ['Últimos 30 días', 29]];
const aplicar = (dias) => {
  desde.value = hace(dias);
  hasta.value = hoy;
};
const pct = (n) => `${String(n).replace('.', ',')} %`;
const dur = (s) => {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${s % 60 ? ` ${s % 60} s` : ''}`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
};
const diaCorto = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const CAUSA = { internet: 'Se fue el internet', servidor: 'Falló solo nuestro servidor', desconocida: 'No se pudo saber' };
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="card flex flex-wrap items-end gap-3">
      <div><label class="label">Desde</label><input v-model="desde" type="date" class="input" /></div>
      <div><label class="label">Hasta</label><input v-model="hasta" type="date" class="input" /></div>
      <div>
        <label class="label">Tienda</label>
        <select v-model="tienda" class="input"><option value="">Todas</option><option v-for="u in ubicaciones" :key="u.id" :value="u.id">{{ u.nombre }}</option></select>
      </div>
      <div class="flex flex-wrap gap-2 pb-0.5">
        <button v-for="p in PRESETS" :key="p[0]" type="button" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100" @click="aplicar(p[1])">{{ p[0] }}</button>
      </div>
    </div>

    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-if="cargando && !datos" texto="Cargando…" compacto />
    <template v-else-if="datos">
      <div class="rounded-xl border-2 border-slate-300 bg-slate-50 p-4 text-sm text-slate-700">
        <p class="font-semibold text-slate-900">Cómo se mide</p>
        <p>Cada caja le pregunta al servidor «¿me oyes?» cada 10 segundos. Si 3 respuestas seguidas no llegan (unos 30 segundos), se anota que se cortó la comunicación, cuánto duró y cuántos sondeos se perdieron. Para saber de quién fue la culpa, se prueba también con las pantallas de la propia caja: si ellas responden y el servidor no, falló nuestro servidor; si ninguna responde, se fue el internet.</p>
        <p class="mt-1">Si la caja <b>se colgó o se cerró</b>, no hay sondeos ni fallas: simplemente no se hicieron. Eso se anota aparte, como «la caja dejó de responder». Los datos empiezan desde la versión que trae esta vigilancia.</p>
      </div>

      <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div class="card"><p class="text-xs font-semibold text-slate-500">Sondeos perdidos</p><p class="text-2xl font-extrabold tabular-nums">{{ pct(datos.resumen.pctPerdidos) }}</p><p class="text-xs text-slate-500">{{ datos.resumen.perdidos }} de {{ datos.resumen.enviados }} (por hora de datos)</p></div>
        <div class="card"><p class="text-xs font-semibold text-slate-500">Cortes de comunicación</p><p class="text-2xl font-extrabold tabular-nums">{{ datos.resumen.caidas }}</p><p class="text-xs text-slate-500">{{ datos.resumen.caidas ? `${dur(datos.resumen.segCaidas)} en total` : 'ninguno en este período' }}</p></div>
        <div class="card"><p class="text-xs font-semibold text-slate-500">La caja dejó de responder</p><p class="text-2xl font-extrabold tabular-nums">{{ datos.resumen.detenciones }}</p><p class="text-xs text-slate-500">{{ datos.resumen.detenciones ? `${dur(datos.resumen.segDetenciones)} en total` : 'ninguna vez' }}</p></div>
        <div class="card"><p class="text-xs font-semibold text-slate-500">Demora de respuesta</p><p class="text-2xl font-extrabold tabular-nums">{{ datos.resumen.msMedio }} ms</p><p class="text-xs text-slate-500">máxima {{ datos.resumen.msMax }} ms</p></div>
      </div>

      <div>
        <p class="mb-1 text-sm font-semibold text-slate-700">Por día</p>
        <p v-if="!datos.porDia.length" class="text-sm text-slate-500">Todavía no hay datos de conexión en ese período. Aparecen cuando las cajas se actualizan a la versión con esta vigilancia.</p>
        <div v-else class="tabla-fija rounded-lg border border-slate-200">
          <table class="min-w-full text-sm">
            <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600">
              <tr><th class="px-3 py-2">Día</th><th class="px-3 py-2 text-right">Sondeos</th><th class="px-3 py-2 text-right">Perdidos</th><th class="px-3 py-2 text-right">%</th><th class="px-3 py-2 text-right">Cortes</th><th class="px-3 py-2 text-right">Tiempo cortado</th><th class="px-3 py-2 text-right">Caja sin responder</th><th class="px-3 py-2 text-right">Tiempo</th></tr>
            </thead>
            <tbody>
              <tr v-for="d in datos.porDia" :key="d.dia" class="border-t border-slate-100">
                <td class="px-3 py-2 font-semibold">{{ diaCorto(d.dia) }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.enviados }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.perdidos }}</td>
                <td class="px-3 py-2 text-right font-semibold tabular-nums" :class="d.pctPerdidos >= 5 ? 'text-red-700' : d.pctPerdidos >= 1 ? 'text-amber-700' : ''">{{ pct(d.pctPerdidos) }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.caidas }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.caidas ? dur(d.segCaidas) : '—' }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.detenciones }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.detenciones ? dur(d.segDetenciones) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <p class="mb-1 text-sm font-semibold text-slate-700">Cortes de comunicación</p>
        <p v-if="!datos.caidas.length" class="text-sm text-slate-500">Ninguno en ese período.</p>
        <div v-else class="tabla-fija rounded-lg border border-slate-200">
          <table class="min-w-full text-sm">
            <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600"><tr><th class="px-3 py-2">Cuándo se anotó</th><th class="px-3 py-2">Tienda</th><th class="px-3 py-2">Qué pasó</th><th class="px-3 py-2 text-right">Duración</th><th class="px-3 py-2 text-right">Sondeos perdidos</th></tr></thead>
            <tbody>
              <tr v-for="c in datos.caidas" :key="c.fecha + c.texto" class="border-t border-slate-100 align-top">
                <td class="px-3 py-2 whitespace-nowrap">{{ formatearFechaHora(c.fecha) }}</td>
                <td class="px-3 py-2">{{ c.tienda }}</td>
                <td class="px-3 py-2"><b>{{ CAUSA[c.causa] }}</b><span class="block text-xs text-slate-500">{{ c.texto }}</span></td>
                <td class="px-3 py-2 text-right tabular-nums">{{ dur(c.segundos) }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ c.perdidos }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <p class="mb-1 text-sm font-semibold text-slate-700">Veces que la caja dejó de responder</p>
        <p v-if="!datos.detenciones.length" class="text-sm text-slate-500">Ninguna en ese período.</p>
        <div v-else class="tabla-fija rounded-lg border border-slate-200">
          <table class="min-w-full text-sm">
            <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600"><tr><th class="px-3 py-2">Cuándo se anotó</th><th class="px-3 py-2">Tienda</th><th class="px-3 py-2">Qué pasó</th><th class="px-3 py-2 text-right">Duración</th></tr></thead>
            <tbody>
              <tr v-for="c in datos.detenciones" :key="c.fecha + c.texto" class="border-t border-slate-100 align-top">
                <td class="px-3 py-2 whitespace-nowrap">{{ formatearFechaHora(c.fecha) }}</td>
                <td class="px-3 py-2">{{ c.tienda }}</td>
                <td class="px-3 py-2">{{ c.texto }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ dur(c.segundos) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mt-1 text-xs text-slate-500">Si coincide con una impresión, la impresora o su controlador pudieron colgar la computadora. Compárelo con la pestaña Impresión.</p>
      </div>
    </template>
  </div>
</template>
