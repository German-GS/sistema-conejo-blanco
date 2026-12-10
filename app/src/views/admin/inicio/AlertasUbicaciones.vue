<script setup>
import { computed, onMounted, ref } from 'vue';
import { AlertTriangle, Warehouse, Store } from '@lucide/vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';

// Alertas de inventario separadas por ubicación: la bodega y cada tienda (las nuevas aparecen solas).
const alertas = ref([]);
const cargando = ref(true);
const error = ref('');
const abierta = ref('');

onMounted(async () => {
  try {
    alertas.value = await api.get('/inventario/alertas');
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron leer las alertas.';
  } finally {
    cargando.value = false;
  }
});

const ESTADO = { negativo: ['Negativo', 'bg-red-600'], agotado: ['Agotado', 'bg-red-500'], bajo: ['Bajo', 'bg-amber-500'] };
const ubicaciones = computed(() => {
  const m = new Map();
  for (const a of alertas.value) {
    if (!m.has(a.ubicacionId)) m.set(a.ubicacionId, { id: a.ubicacionId, nombre: a.ubicacion, tienda: a.tipo === 'tienda', items: [] });
    m.get(a.ubicacionId).items.push(a);
  }
  return [...m.values()]
    .map((u) => ({ ...u, negativo: u.items.filter((i) => i.estado === 'negativo').length, agotado: u.items.filter((i) => i.estado === 'agotado').length, bajo: u.items.filter((i) => i.estado === 'bajo').length }))
    .sort((a, b) => Number(a.tienda) - Number(b.tienda) || a.nombre.localeCompare(b.nombre));
});
const irAAlertas = () => sessionStorage.setItem('cb-tienda-pestana', 'alertas');
</script>

<template>
  <div class="card flex flex-col gap-3">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2"><AlertTriangle class="size-5 text-amber-500" /><h2 class="text-base font-bold text-slate-900">Alertas de inventario</h2></div>
      <router-link :to="{ name: 'admin-tienda' }" class="text-sm font-semibold text-blue-600 underline" @click="irAAlertas">Ver todas</router-link>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-else-if="cargando" compacto texto="Revisando inventario…" />
    <p v-else-if="!ubicaciones.length" class="text-sm text-green-600">Todo en orden: ninguna existencia está en su mínimo.</p>
    <ul v-else class="flex flex-col gap-2">
      <li v-for="u in ubicaciones" :key="u.id" class="rounded-xl border border-slate-200">
        <button type="button" class="flex w-full items-center gap-3 p-3 text-left" :aria-expanded="abierta === u.id" @click="abierta = abierta === u.id ? '' : u.id">
          <component :is="u.tienda ? Store : Warehouse" class="size-5 shrink-0 text-slate-500" />
          <span class="min-w-0 flex-1 text-sm font-semibold text-slate-900">{{ u.nombre }}<span class="block text-xs font-normal text-slate-500">{{ u.tienda ? 'Tienda' : 'Bodega' }} · {{ u.items.length }} producto(s)</span></span>
          <span v-if="u.negativo" class="rounded px-2 py-0.5 text-xs font-bold text-white" :class="ESTADO.negativo[1]">{{ u.negativo }} negativo(s)</span>
          <span v-if="u.agotado" class="rounded px-2 py-0.5 text-xs font-bold text-white" :class="ESTADO.agotado[1]">{{ u.agotado }} agotado(s)</span>
          <span v-if="u.bajo" class="rounded px-2 py-0.5 text-xs font-bold text-white" :class="ESTADO.bajo[1]">{{ u.bajo }} bajo(s)</span>
        </button>
        <div v-if="abierta === u.id" class="border-t border-slate-100 px-3 pb-3">
          <table class="mt-1 w-full text-sm">
            <thead><tr class="text-left text-xs text-slate-500"><th class="py-1">Producto</th><th class="py-1 text-right">Existencia</th><th class="py-1 text-right">Mínimo</th><th class="py-1 pl-3">Estado</th></tr></thead>
            <tbody>
              <tr v-for="a in u.items.slice(0, 12)" :key="a.varianteId" class="border-t border-slate-100">
                <td class="py-1 font-medium text-slate-800">{{ a.codigo }} · {{ a.color }}</td>
                <td class="py-1 text-right font-semibold">{{ a.cantidad }}</td>
                <td class="py-1 text-right">{{ a.minimo || '—' }}</td>
                <td class="py-1 pl-3"><span class="rounded px-2 py-0.5 text-xs font-semibold text-white" :class="ESTADO[a.estado][1]">{{ ESTADO[a.estado][0] }}</span></td>
              </tr>
            </tbody>
          </table>
          <p v-if="u.items.length > 12" class="mt-1 text-xs text-slate-500">y {{ u.items.length - 12 }} más en Ver todas.</p>
        </div>
      </li>
    </ul>
  </div>
</template>
