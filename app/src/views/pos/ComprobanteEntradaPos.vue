<script setup>
import { computed } from 'vue';
import { pos } from '../../lib/pos.js';
import { nombreUnidad, textoCantidad, textoTotales } from '../../lib/unidades.js';

// Comprobante de entrada de mercadería por factura de compra, para imprimir (80 mm): de qué comercio y factura vino, qué productos y
// cuántos pares entraron, y si cambió algún precio. Documento interno de la tienda: no es factura ni mueve dinero.
const props = defineProps({ datos: { type: Object, required: true } });
const enc = computed(() => pos.catalogo?.encabezado ?? {});
const monto = (n) => Number(n ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ANCHO = 32;
const LINEA = '-'.repeat(ANCHO);
const renglon = (izq, der = '') => {
  const i = String(izq);
  const d = String(der);
  return i + ' '.repeat(Math.max(1, ANCHO - i.length - d.length)) + d;
};
const quitarTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const fechaTexto = (iso) => {
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
const registrada = computed(() => new Date(props.datos.registradaEn).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', hour12: false }));
const etiqueta = (l) => `${l.codigo}${l.color && l.color !== 'Único' ? ` ${l.color}` : ''}`;
const totalTexto = computed(() => textoTotales(props.datos.lineas.map((l) => ({ unidad: l.unidad, cantidad: l.pares }))));
const hayCambios = (l) => (l.precios ?? []).length > 0;
const NOMBRE = { 1: 'Precio 1 (detalle)', 2: 'Precio 2 (promo)', 3: 'Precio 3 (mayor)' };
</script>

<template>
  <div class="tiquete">
    <p class="centro negrita">{{ enc.nombreComercial || enc.razonSocial || 'Conejo Blanco' }}</p>
    <p class="centro">{{ datos.tienda }}</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="centro negrita">COMPROBANTE DE ENTRADA</p>
    <p class="centro negrita">DE MERCADERIA</p>
    <p class="centro chico">Documento interno, no es factura</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="negrita">Proveedor:</p>
    <p>{{ datos.proveedor }}</p>
    <p class="ren">{{ renglon('Factura No.:', datos.numeroFactura) }}</p>
    <p class="ren">{{ renglon('Fecha factura:', fechaTexto(datos.fechaFactura)) }}</p>
    <p class="ren">{{ renglon('Total sin IVA:', monto(datos.monto)) }}</p>
    <p class="sep">{{ LINEA }}</p>
    <p class="negrita">Productos que entraron</p>
    <div v-for="(l, i) in datos.lineas" :key="i" class="linea">
      <p class="negrita">{{ etiqueta(l) }}</p>
      <p v-if="l.nombre" class="chico">{{ quitarTildes(l.nombre) }}</p>
      <p class="ren">{{ renglon('  Cantidad:', textoCantidad(l.pares, l.unidad)) }}</p>
      <p v-if="l.costo" class="ren">{{ renglon(`  Costo por ${nombreUnidad(l.unidad, 1)}:`, monto(l.costo)) }}</p>
      <p v-if="l.costo" class="ren">{{ renglon('  Subtotal:', monto(l.pares * l.costo)) }}</p>
      <template v-if="hayCambios(l)">
        <div v-for="p in l.precios" :key="p.n">
          <p class="ren">{{ `  ${NOMBRE[p.n]}` }}</p>
          <p class="ren">{{ renglon(`    ${p.antes === null || p.antes === undefined ? '-' : monto(p.antes)} ->`, monto(p.despues)) }}</p>
        </div>
      </template>
      <p v-else class="chico ren">{{ '  Precios sin cambio' }}</p>
    </div>
    <p class="sep">{{ LINEA }}</p>
    <p class="ren">{{ renglon('Productos:', datos.lineas.length) }}</p>
    <p class="ren total">{{ renglon('TOTAL:', '') }}</p>
    <p class="ren total">{{ `  ${totalTexto}` }}</p>
    <template v-if="datos.nota">
      <p class="sep">{{ LINEA }}</p>
      <p class="chico">Nota: {{ datos.nota }}</p>
    </template>
    <p class="sep">{{ LINEA }}</p>
    <p class="chico">Registrada: {{ registrada }}</p>
    <p v-if="datos.usuario" class="chico">Por: {{ datos.usuario }}</p>
    <p class="firma">Recibido por:</p>
    <p class="firma">Revisado por:</p>
  </div>
</template>

<style scoped>
.tiquete { font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 12px; line-height: 1.35; color: #000; }
.tiquete p { margin: 0; overflow-wrap: anywhere; }
.centro { text-align: center; }
.negrita { font-weight: 700; }
.chico { font-size: 10px; margin-top: 2px; }
.linea { margin-bottom: 5px; }
.ren, .sep { white-space: pre; overflow: hidden; }
.total { font-weight: 700; font-size: 13px; }
.firma { margin-top: 18px; border-bottom: 1px solid #000; padding-bottom: 1px; }
</style>
