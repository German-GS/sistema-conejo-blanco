<script setup>
import { computed } from 'vue';
import { pos } from '../../lib/pos.js';

// Nota de crédito de la tienda para imprimir (80 mm). Documento interno: no es factura electrónica.
const props = defineProps({ nota: { type: Object, required: true }, reimpresion: { type: Boolean, default: false } });
const enc = computed(() => pos.catalogo?.encabezado ?? {});
const monto = (n) => Number(n ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const zona = { timeZone: 'America/Costa_Rica' };
const fecha = computed(() => {
  const d = new Date(props.nota.fecha ?? Date.now());
  return d.toLocaleDateString('es-CR', { ...zona, day: '2-digit', month: '2-digit', year: 'numeric' });
});
const lineas = computed(() => props.nota.lineas ?? []);
const detalle = (l) => [l.codigo, l.color && l.color !== 'Único' ? l.color : ''].filter(Boolean).join(' ');
</script>

<template>
  <div class="tiquete">
    <p class="centro negrita">{{ enc.nombreComercial || enc.razonSocial || 'Conejo Blanco' }}</p>
    <p v-if="enc.cedulaJuridica" class="centro">Ced Jur: {{ enc.cedulaJuridica }}</p>
    <p v-if="enc.direccion" class="centro">{{ enc.direccion }}</p>
    <div class="sep"></div>
    <p class="centro negrita">NOTA DE CRÉDITO</p>
    <p v-if="reimpresion" class="centro">Reimpresión</p>
    <p>Nota: {{ nota.codigo }}</p>
    <p>Fecha : {{ fecha }}</p>
    <p>Tiquete original: {{ nota.numeroTiquete }}</p>
    <div class="sep"></div>
    <p class="fila"><span>Producto</span><span>Cant.&nbsp;&nbsp;&nbsp;&nbsp;Total</span></p>
    <div class="sep"></div>
    <div v-for="(l, i) in lineas" :key="i" class="linea">
      <p>{{ detalle(l) }}</p>
      <p class="fila"><span>{{ l.cantidad }} × {{ monto(l.precioUnitario) }}</span><span>{{ monto(l.subtotal) }}</span></p>
    </div>
    <div class="sep"></div>
    <p class="fila total"><span>Total de la nota:</span><span>{{ monto(nota.total) }}</span></p>
    <p class="fila"><span>Saldo disponible:</span><span>{{ monto(nota.saldo) }}</span></p>
    <div class="sep"></div>
    <p>Motivo: {{ nota.motivo }}</p>
    <div class="sep"></div>
    <p class="centro">Para aplicar en una compra de esta tienda: escriba</p>
    <p class="centro negrita">{{ nota.codigo }}</p>
    <p class="centro">como medio de pago «Nota de crédito».</p>
    <div class="sep"></div>
    <p class="centro chico">Documento interno de la tienda. No es factura electrónica.</p>
  </div>
</template>

<style scoped>
.tiquete { font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 12px; line-height: 1.35; color: #000; }
.tiquete p { margin: 0; overflow-wrap: anywhere; }
.tiquete .sep { border-top: 1px dashed #000; margin: 5px 0; }
.tiquete .centro { text-align: center; }
.tiquete .negrita { font-weight: 700; }
.tiquete .fila { display: flex; justify-content: space-between; gap: 6px; }
.tiquete .total { font-weight: 700; }
.tiquete .chico { font-size: 10px; }
</style>
