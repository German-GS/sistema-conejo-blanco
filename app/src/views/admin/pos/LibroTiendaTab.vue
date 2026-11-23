<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { recordarFiltros } from '../../../lib/filtros.js';
import { confirmar } from '../../../lib/confirmar.js';
import { api, ApiError } from '../../../lib/api.js';
import { useAuthStore } from '../../../stores/auth.js';
import { fechaHoyISO, formatearColones } from '../../../lib/format.js';
import { descargarCsv } from '../../../lib/csv.js';

// Libro propio de cada tienda: gastos (aprobación), ingresos, depósitos, el libro con sus saldos y la verificación
// de que cada asiento de la tienda llegó al libro de la empresa.
const props = defineProps({ ubicaciones: { type: Array, default: () => [] } });
const auth = useAuthStore();
const hoy = fechaHoyISO();
const hace = (d) => {
  const f = new Date();
  f.setDate(f.getDate() - d);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
};
const desde = ref(hace(29));
const hasta = ref(hoy);
const tienda = ref('');
const seccion = ref('gastos');
const SECCIONES = [
  ['gastos', 'Gastos'],
  ['ingresos', 'Ingresos'],
  ['depositos', 'Depósitos'],
  ['libro', 'Libro de la tienda'],
  ['consolidacion', 'Verificación'],
];
const datos = ref(null);
const error = ref('');
const cargando = ref(false);
const motivos = ref({});
const procesando = ref('');
const crc = (v) => formatearColones(v ?? 0);
const ESTADO = { pendiente: 'Pendiente', aprobado: 'Aprobado', rechazado: 'Rechazado' };
recordarFiltros('libro-tienda', { desde, hasta, tienda, seccion });

watch(() => props.ubicaciones, (u) => {
  if (!tienda.value && u.length) tienda.value = u[0].id;
}, { immediate: true });

const ruta = computed(() => {
  const q = new URLSearchParams({ ubicacionId: tienda.value });
  if (desde.value) q.set('desde', desde.value);
  if (hasta.value) q.set('hasta', hasta.value);
  if (seccion.value === 'consolidacion') return `/pos/tienda/consolidacion?ubicacionId=${tienda.value}`;
  const ruta = { gastos: 'gastos', ingresos: 'ingresos', depositos: 'depositos', libro: 'libro' }[seccion.value];
  return `/pos/tienda/${ruta}?${q}`;
});

