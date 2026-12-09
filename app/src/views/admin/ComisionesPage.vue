<script setup>
import Cargando from '../../components/Cargando.vue';
import { computed, onMounted, ref } from 'vue';
import { Download } from '@lucide/vue';
import { api, ApiError, descargarArchivo } from '../../lib/api.js';
import { formatearColones, formatearFecha, fechaHoyISO } from '../../lib/format.js';
import { cargarSociedades, sociedades, nombreSociedad } from '../../lib/sociedades.js';

// Comisiones de los vendedores de la fábrica: 3,5 % por colocar la venta (al facturar) y 3,5 % por cobrarla
// (a contado, en el acto: 7 % en total; a crédito, con cada recibo de pago). Sobre el subtotal sin IVA.
const hoy = fechaHoyISO();
const desde = ref(`${hoy.slice(0, 8)}01`);
const hasta = ref(hoy);
const sociedad = ref('');
const vendedorId = ref('');
const datos = ref(null);
const cargando = ref(true);
const error = ref('');

const query = () => {
  const p = new URLSearchParams();
  if (desde.value) p.set('desde', desde.value);
  if (hasta.value) p.set('hasta', hasta.value);
  if (sociedad.value) p.set('sociedad', sociedad.value);
  return p.toString();
};

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    datos.value = await api.get(`/comisiones?${query()}`);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo cargar el reporte.';
  } finally {
    cargando.value = false;
  }
}

async function excel() {
  try {
    await descargarArchivo(`/comisiones/excel?${query()}`, 'comisiones.xlsx');
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo descargar el Excel.';
  }
}

const filas = computed(() => (datos.value?.filas ?? []).filter((f) => !vendedorId.value || f.vendedorId === vendedorId.value));
const resumen = computed(() => (datos.value?.resumen ?? []).filter((v) => !vendedorId.value || v.vendedorId === vendedorId.value));
const total = computed(() => resumen.value.reduce((a, v) => a + v.total, 0));

onMounted(() => {
  cargarSociedades();
  cargar();
});
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-xl font-bold text-slate-900">Comisiones de vendedores</h1>
        <p class="text-sm text-slate-500">
          {{ datos?.porcentajes?.colocacion ?? 3.5 }} % por colocar la venta (al facturar) y {{ datos?.porcentajes?.cobro ?? 3.5 }} % por cobrarla
          (a contado en el acto, 7 % en total; a crédito con cada recibo de pago), sobre el subtotal sin IVA. Solo la fábrica.
        </p>
      </div>
      <button type="button" class="btn-secondary" :disabled="!datos" @click="excel"><Download class="size-4" /> Excel</button>
    </div>

    <section class="card flex flex-wrap items-end gap-3">
      <div><label class="label">Desde</label><input v-model="desde" type="date" class="input" /></div>
      <div><label class="label">Hasta</label><input v-model="hasta" type="date" class="input" /></div>
      <div v-if="sociedades.length > 1">
        <label class="label">Sociedad</label>
        <select v-model="sociedad" class="input">
          <option value="">Todas</option>
          <option v-for="s in sociedades" :key="s.id" :value="s.id">{{ s.nombreCorto }}</option>
        </select>
      </div>
      <div v-if="(datos?.resumen?.length ?? 0) > 1">
        <label class="label">Vendedor</label>
        <select v-model="vendedorId" class="input">
          <option value="">Todos</option>
          <option v-for="v in datos.resumen" :key="v.vendedorId" :value="v.vendedorId">{{ v.vendedor }}</option>
        </select>
      </div>
      <button type="button" class="btn-primary" @click="cargar">Ver</button>
    </section>

    <p v-if="error" class="rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ error }}</p>
    <Cargando v-if="cargando" texto="Cargando…" compacto />

    <template v-else-if="datos">
      <section class="card overflow-x-auto">
        <table class="w-full min-w-[420px] text-left text-sm">
          <thead>
            <tr class="border-b border-slate-200 text-slate-500">
              <th class="py-2">Vendedor</th>
              <th class="py-2 text-right">Por colocar</th>
              <th class="py-2 text-right">Por cobrar</th>
              <th class="py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="v in resumen" :key="v.vendedorId" class="border-b border-slate-100">
              <td class="py-2 font-medium">{{ v.vendedor }}</td>
              <td class="py-2 text-right tabular-nums">{{ formatearColones(v.colocacion) }}</td>
              <td class="py-2 text-right tabular-nums">{{ formatearColones(v.cobro) }}</td>
              <td class="py-2 text-right font-semibold tabular-nums">{{ formatearColones(v.total) }}</td>
            </tr>
            <tr v-if="!resumen.length"><td colspan="4" class="py-6 text-center text-slate-500">No hay comisiones en este período.</td></tr>
          </tbody>
          <tfoot v-if="resumen.length">
            <tr><td class="pt-2 font-bold" colspan="3">Total a pagar</td><td class="pt-2 text-right text-lg font-bold text-teal-700 tabular-nums">{{ formatearColones(total) }}</td></tr>
          </tfoot>
        </table>
        <p class="mt-3 text-xs text-slate-500">Cada comisión queda como gasto y como «Comisiones de vendedores por pagar» en la contabilidad de la sociedad que facturó; al anular la factura o el recibo se revierte.</p>
      </section>

      <section v-if="filas.length" class="card overflow-x-auto">
        <h2 class="mb-2 text-base font-bold text-slate-900">Detalle</h2>
        <table class="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr class="border-b border-slate-200 text-slate-500">
              <th class="py-2">Fecha</th>
              <th class="py-2">Vendedor</th>
              <th class="py-2">Tipo</th>
              <th class="py-2">Factura</th>
              <th class="py-2">Cliente</th>
              <th v-if="sociedades.length > 1" class="py-2">Sociedad</th>
              <th class="py-2 text-right">Base sin IVA</th>
              <th class="py-2 text-right">Comisión</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="f in filas" :key="f.id" class="border-b border-slate-100">
              <td class="py-2">{{ formatearFecha(f.fecha) }}</td>
              <td class="py-2">{{ f.vendedor }}</td>
              <td class="py-2">{{ f.tipo === 'colocacion' ? 'Por colocar' : 'Por cobrar' }}<template v-if="f.recibo"> · recibo #{{ f.recibo }}</template></td>
              <td class="py-2">{{ f.factura }}<span v-if="f.numeroOrden" class="text-slate-500"> · orden #{{ f.numeroOrden }}</span></td>
              <td class="py-2">{{ f.cliente }}</td>
              <td v-if="sociedades.length > 1" class="py-2">{{ nombreSociedad(f.sociedadId) }}</td>
              <td class="py-2 text-right tabular-nums">{{ formatearColones(f.base) }}</td>
              <td class="py-2 text-right font-medium tabular-nums">{{ formatearColones(f.monto) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>
  </div>
</template>
