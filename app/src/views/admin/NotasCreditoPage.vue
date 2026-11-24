<script setup>
import Cargando from '../../components/Cargando.vue';
import { computed, onMounted, ref } from 'vue';
import { confirmar } from '../../lib/confirmar.js';
import { Undo2 } from '@lucide/vue';
import { useRouter } from 'vue-router';
import { api, ApiError } from '../../lib/api.js';
import { formatearColones, formatearFecha } from '../../lib/format.js';

const router = useRouter();
const notas = ref([]);
const cargando = ref(true);
const error = ref('');
// Nueva nota de crédito: se busca la factura por su número y se anula con motivo (la anulación revierte inventario y asiento).
const numeroBuscado = ref('');
const buscando = ref(false);
const resultados = ref([]);
const seleccion = ref(null);
const motivo = ref('');
const creando = ref(false);
const aviso = ref('');
const errorNuevo = ref('');
const yaTieneNota = computed(() => Boolean(seleccion.value?.notaCredito));

async function buscarFactura() {
  errorNuevo.value = '';
  aviso.value = '';
  seleccion.value = null;
  const t = numeroBuscado.value.trim();
  if (t.length < 4) return (errorNuevo.value = 'Escriba al menos 4 dígitos del número de factura.');
  buscando.value = true;
  try {
    resultados.value = await api.get(`/facturas?consecutivo=${encodeURIComponent(t)}`);
    if (!resultados.value.length) errorNuevo.value = 'No hay ninguna factura con ese número.';
  } catch (err) {
    errorNuevo.value = err instanceof ApiError ? err.message : 'No se pudo buscar la factura.';
  } finally {
    buscando.value = false;
  }
}

function elegir(f) {
  seleccion.value = f;
  motivo.value = '';
  errorNuevo.value = '';
}

async function crearNota() {
  errorNuevo.value = '';
  if (!seleccion.value) return;
  if (motivo.value.trim().length < 5) return (errorNuevo.value = 'Escriba el motivo de la nota de crédito.');
  if (!await confirmar(`¿Crear la nota de crédito de la factura ${seleccion.value.consecutivo} por ${seleccion.value.total}? Se devuelve la mercadería al inventario y se revierte el asiento de la venta.`, { aceptar: 'Sí, crear nota de crédito' })) return;
  creando.value = true;
  try {
    const nota = await api.post(`/facturas/${seleccion.value.id}/anular`, { motivo: motivo.value.trim() });
    aviso.value = `Nota de crédito ${nota.consecutivo} creada para la factura ${seleccion.value.consecutivo}.`;
    seleccion.value = null;
    resultados.value = [];
    numeroBuscado.value = '';
    await cargar();
  } catch (err) {
    errorNuevo.value = err instanceof ApiError ? err.message : 'No se pudo crear la nota de crédito.';
  } finally {
    creando.value = false;
  }
}

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    notas.value = await api.get('/notas-credito');
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron cargar las notas de crédito.';
  } finally {
    cargando.value = false;
  }
}

onMounted(cargar);
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center gap-2">
      <Undo2 class="size-5 text-red-600" />
      <h1 class="text-xl font-bold text-slate-900">Notas de crédito</h1>
    </div>
    <p class="text-sm text-slate-500">
      Comprobantes que anulan una factura ya emitida — se generan desde Facturas, con motivo obligatorio. Revierten
      automáticamente el inventario descontado y el asiento contable de la venta.
    </p>

    <div class="card flex flex-col gap-3">
      <p class="text-base font-bold text-slate-900">Nueva nota de crédito</p>
      <div class="flex flex-wrap items-end gap-2">
        <label class="flex min-w-64 flex-1 flex-col text-sm font-semibold text-slate-700">Número de factura
          <input v-model="numeroBuscado" type="text" inputmode="numeric" maxlength="40" placeholder="Escriba el número o sus últimos dígitos" class="input mt-1" @keydown.enter.prevent="buscarFactura" />
        </label>
        <button type="button" class="btn-secondary" :disabled="buscando" @click="buscarFactura">{{ buscando ? 'Buscando…' : 'Buscar factura' }}</button>
      </div>
      <p v-if="errorNuevo" class="text-sm font-medium text-red-600">{{ errorNuevo }}</p>
      <p v-if="aviso" class="text-sm font-medium text-green-700">{{ aviso }}</p>
      <ul v-if="resultados.length && !seleccion" class="flex flex-col gap-2">
        <li v-for="f in resultados" :key="f.id" class="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50" @click="elegir(f)">
          <div>
            <p class="font-semibold text-slate-900">{{ f.consecutivo }}</p>
            <p class="text-sm text-slate-500">{{ f.cliente.nombre }} · {{ formatearFecha(f.fecha) }}<span v-if="f.notaCredito"> · ya tiene nota de crédito</span></p>
          </div>
          <p class="font-bold text-slate-900">{{ formatearColones(f.total) }}</p>
        </li>
      </ul>
      <div v-if="seleccion" class="flex flex-col gap-2 rounded-xl border border-slate-300 p-3">
        <p class="font-semibold text-slate-900">Factura {{ seleccion.consecutivo }} · {{ seleccion.cliente.nombre }}</p>
        <p class="text-sm text-slate-500">{{ formatearFecha(seleccion.fecha) }} · Total {{ formatearColones(seleccion.total) }}</p>
        <p v-if="yaTieneNota" class="text-sm font-semibold text-red-600">Esta factura ya tiene nota de crédito.</p>
        <template v-else>
          <label class="flex flex-col text-sm font-semibold text-slate-700">Motivo de la nota de crédito
            <input v-model="motivo" type="text" maxlength="200" class="input mt-1" placeholder="Por ejemplo: devolución de mercadería" />
          </label>
          <div class="flex gap-2">
            <button type="button" class="btn-secondary" @click="seleccion = null">Cancelar</button>
            <button type="button" class="btn-danger" :disabled="creando" @click="crearNota">{{ creando ? 'Creando…' : 'Crear nota de crédito' }}</button>
          </div>
        </template>
        <button v-if="yaTieneNota" type="button" class="btn-secondary self-start" @click="seleccion = null">Volver</button>
      </div>
    </div>

    <div class="card flex flex-col gap-4">
      <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
      <Cargando v-if="cargando" texto="Cargando…" compacto />
      <p v-else-if="notas.length === 0" class="text-sm text-slate-500">Todavía no se ha anulado ninguna factura.</p>

      <ul v-else class="flex flex-col gap-2">
        <li
          v-for="n in notas"
          :key="n.id"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"
          @click="router.push({ name: 'pedido-detalle', params: { id: n.pedidoId } })"
        >
          <div>
            <p class="text-base font-semibold text-slate-900">{{ n.cliente.nombre }}</p>
            <p class="text-sm text-slate-500">
              Orden #{{ n.numeroOrden }} · Anula factura {{ n.facturaConsecutivo }} · {{ formatearFecha(n.fecha) }}
            </p>
            <p class="text-sm text-slate-500">Motivo: {{ n.motivo }}</p>
            <p class="text-xs text-slate-500">{{ n.usuario?.nombre ?? 'Usuario eliminado' }} · {{ n.consecutivo }}</p>
          </div>
          <p class="text-base font-bold text-red-600">−{{ formatearColones(n.total) }}</p>
        </li>
      </ul>
    </div>
  </div>
</template>
