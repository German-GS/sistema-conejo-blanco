<script setup>
import { computed, onMounted, ref } from 'vue';
import { Wallet, AlertTriangle } from '@lucide/vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { formatearColones, formatearFecha } from '../../../lib/format.js';

// Cuentas por cobrar de la fábrica: cuánto se debe, cuánto está vencido y los clientes que más deben,
// más las facturas que vencen pronto (15 días) o ya vencidas.
const pendientes = ref([]);
const cargando = ref(true);
const error = ref('');

onMounted(async () => {
  try {
    pendientes.value = await api.get('/facturas?estado=pendiente');
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron leer las cuentas por cobrar.';
  } finally {
    cargando.value = false;
  }
});

const TRAMOS = [
  { id: 'v60', etiqueta: 'Vencidas hace más de 60 días', color: 'bg-red-700', cumple: (d) => d < -60 },
  { id: 'v30', etiqueta: 'Vencidas 31–60 días', color: 'bg-red-500', cumple: (d) => d < -30 && d >= -60 },
  { id: 'v1', etiqueta: 'Vencidas 1–30 días', color: 'bg-orange-500', cumple: (d) => d < 0 && d >= -30 },
  { id: 'p7', etiqueta: 'Vencen en 0–7 días', color: 'bg-amber-400', cumple: (d) => d >= 0 && d <= 7 },
  { id: 'p30', etiqueta: 'Vencen en 8–30 días', color: 'bg-teal-500', cumple: (d) => d > 7 && d <= 30 },
  { id: 'p31', etiqueta: 'Vencen en más de 30 días', color: 'bg-blue-500', cumple: (d) => d > 30 },
];
const conVencimiento = computed(() => pendientes.value.filter((f) => f.diasParaVencer != null));
const total = computed(() => pendientes.value.reduce((a, f) => a + Number(f.saldo), 0));
const vencido = computed(() => conVencimiento.value.filter((f) => f.diasParaVencer < 0).reduce((a, f) => a + Number(f.saldo), 0));
const tramos = computed(() => {
  const filas = TRAMOS.map((t) => {
    const fs = conVencimiento.value.filter((f) => t.cumple(f.diasParaVencer));
    return { ...t, monto: fs.reduce((a, f) => a + Number(f.saldo), 0), cantidad: fs.length };
  });
  const max = Math.max(1, ...filas.map((t) => t.monto));
  return filas.map((t) => ({ ...t, ancho: Math.round((t.monto / max) * 100) }));
});
const deudores = computed(() => {
  const m = new Map();
  for (const f of pendientes.value) {
    const c = m.get(f.cliente.nombre) ?? { nombre: f.cliente.nombre, saldo: 0, facturas: 0 };
    c.saldo += Number(f.saldo);
    c.facturas += 1;
    m.set(f.cliente.nombre, c);
  }
  return [...m.values()].sort((a, b) => b.saldo - a.saldo).slice(0, 5);
});
const urgentes = computed(() => conVencimiento.value.filter((f) => f.diasParaVencer <= 15).sort((a, b) => a.diasParaVencer - b.diasParaVencer).slice(0, 8));

const claseVencimiento = (d) => (d < 0 ? 'text-red-600' : d <= 7 ? 'text-amber-600' : 'text-slate-600');
const textoVencimiento = (d) => (d < 0 ? `Vencida hace ${Math.abs(d)} día${Math.abs(d) === 1 ? '' : 's'}` : d === 0 ? 'Vence hoy' : `Vence en ${d} día${d === 1 ? '' : 's'}`);
</script>

<template>
  <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
    <div class="card flex flex-col gap-3">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2"><Wallet class="size-5 text-blue-600" /><h2 class="text-base font-bold text-slate-900">Cuentas por cobrar</h2></div>
        <router-link :to="{ name: 'admin-facturas' }" class="text-sm font-semibold text-blue-600 underline">Ver facturas</router-link>
      </div>
      <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
      <Cargando v-else-if="cargando" compacto texto="Calculando…" />
      <p v-else-if="!pendientes.length" class="text-sm text-green-600">No hay facturas pendientes de cobro.</p>
      <template v-else>
        <div class="grid grid-cols-2 gap-3">
          <div class="rounded-xl bg-slate-50 p-3"><p class="text-xs font-semibold uppercase text-slate-500">Por cobrar</p><p class="text-xl font-bold text-slate-900">{{ formatearColones(total) }}</p><p class="text-xs text-slate-500">{{ pendientes.length }} factura(s)</p></div>
          <div class="rounded-xl p-3" :class="vencido > 0 ? 'bg-red-50' : 'bg-green-50'"><p class="text-xs font-semibold uppercase text-slate-500">Vencido</p><p class="text-xl font-bold" :class="vencido > 0 ? 'text-red-700' : 'text-green-700'">{{ formatearColones(vencido) }}</p><p class="text-xs text-slate-500">{{ total > 0 ? Math.round((vencido / total) * 100) : 0 }} % de lo por cobrar</p></div>
        </div>
        <ul class="flex flex-col gap-1.5">
          <li v-for="t in tramos" :key="t.id" class="grid grid-cols-[11rem_1fr_auto] items-center gap-2 text-xs">
            <span class="text-slate-600">{{ t.etiqueta }}</span>
            <span class="h-3 overflow-hidden rounded bg-slate-100"><span class="block h-full rounded" :class="t.color" :style="{ width: `${t.ancho}%` }" /></span>
            <span class="w-28 text-right font-semibold text-slate-800">{{ formatearColones(t.monto) }}<span class="ml-1 font-normal text-slate-400">({{ t.cantidad }})</span></span>
          </li>
        </ul>
        <div>
          <p class="mb-1 text-xs font-semibold uppercase text-slate-500">Quienes más deben</p>
          <ul class="divide-y divide-slate-100 text-sm">
            <li v-for="d in deudores" :key="d.nombre" class="flex justify-between gap-2 py-1"><span class="truncate text-slate-800">{{ d.nombre }}<span class="text-xs text-slate-400"> · {{ d.facturas }} fact.</span></span><b>{{ formatearColones(d.saldo) }}</b></li>
          </ul>
        </div>
      </template>
    </div>

    <div class="card flex flex-col gap-3">
      <div class="flex items-center gap-2"><AlertTriangle class="size-5 text-amber-600" /><h2 class="text-base font-bold text-slate-900">Facturas próximas a vencer</h2></div>
      <p class="-mt-2 text-xs text-slate-500">Pendientes que vencen dentro de 15 días (o ya vencidas).</p>
      <Cargando v-if="cargando" compacto texto="Cargando…" />
      <p v-else-if="!urgentes.length" class="text-sm text-slate-500">Ninguna factura pendiente vence pronto.</p>
      <ul v-else class="flex flex-col gap-2">
        <li v-for="f in urgentes" :key="f.id" class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
          <div><p class="text-sm font-semibold text-slate-900">{{ f.cliente.nombre }}</p><p class="text-sm text-slate-500">Orden #{{ f.numeroOrden }} · Facturada {{ formatearFecha(f.fecha) }}</p></div>
          <div class="text-right"><p class="text-sm font-bold" :class="claseVencimiento(f.diasParaVencer)">{{ textoVencimiento(f.diasParaVencer) }}</p><p class="text-sm text-slate-500">{{ formatearColones(f.saldo) }}</p></div>
        </li>
      </ul>
    </div>
  </div>
</template>
