<script setup>
import { computed } from 'vue';
import { pos } from '../../lib/pos.js';
import { textoCantidad, textoTotales } from '../../lib/unidades.js';

// Lista del día para imprimir (80 mm): lo que se vendió en la tienda ese día, consolidado por código y color.
// Solo mercadería: no incluye gastos, depósitos ni movimientos de caja. Documento interno, no es factura.
const props = defineProps({ lista: { type: Object, required: true } });
const enc = computed(() => pos.catalogo?.encabezado ?? {});
const monto = (n) => Number(n ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ANCHO = 32;
const LINEA = '-'.repeat(ANCHO);
const renglon = (izq, der = '') => {
  const i = String(izq);
  const d = String(der);
  return i + ' '.repeat(Math.max(1, ANCHO - i.length - d.length)) + d;
};
const fechaTexto = computed(() => {
  const [a, m, d] = String(props.lista.dia).split('-');
  return `${d}/${m}/${a}`;
});
const totalTexto = computed(() => textoTotales(props.lista.productos.map((p) => ({ unidad: p.unidad, cantidad: p.pares }))));
const totalMonto = computed(() => Math.round(props.lista.productos.reduce((a, p) => a + p.monto, 0) * 100) / 100);
</script>

<template>
  <div class="tiquete">
    <p class="centro negrita">{{ enc.nombreComercial || enc.razonSocial || 'Conejo Blanco' }}</p>
    <p class="centro">{{ lista.tienda }}</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="centro negrita">VENTAS DEL DÍA</p>
    <p class="centro">{{ fechaTexto }}</p>
    <p class="centro chico">Consolidado de mercadería (sin gastos)</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="ren negrita">{{ renglon('Código / Color', 'Cantidad') }}</p>
    <p class="ren negrita">{{ renglon('', 'Monto') }}</p>
    <p class="sep">{{ LINEA }}</p>
    <div v-for="(p, i) in lista.productos" :key="i" class="linea">
      <p>{{ p.codigo }}{{ p.color && p.color !== 'Único' ? ` ${p.color}` : '' }}</p>
      <p class="ren">{{ renglon(`  ${textoCantidad(p.pares, p.unidad)}`, monto(p.monto)) }}</p>
    </div>
    <p v-if="!lista.productos.length" class="centro">No hay ventas en este día.</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="ren negrita">{{ renglon('Vendido:', '') }}</p>
    <p class="ren negrita">{{ `  ${totalTexto}` }}</p>
    <p class="ren total">{{ renglon('TOTAL VENDIDO:', monto(totalMonto)) }}</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="centro chico">Impreso: {{ lista.impresoEn }}</p>
  </div>
</template>

<style scoped>
.tiquete { font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 12px; line-height: 1.35; color: #000; }
.tiquete p { margin: 0; overflow-wrap: anywhere; }
.centro { text-align: center; }
.negrita { font-weight: 700; }
.chico { font-size: 10px; margin-top: 2px; }
.linea { margin-bottom: 3px; }
.ren, .sep { white-space: pre; overflow: hidden; }
.total { font-weight: 700; font-size: 13px; }
</style>