async function cargar() {
  if (!tienda.value) return;
  cargando.value = true;
  error.value = '';
  try {
    datos.value = await api.get(ruta.value);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo leer el libro de la tienda.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch([desde, hasta, tienda, seccion], cargar);

async function aprobar(g) {
  if (!await confirmar(`¿Aprobar el gasto de ${crc(g.monto)} (${g.descripcion})? Se registra en el libro de la tienda y en el de la empresa.`, { aceptar: 'Sí, aprobar' })) return;
  procesando.value = g.id;
  try {
    await api.post(`/pos/tienda/gastos/${g.id}/aprobar`, {});
    await cargar();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo aprobar el gasto.';
  } finally {
    procesando.value = '';
  }
}
async function rechazar(g) {
  const texto = (motivos.value[g.id] ?? '').trim();
  if (texto.length < 3) return (error.value = 'Escriba el motivo del rechazo.');
  procesando.value = g.id;
  try {
    await api.post(`/pos/tienda/gastos/${g.id}/rechazar`, { motivo: texto });
    motivos.value[g.id] = '';
    await cargar();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo rechazar el gasto.';
  } finally {
    procesando.value = '';
  }
}

// CSV de la sección que se ve, con el mismo rango de fechas.
function exportar() {
  const d = datos.value;
  if (!d) return;
  const nombre = `${seccion.value}-${desde.value || 'inicio'}-a-${hasta.value || 'hoy'}`;
  if (seccion.value === 'gastos') {
    descargarCsv(nombre, [['Fecha', (f) => f.fecha], ['Tipo', (f) => f.categoria], ['Proveedor', (f) => f.proveedor ?? ''], ['Factura', (f) => f.numeroFactura ?? ''], ['Descripción', (f) => f.descripcion], ['Monto', (f) => f.monto], ['Estado', (f) => ESTADO[f.estado] ?? f.estado]], d.gastos);
  } else if (seccion.value === 'ingresos') {
    descargarCsv(nombre, [['Día', (f) => f.dia], ['Efectivo', (f) => f.efectivo], ['Tarjeta', (f) => f.tarjeta], ['SINPE', (f) => f.sinpe], ['Transferencia', (f) => f.transferencia], ['Sobrantes', (f) => f.sobrantes], ['Total', (f) => f.total], ['Faltantes', (f) => f.faltantes]], d.dias);
  } else if (seccion.value === 'depositos') {
    descargarCsv(nombre, [['Fecha', (f) => f.fecha], ['Banco', (f) => f.banco], ['Referencia', (f) => f.referencia ?? ''], ['Monto', (f) => f.monto]], d.depositos);
  } else if (seccion.value === 'libro') {
    const filas = d.asientos.flatMap((a) => a.lineas.map((l) => ({ fecha: a.fecha, descripcion: a.descripcion, origen: a.origen, cuenta: l.cuenta, nombre: l.nombre, cuentaEmpresa: l.cuentaEmpresa, debe: l.debe, haber: l.haber })));
    descargarCsv(nombre, [['Fecha', (f) => f.fecha], ['Descripción', (f) => f.descripcion], ['Origen', (f) => f.origen], ['Cuenta tienda', (f) => f.cuenta], ['Nombre', (f) => f.nombre], ['Cuenta empresa', (f) => f.cuentaEmpresa], ['Debe', (f) => f.debe], ['Haber', (f) => f.haber]], filas);
  }
}
const puedeExportar = computed(() => ['gastos', 'ingresos', 'depositos', 'libro'].includes(seccion.value) && datos.value);
const pendientes = computed(() => (datos.value?.gastos ?? []).filter((g) => g.estado === 'pendiente').length);
</script>

<template>
  <div class="flex flex-col gap-3 text-sm">
    <div class="card flex flex-wrap items-end gap-2 !p-3">
      <label class="flex flex-col text-xs font-semibold text-slate-500">Tienda
        <select v-model="tienda" class="input mt-1 !min-h-10 !w-auto text-sm"><option v-for="u in ubicaciones" :key="u.id" :value="u.id">{{ u.nombre }}</option></select>
      </label>
      <label v-if="seccion !== 'consolidacion'" class="flex flex-col text-xs font-semibold text-slate-500">Desde<input v-model="desde" type="date" class="input mt-1 !min-h-10 !w-auto text-sm" /></label>
      <label v-if="seccion !== 'consolidacion'" class="flex flex-col text-xs font-semibold text-slate-500">Hasta<input v-model="hasta" type="date" class="input mt-1 !min-h-10 !w-auto text-sm" /></label>
      <div v-if="seccion !== 'consolidacion'" class="flex gap-1">
        <button type="button" class="btn-secondary !min-h-10 !px-2 text-xs" @click="desde = hoy; hasta = hoy">Hoy</button>
        <button type="button" class="btn-secondary !min-h-10 !px-2 text-xs" @click="desde = hace(6); hasta = hoy">7 días</button>
        <button type="button" class="btn-secondary !min-h-10 !px-2 text-xs" @click="desde = hace(29); hasta = hoy">30 días</button>
      </div>
      <button v-if="puedeExportar" type="button" class="btn-secondary !min-h-10 ml-auto text-sm" @click="exportar">Descargar CSV</button>
    </div>

    <div class="flex flex-wrap gap-1">
      <button v-for="s in SECCIONES" :key="s[0]" type="button" class="min-h-9 rounded-lg border px-3 text-sm font-semibold" :class="seccion === s[0] ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'" @click="seccion = s[0]">
        {{ s[1] }}<span v-if="s[0] === 'gastos' && pendientes" class="ml-1 rounded-full bg-amber-500 px-1.5 text-xs font-bold text-white">{{ pendientes }}</span>
      </button>
    </div>

    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <p v-if="cargando" class="text-sm text-slate-500">Cargando…</p>

    <!-- Gastos -->
    <template v-if="seccion === 'gastos' && datos">
      <div class="grid grid-cols-2 gap-2 md:grid-cols-4">
        <div class="card !p-3"><p class="text-xs font-semibold uppercase text-slate-500">Total aprobado y pendiente</p><p class="mt-1 text-lg font-bold text-slate-900">{{ crc(datos.total) }}</p></div>
        <div v-for="c in datos.porCategoria" :key="c.categoria" class="card !p-3"><p class="text-xs font-semibold uppercase text-slate-500">{{ c.nombre }}</p><p class="mt-1 text-base font-bold text-slate-900">{{ crc(c.monto) }}</p></div>
      </div>
      <div class="card overflow-x-auto !p-3">
        <table class="w-full min-w-[48rem] text-sm">
          <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Fecha</th><th class="py-1 pr-2">Tipo</th><th class="py-1 pr-2">Descripción</th><th class="py-1 pr-2">Proveedor / factura</th><th class="py-1 pr-2 text-right">Monto</th><th class="py-1 pr-2">Estado</th><th class="py-1">Acción</th></tr></thead>
          <tbody>
            <tr v-for="g in datos.gastos" :key="g.id" class="border-b border-slate-100 align-top">
              <td class="py-1 pr-2 whitespace-nowrap">{{ g.fecha }}</td>
              <td class="py-1 pr-2">{{ datos.porCategoria.find((c) => c.categoria === g.categoria)?.nombre ?? g.categoria }}</td>
              <td class="py-1 pr-2">{{ g.descripcion }}</td>
              <td class="py-1 pr-2 text-xs text-slate-600">{{ g.proveedor ?? '—' }}<span v-if="g.numeroFactura"> · {{ g.numeroFactura }}</span></td>
              <td class="py-1 pr-2 text-right tabular-nums font-semibold">{{ crc(g.monto) }}</td>
              <td class="py-1 pr-2 text-xs"><span :class="g.estado === 'rechazado' ? 'text-red-600' : g.estado === 'pendiente' ? 'text-amber-700' : 'text-green-700'">{{ ESTADO[g.estado] ?? g.estado }}</span><span v-if="g.motivoRechazo" class="block text-slate-500">{{ g.motivoRechazo }}</span></td>
              <td class="py-1">
                <div v-if="g.estado === 'pendiente' && auth.tienePermiso('pos.gestionar')" class="flex flex-col gap-1">
                  <button type="button" class="btn-primary !min-h-9 !px-2 text-xs" :disabled="procesando === g.id" @click="aprobar(g)">Aprobar</button>
                  <div class="flex gap-1">
                    <input v-model="motivos[g.id]" type="text" maxlength="200" placeholder="Motivo" class="input !min-h-9 !w-32 text-xs" />
                    <button type="button" class="btn-secondary !min-h-9 !px-2 text-xs" :disabled="procesando === g.id" @click="rechazar(g)">Rechazar</button>
                  </div>
                </div>
              </td>
            </tr>
            <tr v-if="!datos.gastos.length"><td colspan="7" class="py-3 text-slate-500">No hay gastos en este rango.</td></tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- Ingresos -->
    <template v-if="seccion === 'ingresos' && datos">
      <div class="grid grid-cols-2 gap-2 md:grid-cols-4">
        <div class="card !p-3"><p class="text-xs font-semibold uppercase text-slate-500">Ingresos en el rango</p><p class="mt-1 text-lg font-bold text-slate-900">{{ crc(datos.totales.total) }}</p></div>
        <div class="card !p-3"><p class="text-xs font-semibold uppercase text-slate-500">Efectivo</p><p class="mt-1 text-base font-bold text-slate-900">{{ crc(datos.totales.efectivo) }}</p></div>
        <div class="card !p-3"><p class="text-xs font-semibold uppercase text-slate-500">Tarjeta, SINPE y transferencia</p><p class="mt-1 text-base font-bold text-slate-900">{{ crc(datos.totales.tarjeta + datos.totales.sinpe + datos.totales.transferencia) }}</p></div>
        <div class="card !p-3"><p class="text-xs font-semibold uppercase text-slate-500">Faltantes</p><p class="mt-1 text-base font-bold text-red-600">{{ crc(datos.totales.faltantes) }}</p></div>
      </div>
      <div class="card overflow-x-auto !p-3">
        <table class="w-full min-w-[44rem] text-sm">
          <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Día</th><th class="py-1 pr-2 text-right">Efectivo</th><th class="py-1 pr-2 text-right">Tarjeta</th><th class="py-1 pr-2 text-right">SINPE</th><th class="py-1 pr-2 text-right">Transf.</th><th class="py-1 pr-2 text-right">Sobrantes</th><th class="py-1 pr-2 text-right">Total</th><th class="py-1 text-right">Faltantes</th></tr></thead>
          <tbody>
            <tr v-for="d in datos.dias" :key="d.dia" class="border-b border-slate-100">
              <td class="py-1 pr-2 whitespace-nowrap">{{ d.dia }}</td>
              <td class="py-1 pr-2 text-right tabular-nums">{{ crc(d.efectivo) }}</td>
              <td class="py-1 pr-2 text-right tabular-nums">{{ crc(d.tarjeta) }}</td>
              <td class="py-1 pr-2 text-right tabular-nums">{{ crc(d.sinpe) }}</td>
              <td class="py-1 pr-2 text-right tabular-nums">{{ crc(d.transferencia) }}</td>
              <td class="py-1 pr-2 text-right tabular-nums">{{ crc(d.sobrantes) }}</td>
              <td class="py-1 pr-2 text-right tabular-nums font-semibold">{{ crc(d.total) }}</td>
              <td class="py-1 text-right tabular-nums text-red-600">{{ d.faltantes ? crc(d.faltantes) : '—' }}</td>
            </tr>
            <tr v-if="!datos.dias.length"><td colspan="8" class="py-3 text-slate-500">No hay ingresos en este rango.</td></tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- Depósitos -->
    <template v-if="seccion === 'depositos' && datos">
      <div class="card !p-3"><p class="text-xs font-semibold uppercase text-slate-500">Total depositado</p><p class="mt-1 text-lg font-bold text-slate-900">{{ crc(datos.total) }}</p></div>
      <div class="card overflow-x-auto !p-3">
        <table class="w-full min-w-[36rem] text-sm">
          <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Fecha</th><th class="py-1 pr-2">Cuenta bancaria</th><th class="py-1 pr-2">Boleta o referencia</th><th class="py-1 pr-2 text-right">Monto</th></tr></thead>
          <tbody>
            <tr v-for="d in datos.depositos" :key="d.id" class="border-b border-slate-100">
              <td class="py-1 pr-2 whitespace-nowrap">{{ d.fecha }}</td>
              <td class="py-1 pr-2">{{ d.banco }}</td>
              <td class="py-1 pr-2">{{ d.referencia ?? '—' }}</td>
              <td class="py-1 pr-2 text-right tabular-nums font-semibold">{{ crc(d.monto) }}</td>
            </tr>
            <tr v-if="!datos.depositos.length"><td colspan="4" class="py-3 text-slate-500">No hay depósitos en este rango.</td></tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- Libro de la tienda -->
    <template v-if="seccion === 'libro' && datos">
      <div class="card overflow-x-auto !p-3">
        <p class="mb-2 text-sm font-semibold text-slate-900">Saldo de cada cuenta de la tienda en el rango</p>
        <table class="w-full min-w-[30rem] text-sm">
          <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Cuenta</th><th class="py-1 pr-2">Nombre</th><th class="py-1 text-right">Saldo (debe − haber)</th></tr></thead>
          <tbody>
            <tr v-for="s in datos.saldos" :key="s.cuenta" class="border-b border-slate-100"><td class="py-1 pr-2 font-mono text-xs">{{ s.cuenta }}</td><td class="py-1 pr-2">{{ s.nombre }}</td><td class="py-1 text-right tabular-nums">{{ crc(s.saldo) }}</td></tr>
            <tr v-if="!datos.saldos.length"><td colspan="3" class="py-3 text-slate-500">Sin movimientos en este rango.</td></tr>
          </tbody>
        </table>
      </div>
      <div class="card overflow-x-auto !p-3">
        <p class="mb-2 text-sm font-semibold text-slate-900">Asientos (los más recientes primero)</p>
        <div v-for="a in datos.asientos" :key="a.id" class="mb-3 border-b border-slate-100 pb-2 last:border-0">
          <p class="text-sm"><span class="font-semibold">{{ a.fecha }}</span> · {{ a.descripcion }} <span class="ml-1 rounded bg-slate-100 px-1.5 text-xs text-slate-600">{{ a.origen }}</span><span v-if="a.consolidado" class="ml-1 text-xs text-green-700">en el libro de la empresa</span></p>
          <table class="mt-1 w-full text-xs">
            <tbody>
              <tr v-for="(l, i) in a.lineas" :key="i"><td class="py-0.5 pr-2 font-mono">{{ l.cuenta }}</td><td class="py-0.5 pr-2">{{ l.nombre }}</td><td class="py-0.5 pr-2 text-slate-500">→ {{ l.cuentaEmpresa }}</td><td class="py-0.5 pr-2 text-right tabular-nums">{{ l.debe ? crc(l.debe) : '' }}</td><td class="py-0.5 text-right tabular-nums">{{ l.haber ? crc(l.haber) : '' }}</td></tr>
            </tbody>
          </table>
        </div>
        <p v-if="!datos.asientos.length" class="text-slate-500">Sin asientos en este rango.</p>
      </div>
    </template>

    <!-- Verificación -->
    <template v-if="seccion === 'consolidacion' && datos">
      <div class="card !p-3">
        <p class="text-sm font-semibold text-slate-900">Asientos de la tienda contra el libro de la empresa</p>
        <p class="mt-1 text-sm text-slate-600">Revisados: <b>{{ datos.revisados }}</b> · Correctos: <b class="text-green-700">{{ datos.correctos }}</b> · Con diferencia: <b :class="datos.conDiferencia.length ? 'text-red-600' : 'text-green-700'">{{ datos.conDiferencia.length }}</b></p>
        <p v-if="!datos.conDiferencia.length" class="mt-2 text-sm text-green-700">Todo cuadra: cada asiento de la tienda está en el libro de la empresa por el mismo monto.</p>
        <table v-else class="mt-2 w-full text-sm">
          <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Fecha</th><th class="py-1 pr-2">Descripción</th><th class="py-1 pr-2 text-right">Tienda</th><th class="py-1 text-right">Empresa</th></tr></thead>
          <tbody>
            <tr v-for="f in datos.conDiferencia" :key="f.id" class="border-b border-slate-100"><td class="py-1 pr-2">{{ f.fecha }}</td><td class="py-1 pr-2">{{ f.descripcion }}</td><td class="py-1 pr-2 text-right tabular-nums">{{ crc(f.tienda) }}</td><td class="py-1 text-right tabular-nums">{{ f.empresa === null ? 'Falta' : crc(f.empresa) }}</td></tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
