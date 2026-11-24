<script setup>
import { computed } from 'vue';
import { pos, totalesDeCierre } from '../../lib/pos.js';

// Cierre de caja para imprimir (80 mm): efectivo con su desglose, tarjeta, SINPE y transferencia, y la diferencia total.
// Documento interno de control: no es factura ni tiquete.
const props = defineProps({ cierre: { type: Object, required: true } });
const enc = computed(() => pos.catalogo?.encabezado ?? {});
const monto = (n) => Number(n ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const zona = { timeZone: 'America/Costa_Rica' };
const fechaHora = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString('es-CR', { ...zona, day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString('es-CR', { ...zona, hour: '2-digit', minute: '2-digit', hour12: false })}`;
};
const t = computed(() => totalesDeCierre({
  efectivoEsperado: props.cierre.efectivoEsperado,
  efectivoContado: props.cierre.efectivoContado,
  mediosEsperados: props.cierre.mediosEsperados,
  mediosContados: props.cierre.mediosContados ?? null,
}));
const desglose = computed(() => Object.entries(props.cierre.desgloseContado ?? {})
  .map(([valor, cantidad]) => ({ valor: Number(valor), cantidad, total: Number(valor) * cantidad }))
  .sort((a, b) => b.valor - a.valor));
const ETIQUETA = { tarjeta: 'Tarjeta', sinpe: 'SINPE Móvil', transferencia: 'Transferencia' };
const estado = computed(() => (t.value.diferencia === 0 ? 'CUADRA EXACTO' : t.value.diferencia < 0 ? `FALTAN ${monto(-t.value.diferencia)}` : `SOBRAN ${monto(t.value.diferencia)}`));
</script>

<template>
  <div class="tiquete">
    <p class="centro negrita">{{ enc.nombreComercial || enc.razonSocial || 'Conejo Blanco' }}</p>
    <p v-if="enc.cedulaJuridica" class="centro">Ced Jur: {{ enc.cedulaJuridica }}</p>
    <div class="sep"></div>
    <p class="centro negrita">CIERRE DE CAJA</p>
    <p>Caja abierta : {{ fechaHora(cierre.abiertaEn) }}</p>
    <p>Caja cerrada : {{ fechaHora(cierre.cerradaEn) }}</p>
    <p>Cajero: {{ cierre.cajero }}</p>
    <div class="sep"></div>
    <p class="negrita">EFECTIVO</p>
    <p class="fila"><span>Fondo inicial</span><span>{{ monto(cierre.fondoInicial) }}</span></p>
    <p class="fila"><span>Debía haber</span><span>{{ monto(t.efectivoEsperado) }}</span></p>
    <p class="fila"><span>Contado</span><span>{{ monto(t.efectivoContado) }}</span></p>
    <p class="fila"><span>Diferencia efectivo</span><span>{{ monto(t.diferenciaEfectivo) }}</span></p>
    <template v-if="desglose.length">
      <p class="chico negrita">Desglose</p>
      <p v-for="d in desglose" :key="d.valor" class="fila"><span>{{ d.cantidad }} x {{ monto(d.valor) }}</span><span>{{ monto(d.total) }}</span></p>
    </template>
    <div class="sep"></div>
    <template v-if="!t.sinMedios">
      <p class="negrita">OTROS MEDIOS</p>
      <div v-for="m in t.medios" :key="m.medio" class="bloque">
        <p class="negrita">{{ ETIQUETA[m.medio] }}</p>
        <p class="fila"><span>Sistema</span><span>{{ monto(m.sistema) }}</span></p>
        <p class="fila"><span>Voucher / SINPE</span><span>{{ monto(m.contado) }}</span></p>
        <p class="fila"><span>Diferencia</span><span>{{ monto(m.diferencia) }}</span></p>
      </div>
      <div class="sep"></div>
    </template>
    <p class="fila"><span>Total esperado</span><span>{{ monto(t.totalEsperado) }}</span></p>
    <p class="fila total"><span>TOTAL CONTADO</span><span>{{ monto(t.totalContado) }}</span></p>
    <p class="fila total"><span>Diferencia total</span><span>{{ monto(t.diferencia) }}</span></p>
    <div class="sep"></div>
    <p class="centro negrita">{{ estado }}</p>
    <p v-if="cierre.notas">Nota: {{ cierre.notas }}</p>
    <div class="sep"></div>
    <p class="chico">Firma del cajero: ______________________</p>
    <p class="chico">Firma del encargado: __________________</p>
  </div>
</template>

<style scoped>
.tiquete { font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 12px; line-height: 1.35; color: #000; }
.tiquete p { margin: 0; overflow-wrap: anywhere; }
.tiquete .sep { border-top: 1px dashed #000; margin: 5px 0; }
.centro { text-align: center; }
.negrita { font-weight: 700; }
.chico { font-size: 10px; margin-top: 2px; }
.bloque { margin-bottom: 3px; }
.fila { display: flex; justify-content: space-between; gap: 8px; }
.total { font-weight: 700; font-size: 13px; }
</style>
