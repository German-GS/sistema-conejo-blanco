<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { fechaHoyISO, formatearFechaHora } from '../../../lib/format.js';

// Vigilancia de la impresión de tiquetes en las cajas. La caja no puede saber si el papel salió; se mide con lo que sí queda anotado:
// cuántas ventas hubo que reimprimir (en las que no son con tarjeta la reimpresión no es a propósito), cuántas más de una vez y lo que
// dice el navegador de cada caja. Sirve para decidir si el equipo de una tienda hay que arreglarlo o cambiarlo.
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

let version = 0;
async function cargar() {
  const mia = ++version;
  cargando.value = true;
  error.value = '';
  try {
    const q = new URLSearchParams({ desde: desde.value, hasta: hasta.value });
    if (tienda.value) q.set('ubicacionId', tienda.value);
    const r = await api.get(`/pos/impresion?${q}`);
    if (mia === version) datos.value = r;
  } catch (err) {
    if (mia === version) error.value = err instanceof ApiError ? err.message : 'No se pudo cargar la vigilancia de impresión.';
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

const NIVELES = {
  'pocos-datos': { titulo: 'Todavía hay pocos datos', texto: 'Con menos de 20 ventas sin tarjeta en el período no se puede opinar. Amplíe las fechas.', clase: 'border-slate-300 bg-slate-50 text-slate-700' },
  bien: { titulo: 'Bien', texto: 'Se reimprime hasta el 10 % de las ventas sin tarjeta. Es lo normal: a veces el cliente pide otro tiquete.', clase: 'border-green-300 bg-green-50 text-green-800' },
  vigilar: { titulo: 'Para vigilar', texto: 'Entre el 10 % y el 20 % de las ventas sin tarjeta se reimprimen. Si sube o se mantiene varias semanas, conviene revisar la impresora.', clase: 'border-amber-300 bg-amber-50 text-amber-900' },
  problema: { titulo: 'Alto: revisar el equipo', texto: 'Más del 20 % de las ventas sin tarjeta se reimprimen. Si se mantiene una semana, conviene que la impresora y la computadora se revisen o se cambien.', clase: 'border-red-300 bg-red-50 text-red-800' },
};
const nivel = computed(() => NIVELES[datos.value?.resumen.nivel ?? 'pocos-datos']);
const r = computed(() => datos.value?.resumen);
const pct = (n) => `${String(n).replace('.', ',')} %`;
const hora = (iso) => formatearFechaHora(iso);
const diaCorto = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const modoTexto = { 'esperó al cuadro': 'Espera al cuadro de impresión', 'volvió enseguida': 'Sigue enseguida' };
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
      <div class="rounded-xl border-2 p-4" :class="nivel.clase">
        <p class="text-lg font-extrabold">{{ nivel.titulo }}</p>
        <p class="text-sm">{{ nivel.texto }}</p>
        <p class="mt-2 text-xs opacity-80">La caja no puede saber si el papel salió. Esto se mide con las reimpresiones: si un tiquete sin tarjeta hay que imprimirlo otra vez, casi siempre es porque la primera vez no salió. Con tarjeta se reimprime a propósito para sacar la copia del comercio.</p>
      </div>

      <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div class="card"><p class="text-xs font-semibold text-slate-500">Ventas sin tarjeta reimpresas</p><p class="text-2xl font-extrabold tabular-nums">{{ pct(r.sinTarjeta.pct) }}</p><p class="text-xs text-slate-500">{{ r.sinTarjeta.conReimpresion }} de {{ r.sinTarjeta.ventas }}</p></div>
        <div class="card"><p class="text-xs font-semibold text-slate-500">Ventas con tarjeta reimpresas</p><p class="text-2xl font-extrabold tabular-nums">{{ pct(r.conTarjeta.pct) }}</p><p class="text-xs text-slate-500">{{ r.conTarjeta.conReimpresion }} de {{ r.conTarjeta.ventas }} (a propósito, copia del comercio)</p></div>
        <div class="card"><p class="text-xs font-semibold text-slate-500">Tiquetes reimpresos 2 o más veces</p><p class="text-2xl font-extrabold tabular-nums">{{ r.dosOMas }}</p><p class="text-xs text-slate-500">{{ pct(r.pctDosOMas) }} de las ventas · señal de impresora pegada</p></div>
        <div class="card"><p class="text-xs font-semibold text-slate-500">Copias del comercio (botón nuevo)</p><p class="text-2xl font-extrabold tabular-nums">{{ r.copiasComercio }}</p><p class="text-xs text-slate-500">{{ r.reimpresiones }} reimpresiones en total</p></div>
      </div>

      <div>
        <p class="mb-1 text-sm font-semibold text-slate-700">Por día</p>
        <p v-if="!datos.porDia.length" class="text-sm text-slate-500">No hay ventas en ese período.</p>
        <div v-else class="tabla-fija rounded-lg border border-slate-200">
          <table class="min-w-full text-sm">
            <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600">
              <tr><th class="px-3 py-2">Día</th><th class="px-3 py-2 text-right">Ventas</th><th class="px-3 py-2 text-right">Sin tarjeta</th><th class="px-3 py-2 text-right">Sin tarjeta reimpresas</th><th class="px-3 py-2 text-right">%</th><th class="px-3 py-2 text-right">Con 2 o más reimpresiones</th><th class="px-3 py-2 text-right">Copias del comercio</th></tr>
            </thead>
            <tbody>
              <tr v-for="d in datos.porDia" :key="d.dia" class="border-t border-slate-100">
                <td class="px-3 py-2 font-semibold">{{ diaCorto(d.dia) }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.ventas }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.sinTarjeta }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.sinTarjetaReimp }}</td>
                <td class="px-3 py-2 text-right font-semibold tabular-nums" :class="d.pctSinTarjeta > 20 ? 'text-red-700' : d.pctSinTarjeta > 10 ? 'text-amber-700' : ''">{{ pct(d.pctSinTarjeta) }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.dosOMas }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ d.copias }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <p class="mb-1 text-sm font-semibold text-slate-700">Tiquetes que se reimprimieron 2 o más veces</p>
        <p v-if="!datos.problemas.length" class="text-sm text-slate-500">Ninguno en ese período.</p>
        <div v-else class="tabla-fija rounded-lg border border-slate-200">
          <table class="min-w-full text-sm">
            <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600">
              <tr><th class="px-3 py-2">Tiquete</th><th class="px-3 py-2">Tienda</th><th class="px-3 py-2">Pago</th><th class="px-3 py-2">Cobrado</th><th class="px-3 py-2 text-right">Reimpresiones</th><th class="px-3 py-2 text-right">En cuántos minutos</th></tr>
            </thead>
            <tbody>
              <tr v-for="t in datos.problemas" :key="t.id" class="border-t border-slate-100">
                <td class="px-3 py-2 font-semibold">{{ t.tiquete }}</td>
                <td class="px-3 py-2">{{ t.tienda }}</td>
                <td class="px-3 py-2">{{ t.medios }}</td>
                <td class="px-3 py-2">{{ hora(t.venta) }}</td>
                <td class="px-3 py-2 text-right font-semibold tabular-nums">{{ t.reimpresiones }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ t.minutos }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mt-1 text-xs text-slate-500">Los de tarjeta pueden incluir la copia del comercio; los demás son impresiones que no salieron. Varias seguidas en pocos minutos suelen ser una impresora pegada o desconectada.</p>
      </div>

      <div>
        <p class="mb-1 text-sm font-semibold text-slate-700">Qué dice el navegador de cada caja</p>
        <p v-if="!datos.diagnostico.lecturas" class="text-sm text-slate-500">Todavía no hay lecturas. Se anotan las primeras tres impresiones cada vez que se abre la caja (desde la versión 1.42.0).</p>
        <template v-else>
          <p class="text-sm text-slate-600">{{ datos.diagnostico.lecturas }} lectura(s): {{ datos.diagnostico.esperoAlCuadro }} esperan al cuadro de impresión, {{ datos.diagnostico.volvioEnseguida }} siguen enseguida; el navegador avisó el fin en {{ datos.diagnostico.conAvisoDeFin }}.</p>
          <ul class="mt-1 list-disc pl-5 text-xs text-slate-600">
            <li v-for="n in datos.diagnostico.navegadores" :key="n.navegador">{{ n.veces }} × {{ n.navegador }}</li>
          </ul>
          <div class="tabla-fija mt-2 rounded-lg border border-slate-200">
            <table class="min-w-full text-sm">
              <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600"><tr><th class="px-3 py-2">Hora</th><th class="px-3 py-2">Tienda</th><th class="px-3 py-2">Cajero</th><th class="px-3 py-2">Lectura</th></tr></thead>
              <tbody>
                <tr v-for="u in datos.diagnostico.ultimas" :key="u.fecha + u.detalle" class="border-t border-slate-100 align-top">
                  <td class="px-3 py-2 whitespace-nowrap">{{ hora(u.fecha) }}</td>
                  <td class="px-3 py-2">{{ u.tienda }}</td>
                  <td class="px-3 py-2">{{ u.cajero }}</td>
                  <td class="px-3 py-2 text-xs">{{ u.detalle.replace(/^print\(\) /, '') }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </template>
  </div>
</template>
