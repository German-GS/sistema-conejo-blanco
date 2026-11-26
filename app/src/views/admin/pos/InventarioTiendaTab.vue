<script setup>
import { computed, ref, watch } from 'vue';
import { useAuthStore } from '../../../stores/auth.js';
import PosProductosTab from './PosProductosTab.vue';
import FacturasTiendaTab from './FacturasTiendaTab.vue';

// Inventario de las tiendas para la oficina: productos, precios y mínimos, y el historial de lo que entró por factura.
defineProps({ ubicaciones: { type: Array, default: () => [] } });
const auth = useAuthStore();
const SECCIONES = computed(() => [
  ...(auth.tienePermiso('catalogo.gestionar') ? [['productos', 'Productos y precios']] : []),
  ['facturas', 'Entradas por factura'],
]);
const seccion = ref(sessionStorage.getItem('cb-tienda-inventario') ?? SECCIONES.value[0][0]);
if (!SECCIONES.value.some((s) => s[0] === seccion.value)) seccion.value = SECCIONES.value[0][0];
watch(seccion, (s) => sessionStorage.setItem('cb-tienda-inventario', s));
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap gap-2">
      <button v-for="s in SECCIONES" :key="s[0]" type="button" class="rounded-lg border px-3 py-1 text-sm font-semibold" :class="seccion === s[0] ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'" @click="seccion = s[0]">{{ s[1] }}</button>
    </div>
    <PosProductosTab v-if="seccion === 'productos'" :ubicaciones="ubicaciones" />
    <FacturasTiendaTab v-else :ubicaciones="ubicaciones" />
  </div>
</template>
