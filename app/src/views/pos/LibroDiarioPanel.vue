<script setup>
import { computed, ref } from 'vue';
import { libroDiarioTienda, pos } from '../../lib/pos.js';
import { formatearColones } from '../../lib/format.js';

// Libro diario de la caja abierta: sus ventas, lo que debe haber en la gaveta y los asientos que salen de sus ventas.
// Es lo que acompaña el sobre cuando se cierra la caja.
const emit = defineEmits(['imprimir']);
const datos = ref(null);
const error = ref('');
const cargando = ref(false);

const totales = computed(() => {
  if (!datos.value) return null;
  let debe = 0;
  let haber = 0;
  for (const a of datos.value.asientos) for (const l of a.lineas) {
    debe += Number(l.debe ?? 0);
    haber += Number(l.haber ?? 0);
  }
  const d = Math.round(debe * 100) / 100;
  const h = Math.round(haber * 100) / 100;
  return { debe: d, haber: h, cuadra: d === h };
});

async function ver() {
  error.value = '';
  cargando.value = true;
  try {
    datos.value = await libroDiarioTienda();
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'No se pudo cargar el libro diario.';
  } finally {
    cargando.value = false;
  }
}
</script>

<template>
  <section class="mb-4 rounded-2xl border-2 border-slate-200 bg-white p-4">
    <p class="text-lg font-extrabold text-slate-900">Libro diario de la caja abierta</p>
    <p class="mb-3 text-sm text-slate-600">Solo lo que sale de la caja abierta ahora: sus ventas y su efectivo. Para acompañar el sobre al cerrar.</p>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="rounded-xl bg-slate-800 px-4 py-2.5 text-base font-bold text-white hover:bg-slate-900 disabled:bg-slate-300" :disabled="cargando || !pos.enLinea" @click="ver">{{ cargando ? 'Cargando…' : 'Ver libro de la caja' }}</button>
      <button v-if="datos?.caja" type="button" class="rounded-xl border-2 border-slate-300 px-4 py-2.5 text-base font-bold hover:bg-slate-100" @click="emit('imprimir', datos)">Imprimir libro diario</button>
    </div>
    <p v-if="!pos.enLinea" class="mt-2 text-sm text-amber-800">Necesita internet para ver el libro en el servidor.</p>
    <p v-if="error" class="mt-2 rounded-xl bg-red-100 px-3 py-2 text-base font-bold text-red-700">{{ error }}</p>

    <div v-if="datos" class="mt-4 space-y-4">
      <p v-if="!datos.caja" class="text-sm text-slate-500">No hay una caja abierta en la tienda.</p>
      <template v-else>
        <div class="rounded-xl border border-slate-200 p-3 text-sm">
          <p class="font-bold">Caja de {{ datos.caja.cajero ?? 'la tienda' }} · abierta {{ new Date(datos.caja.abiertaEn).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', hour12: false }) }}</p>
          <p>Fondo inicial {{ formatearColones(datos.caja.fondoInicial) }}</p>
          <p v-for="m in datos.medios" :key="m.medio">{{ m.medio }}: {{ formatearColones(m.monto) }}</p>
          <p v-if="datos.gastos">Gastos pagados de la gaveta: {{ formatearColones(datos.gastos) }}</p>
          <p v-if="datos.depositos">Depósitos al banco: {{ formatearColones(datos.depositos) }}</p>
          <p class="mt-1 font-extrabold">Debe haber en la gaveta: {{ formatearColones(datos.esperado) }}</p>
        </div>

        <div>
          <p class="text-sm font-extrabold text-slate-800">Asientos de esta caja</p>
          <p v-if="!datos.asientos.length" class="text-sm text-slate-500">Todavía no hay asientos de esta caja.</p>
          <div v-for="a in datos.asientos" :key="a.id" class="mt-2 rounded-xl border border-slate-200 p-3 text-sm">
            <p class="font-bold">Asiento {{ a.numero }} · {{ a.descripcion }}</p>
            <table class="mt-1 w-full">
              <tbody>
                <tr v-for="(l, i) in a.lineas" :key="i" class="border-t border-slate-100">
                  <td class="py-0.5">{{ l.codigo }} {{ l.nombre }}</td>
                  <td class="py-0.5 text-right tabular-nums">{{ Number(l.debe) ? formatearColones(l.debe) : '' }}</td>
                  <td class="py-0.5 text-right tabular-nums">{{ Number(l.haber) ? formatearColones(l.haber) : '' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <p v-if="totales" class="rounded-xl p-3 text-base font-extrabold" :class="totales.cuadra ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'">
          Total debe {{ formatearColones(totales.debe) }} · total haber {{ formatearColones(totales.haber) }} · {{ totales.cuadra ? 'cuadra' : 'no cuadra' }}
        </p>
      </template>
    </div>
  </section>
</template>
