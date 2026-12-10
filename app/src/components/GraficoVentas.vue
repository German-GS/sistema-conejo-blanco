<script setup>
import { computed, ref } from 'vue';
import { formatearColones } from '../lib/format.js';
import { colonesCortos } from '../lib/series.js';

// Gráfico de líneas en SVG para montos por período, con una o varias series y detalle al pasar el mouse o tocar.
// series: [{ nombre, color, datos: [número, ...] }]; etiquetas: un texto por punto.
const props = defineProps({
  series: { type: Array, required: true },
  etiquetas: { type: Array, required: true },
  alto: { type: Number, default: 220 },
  compacto: { type: Boolean, default: false }, // sin ejes ni leyenda (para las tarjetas de cada tienda)
});

const W = 640;
const PAD = computed(() => (props.compacto ? { izq: 4, der: 4, arr: 6, abajo: 6 } : { izq: 62, der: 22, arr: 10, abajo: 24 }));
const n = computed(() => props.etiquetas.length);
const techo = computed(() => {
  const m = Math.max(0, ...props.series.flatMap((s) => s.datos));
  if (m <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(m));
  const paso = [1, 2, 2.5, 5, 10].find((k) => k * p >= m / 4) ?? 10;
  return Math.ceil(m / (paso * p)) * paso * p;
});
const x = (i) => PAD.value.izq + (n.value <= 1 ? (W - PAD.value.izq - PAD.value.der) / 2 : (i / (n.value - 1)) * (W - PAD.value.izq - PAD.value.der));
const y = (v) => PAD.value.arr + (1 - Math.min(v, techo.value) / techo.value) * (props.alto - PAD.value.arr - PAD.value.abajo);
const lineas = computed(() => props.series.map((s) => ({ ...s, puntos: s.datos.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ') })));
const guias = computed(() => [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: y(techo.value * f), texto: colonesCortos(techo.value * f) })));
const marcasX = computed(() => {
  if (n.value === 0) return [];
  const cada = Math.max(1, Math.ceil(n.value / 8));
  return props.etiquetas.map((t, i) => ({ i, t })).filter(({ i }) => i % cada === 0 || i === n.value - 1);
});
const hayDatos = computed(() => props.series.some((s) => s.datos.some((v) => v > 0)));

const activo = ref(null);
function mover(ev) {
  const r = ev.currentTarget.getBoundingClientRect();
  const px = ((ev.clientX - r.left) / r.width) * W;
  const i = Math.round(((px - PAD.value.izq) / (W - PAD.value.izq - PAD.value.der)) * (n.value - 1));
  activo.value = n.value ? Math.max(0, Math.min(n.value - 1, i)) : null;
}
const izquierda = computed(() => (activo.value === null ? 0 : (x(activo.value) / W) * 100));
</script>

<template>
  <div>
    <div v-if="!compacto" class="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      <span v-for="s in series" :key="s.nombre" class="flex items-center gap-1.5 text-slate-600"><span class="inline-block h-0.5 w-4 rounded" :style="{ background: s.color }" />{{ s.nombre }}</span>
    </div>
    <div class="relative">
      <svg :viewBox="`0 0 ${W} ${alto}`" class="w-full touch-pan-y" role="img" aria-label="Gráfico de ventas" @mousemove="mover" @touchstart.passive="mover" @touchmove.passive="mover" @mouseleave="activo = null">
        <template v-if="!compacto">
          <g v-for="g in guias" :key="g.y">
            <line :x1="PAD.izq" :x2="W - PAD.der" :y1="g.y" :y2="g.y" class="stroke-slate-200" stroke-width="1" />
            <text :x="PAD.izq - 6" :y="g.y + 4" text-anchor="end" font-size="11" class="fill-slate-500">{{ g.texto }}</text>
          </g>
          <text v-for="m in marcasX" :key="m.i" :x="x(m.i)" :y="alto - 6" text-anchor="middle" font-size="11" class="fill-slate-500">{{ m.t }}</text>
        </template>
        <line v-else :x1="PAD.izq" :x2="W - PAD.der" :y1="alto - PAD.abajo" :y2="alto - PAD.abajo" class="stroke-slate-200" stroke-width="1" />
        <polyline v-for="l in lineas" :key="l.nombre" :points="l.puntos" fill="none" :stroke="l.color" :stroke-width="compacto ? 2 : 2.5" stroke-linejoin="round" stroke-linecap="round" />
        <template v-if="activo !== null">
          <line :x1="x(activo)" :x2="x(activo)" :y1="PAD.arr" :y2="alto - PAD.abajo" class="stroke-slate-300" stroke-dasharray="3 3" />
          <circle v-for="l in lineas" :key="l.nombre" :cx="x(activo)" :cy="y(l.datos[activo])" r="4" :fill="l.color" stroke="white" stroke-width="1.5" />
        </template>
      </svg>
      <div v-if="activo !== null" class="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg" :style="{ left: `${Math.min(80, Math.max(20, izquierda))}%` }">
        <p class="mb-1 font-bold text-slate-900">{{ etiquetas[activo] }}</p>
        <p v-for="l in lineas" :key="l.nombre" class="flex items-center justify-between gap-3 text-slate-700"><span class="flex items-center gap-1.5"><span class="inline-block size-2 rounded-full" :style="{ background: l.color }" />{{ l.nombre }}</span><b>{{ formatearColones(l.datos[activo]) }}</b></p>
      </div>
      <p v-if="!hayDatos" class="absolute inset-0 flex items-center justify-center text-sm text-slate-500">Sin ventas en este período.</p>
    </div>
  </div>
</template>
