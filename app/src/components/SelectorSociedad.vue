<script setup>
import { onMounted } from 'vue';
import { cargarSociedades, sociedades } from '../lib/sociedades.js';

// Elige la sociedad con la que se factura (Conejo Dorado / Jojo Socks). Solo se muestra si hay más de una.
// Es solo de la fábrica: las tiendas (POS) no la usan.
const modelo = defineModel({ type: String, default: 'general' });
defineProps({
  etiqueta: { type: String, default: 'Facturar con' },
  deshabilitado: { type: Boolean, default: false },
  compacto: { type: Boolean, default: false },
});
onMounted(() => cargarSociedades());
</script>

<template>
  <label v-if="sociedades.length > 1" class="flex items-center gap-2" :class="compacto ? 'text-sm text-slate-600' : 'text-base font-semibold text-slate-700'">
    <span>{{ etiqueta }}</span>
    <select v-model="modelo" :disabled="deshabilitado" class="input w-auto" :class="compacto ? '!min-h-9 !py-1 text-sm' : '!min-h-12 text-lg'">
      <option v-for="s in sociedades" :key="s.id" :value="s.id">{{ s.nombreCorto }}{{ Number(s.ivaPorcentaje) === 0 ? ' (sin IVA)' : '' }}</option>
    </select>
  </label>
</template>
