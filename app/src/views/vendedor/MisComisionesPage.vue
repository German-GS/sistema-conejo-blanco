<script setup>
import Cargando from '../../components/Cargando.vue';
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowLeft } from '@lucide/vue';
import { api, ApiError } from '../../lib/api.js';
import { formatearColones, formatearFecha, fechaHoyISO } from '../../lib/format.js';

// Lo que ha ganado el vendedor: 3,5 % por colocar cada venta (al facturar) y 3,5 % por cobrarla (a contado en el acto;
// a crédito con cada pago del cliente), sobre el subtotal sin IVA.
const router = useRouter();
const hoy = fechaHoyISO();
const desde = ref(`${hoy.slice(0, 8)}01`);
const hasta = ref(hoy);
const datos = ref(null);
const cargando = ref(true);
const error = ref('');

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    datos.value = await api.get(`/comisiones/mias?desde=${desde.value}&hasta=${hasta.value}`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron cargar sus comisiones.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
</script>

<template>
  <div class="flex flex-col gap-5 pb-10">
    <button type="button" class="flex items-center gap-1 text-lg font-medium text-slate-600" @click="router.back()">
      <ArrowLeft class="size-5" />
      Volver
    </button>
    <h1 class="text-2xl font-bold text-slate-900">Mis comisiones</h1>

    <section class="card flex flex-wrap items-end gap-3">
      <div><label class="label">Desde</label><input v-model="desde" type="date" class="input" /></div>
      <div><label class="label">Hasta</label><input v-model="hasta" type="date" class="input" /></div>
      <button type="button" class="btn-primary" @click="cargar">Ver</button>
    </section>

    <p v-if="error" class="text-lg font-medium text-red-600">{{ error }}</p>
    <Cargando v-if="cargando" texto="Cargando…" />

    <template v-else-if="datos">
      <section class="card flex flex-col gap-2 text-lg">
        <div class="flex justify-between"><span class="text-slate-600">Por colocar ventas</span><span class="font-medium">{{ formatearColones(datos.resumen[0]?.colocacion ?? 0) }}</span></div>
        <div class="flex justify-between"><span class="text-slate-600">Por cobrar</span><span class="font-medium">{{ formatearColones(datos.resumen[0]?.cobro ?? 0) }}</span></div>
        <div class="flex justify-between border-t border-slate-200 pt-2 text-xl"><span class="font-bold">Total</span><span class="font-bold text-teal-700">{{ formatearColones(datos.total) }}</span></div>
      </section>

      <p v-if="!datos.filas.length" class="text-lg text-slate-500">No tiene comisiones en este período.</p>
      <ul v-else class="flex flex-col gap-2">
        <li v-for="f in datos.filas" :key="f.id" class="card flex items-center justify-between gap-3">
          <div>
            <p class="text-base font-semibold text-slate-900">{{ f.tipo === 'colocacion' ? 'Por colocar' : 'Por cobrar' }} · {{ f.cliente }}</p>
            <p class="text-sm text-slate-500">
              {{ formatearFecha(f.fecha) }}<template v-if="f.numeroOrden"> · orden #{{ f.numeroOrden }}</template><template v-if="f.recibo"> · recibo #{{ f.recibo }}</template>
              · sobre {{ formatearColones(f.base) }}
            </p>
          </div>
          <p class="text-lg font-bold text-slate-900">{{ formatearColones(f.monto) }}</p>
        </li>
      </ul>
    </template>
  </div>
</template>
