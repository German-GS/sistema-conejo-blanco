<script setup>
import { computed } from 'vue';
import { pos } from '../../lib/pos.js';

// Libro diario de la caja abierta para imprimir (80 mm): fondo, medios, lo que debe haber en la gaveta y los asientos de la caja.
// Documento interno de control, no es factura.
const props = defineProps({ libro: { type: Object, required: true } });
const enc = computed(() => pos.catalogo?.encabezado ?? {});
const monto = (n) => Number(n ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ANCHO = 32;
const LINEA = '-'.repeat(ANCHO);
const renglon = (izq, der = '') => {
  const i = String(izq);
  const d = String(der);
  return i + ' '.repeat(Math.max(1, ANCHO - i.length - d.length)) + d;
};
const ETIQUETA = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', sinpe: 'SINPE', transferencia: 'Transferencia' };
const hoy = computed(() => new Date().toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', hour12: false }));
const totales = computed(() => {
  let debe = 0;
  let haber = 0;
  for (const a of props.libro.asientos) for (const l of a.lineas) {
    debe += Number(l.debe ?? 0);
    haber += Number(l.haber ?? 0);
  }
  return { debe: Math.round(debe * 100) / 100, haber: Math.round(haber * 100) / 100 };
});
</script>

<template>
  <div class="tiquete">
    <p class="centro negrita">{{ enc.nombreComercial || enc.razonSocial || 'Conejo Blanco' }}</p>
    <p class="centro">{{ pos.tienda?.nombre }}</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="centro negrita">LIBRO DIARIO</p>
    <p class="centro">Caja abierta</p>
    <p class="sep">{{ LINEA }}</p>
    <template v-if="libro.caja">
      <p>Cajero: {{ libro.caja.cajero ?? '' }}</p>
      <p>Abierta: {{ new Date(libro.caja.abiertaEn).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', hour12: false }) }}</p>
      <p class="ren">{{ renglon('Fondo inicial', monto(libro.caja.fondoInicial)) }}</p>
      <p v-for="m in libro.medios" :key="m.medio" class="ren">{{ renglon(ETIQUETA[m.medio] ?? m.medio, monto(m.monto)) }}</p>
      <p v-if="libro.gastos" class="ren">{{ renglon('Gastos de la gaveta', monto(libro.gastos)) }}</p>
      <p v-if="libro.depositos" class="ren">{{ renglon('Depósitos al banco', monto(libro.depositos)) }}</p>
      <p class="ren negrita">{{ renglon('Debe haber en gaveta', monto(libro.esperado)) }}</p>
      <p class="sep">{{ LINEA }}</p>
      <p class="negrita">ASIENTOS</p>
      <p v-if="!libro.asientos.length">No hay asientos todavía.</p>
      <div v-for="a in libro.asientos" :key="a.id" class="bloque">
        <p class="negrita">Asiento {{ a.numero }}</p>
        <p>{{ a.descripcion }}</p>
        <div v-for="(l, i) in a.lineas" :key="i" class="bloque">
          <p>{{ l.codigo }} {{ l.nombre }}</p>
          <p class="ren">{{ renglon(`  Debe ${Number(l.debe) ? monto(l.debe) : ''}`, `Haber ${Number(l.haber) ? monto(l.haber) : ''}`) }}</p>
        </div>
      </div>
      <p class="sep">{{ LINEA }}</p>
      <p class="ren negrita">{{ renglon('Total debe', monto(totales.debe)) }}</p>
      <p class="ren negrita">{{ renglon('Total haber', monto(totales.haber)) }}</p>
      <p class="centro negrita">{{ totales.debe === totales.haber ? 'CUADRA' : 'NO CUADRA' }}</p>
    </template>
    <p v-else>No hay una caja abierta.</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="chico">Impreso: {{ hoy }}</p>
    <p class="chico">Firma del encargado: ____________________</p>
  </div>
</template>

<style scoped>
.tiquete { font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 12px; line-height: 1.35; color: #000; }
.tiquete p { margin: 0; overflow-wrap: anywhere; }
.centro { text-align: center; }
.negrita { font-weight: 700; }
.chico { font-size: 10px; margin-top: 2px; }
.bloque { margin-bottom: 4px; }
.ren, .sep { white-space: pre; overflow: hidden; }
</style>
