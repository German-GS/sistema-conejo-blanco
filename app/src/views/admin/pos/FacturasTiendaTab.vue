<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Cargando from '../../../components/Cargando.vue';
import { api, ApiError } from '../../../lib/api.js';
import { useAuthStore } from '../../../stores/auth.js';
import { descargarCsv } from '../../../lib/csv.js';
import { fechaHoyISO, formatearColones, formatearFechaHora } from '../../../lib/format.js';
import { textoCantidad, textoTotales, UNIDADES, nombreUnidad } from '../../../lib/unidades.js';

// Historial de las facturas de compra que se registraron en las cajas: qué llegó, a qué costo y qué precios se aplicaron.
defineProps({ ubicaciones: { type: Array, default: () => [] } });
const auth = useAuthStore();
const puedeCorregir = auth.tienePermiso('pos.gestionar');

const hoy = fechaHoyISO();
const aMs = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const hace = (dias) => new Date(aMs(hoy) - dias * 86_400_000).toISOString().slice(0, 10);
const desde = ref(hace(29));
const hasta = ref(hoy);
const tienda = ref('');
const texto = ref('');
const filas = ref([]);
const cargando = ref(true);
const error = ref('');
const abiertas = ref(new Set());
const foto = ref(null);

let temporizador = null;
let version = 0;
async function cargar() {
  const mia = ++version;
  cargando.value = true;
  error.value = '';
  try {
    const q = new URLSearchParams();
    if (desde.value) q.set('desde', desde.value);
    if (hasta.value) q.set('hasta', hasta.value);
    if (tienda.value) q.set('ubicacionId', tienda.value);
    if (texto.value.trim()) q.set('texto', texto.value.trim());
    const r = await api.get(`/pos/entradas-factura-historial?${q}`);
    if (mia === version) filas.value = r;
  } catch (err) {
    if (mia === version) error.value = err instanceof ApiError ? err.message : 'No se pudo cargar el historial.';
  } finally {
    if (mia === version) cargando.value = false;
  }
}
onMounted(cargar);
watch([desde, hasta, tienda], cargar);
watch(texto, () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(cargar, 400);
});
onBeforeUnmount(() => clearTimeout(temporizador));

const textoDe = (e) => textoTotales(e.lineas.map((l) => ({ unidad: l.unidad, cantidad: l.pares })));
const totalTexto = computed(() => textoTotales(filas.value.flatMap((e) => e.lineas.map((l) => ({ unidad: l.unidad, cantidad: l.pares })))));
const totalMonto = computed(() => filas.value.reduce((a, e) => a + e.monto, 0));
const etiqueta = (l) => `${l.codigo}${l.color && l.color !== 'Único' ? ` ${l.color}` : ''}`;
const dinero = (v) => (v === null || v === undefined ? '—' : formatearColones(v));
function alternar(id) {
  const n = new Set(abiertas.value);
  if (n.has(id)) n.delete(id);
  else n.add(id);
  abiertas.value = n;
}
// «antes → después» solo cuando algo cambió.
const cambio = (antes, despues) => (despues === null || despues === undefined ? null : `${dinero(antes)} → ${dinero(despues)}`);
const precios = (l) =>
  [['1 detalle', l.precio1Antes, l.precio1], ['2 promoción', l.precio2Antes, l.precio2], ['3 mayor', l.precio3Antes, l.precio3]]
    .filter(([, , despues]) => despues !== null && despues !== undefined)
    .map(([n, antes, despues]) => `Precio ${n}: ${cambio(antes, despues)}`);

async function verFoto(e) {
  foto.value = { cargando: true };
  try {
    foto.value = { foto: (await api.get(`/pos/entradas-factura-historial/${e.id}/foto`)).foto };
  } catch (err) {
    foto.value = null;
    error.value = err instanceof ApiError ? err.message : 'No se pudo abrir la foto.';
  }
}

// ---- Corregir una entrada ya guardada (solo administración): cantidad y costo de cada producto. Queda anotado el antes y el después.
const corr = ref(null);
const guardando = ref(false);
const errorCorr = ref('');
const redondear2 = (n) => Math.round(n * 100) / 100;

function corregir(e) {
  errorCorr.value = '';
  corr.value = {
    id: e.id,
    titulo: `${e.proveedor} · factura ${e.numeroFactura}`,
    tienda: e.tienda,
    monto: e.monto,
    motivo: '',
    filas: e.lineas.map((l) => ({
      varianteId: l.varianteId,
      nombre: etiqueta(l),
      descripcion: l.nombre,
      unidad: l.unidad,
      unidadNueva: l.unidad,
      paresAntes: l.pares,
      costoAntes: l.costo,
      totalLinea: redondear2(l.pares * (l.costo ?? 0)),
      cantidad: l.pares,
      costo: l.costo ?? '',
    })),
  };
}
// Al cambiar la cantidad, el costo por unidad se ajusta para que el total de la línea siga igual (así el total de la factura sigue cuadrando).
function alCantidad(f) {
  const n = Math.round(Number(f.cantidad));
  if (n >= 1 && f.totalLinea > 0) f.costo = redondear2(f.totalLinea / n);
}
const sumaCorr = computed(() => (corr.value ? redondear2(corr.value.filas.reduce((t, f) => t + (Math.round(Number(f.cantidad)) || 0) * (Number(f.costo) || 0), 0)) : 0));
const paresCorr = computed(() => (corr.value ? corr.value.filas.reduce((t, f) => t + (Math.round(Number(f.cantidad)) || 0), 0) : 0));
const cuadraCorr = computed(() => corr.value && Math.abs(sumaCorr.value - corr.value.monto) <= Math.max(1, paresCorr.value * 0.005) + 1e-9);
const hayCambiosCorr = computed(() => corr.value?.filas.some((f) => Math.round(Number(f.cantidad)) !== f.paresAntes || Math.abs((Number(f.costo) || 0) - (f.costoAntes ?? 0)) > 0.004 || f.unidadNueva !== f.unidad));
const cambioUnidad = computed(() => Boolean(corr.value?.filas.some((f) => f.unidadNueva !== f.unidad)));

async function guardarCorreccion() {
  const c = corr.value;
  errorCorr.value = '';
  if (!hayCambiosCorr.value) return void (errorCorr.value = 'No hay cambios que guardar.');
  if (!cuadraCorr.value) return void (errorCorr.value = `Los productos suman ${formatearColones(sumaCorr.value)} y la factura es de ${formatearColones(c.monto)} sin IVA. Ajuste los costos.`);
  if (c.motivo.trim().length < 5) return void (errorCorr.value = 'Escriba el motivo de la corrección.');
  guardando.value = true;
  try {
    const r = await api.patch(`/pos/entradas-factura-historial/${c.id}`, {
      lineas: c.filas.map((f) => ({ varianteId: f.varianteId, cantidad: Math.round(Number(f.cantidad)), costo: Number(f.costo), unidad: f.unidadNueva })),
      motivo: c.motivo.trim(),
    });
    corr.value = null;
    await cargar();
    if (r.avisos?.length) error.value = r.avisos.join(' ');
  } catch (err) {
    errorCorr.value = err instanceof ApiError ? err.message : 'No se pudo guardar la corrección.';
  } finally {
    guardando.value = false;
  }
}

function exportar() {
  const lineas = filas.value.flatMap((e) => e.lineas.map((l) => ({ e, l })));
  descargarCsv(`facturas-de-compra-${desde.value || 'inicio'}-a-${hasta.value || 'hoy'}`, [
    ['Registrada', ({ e }) => formatearFechaHora(e.creadoEn)],
    ['Fecha factura', ({ e }) => e.fecha],
    ['Tienda', ({ e }) => e.tienda],
    ['Proveedor', ({ e }) => e.proveedor],
    ['Factura', ({ e }) => e.numeroFactura],
    ['Monto factura', ({ e }) => e.monto],
    ['Registró', ({ e }) => e.usuario ?? ''],
    ['Producto', ({ l }) => etiqueta(l)],
    ['Descripción', ({ l }) => l.nombre ?? ''],
    ['Cantidad', ({ l }) => l.pares],
    ['Unidad', ({ l }) => l.unidad ?? 'par'],
    ['Existencia antes', ({ l }) => l.existenciaAntes],
    ['Costo de la factura', ({ l }) => l.costo],
    ['Costo tienda antes', ({ l }) => l.costoAntes],
    ['Costo tienda después', ({ l }) => l.costoDespues],
    ['Precio 1 antes', ({ l }) => l.precio1Antes],
    ['Precio 1 nuevo', ({ l }) => l.precio1],
    ['Precio 2 antes', ({ l }) => l.precio2Antes],
    ['Precio 2 nuevo', ({ l }) => l.precio2],
    ['Precio 3 antes', ({ l }) => l.precio3Antes],
    ['Precio 3 nuevo', ({ l }) => l.precio3],
  ], lineas);
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="card flex flex-wrap items-end gap-3">
      <div><label class="label">Registradas desde</label><input v-model="desde" type="date" class="input" /></div>
      <div><label class="label">Hasta</label><input v-model="hasta" type="date" class="input" /></div>
      <div>
        <label class="label">Tienda</label>
        <select v-model="tienda" class="input"><option value="">Todas</option><option v-for="u in ubicaciones" :key="u.id" :value="u.id">{{ u.nombre }}</option></select>
      </div>
      <div class="min-w-[14rem] flex-1"><label class="label">Buscar</label><input v-model="texto" type="search" class="input" placeholder="Proveedor, número de factura, código o color" /></div>
      <button type="button" class="btn-secondary" :disabled="!filas.length" @click="exportar">Descargar CSV</button>
    </div>

    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-if="cargando" texto="Cargando…" compacto />
    <p v-else-if="!filas.length" class="text-sm text-slate-500">No hay facturas registradas con esos filtros.</p>
    <template v-else>
      <p class="text-sm text-slate-600">{{ filas.length }} factura(s) · {{ totalTexto }} · {{ formatearColones(totalMonto) }}<span v-if="filas.length >= 300"> · se muestran las 300 más recientes: acote las fechas para ver el resto</span></p>
      <div class="flex flex-col gap-2">
        <div v-for="e in filas" :key="e.id" class="rounded-lg border border-slate-200 bg-white">
          <button type="button" class="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50" @click="alternar(e.id)">
            <span class="text-sm">
              <b>{{ e.proveedor }}</b> · factura <b>{{ e.numeroFactura }}</b>
              <span v-if="e.prueba" class="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">Prueba</span>
              <span v-if="e.corregidaEn" class="ml-1 rounded bg-blue-100 px-1.5 py-0.5 text-xs font-bold text-blue-800">Corregida</span>
              <span class="block text-xs text-slate-500">{{ e.tienda }} · registrada {{ formatearFechaHora(e.creadoEn) }} por {{ e.usuario ?? '—' }} · fecha de la factura {{ e.fecha }}</span>
            </span>
            <span class="text-right text-sm font-semibold tabular-nums">{{ textoDe(e) }} · {{ formatearColones(e.monto) }} sin IVA<span class="ml-2 text-xs text-blue-700">{{ abiertas.has(e.id) ? 'Ocultar' : 'Ver productos' }}</span></span>
          </button>
          <div v-if="abiertas.has(e.id)" class="border-t border-slate-100 px-3 py-2">
            <p v-if="e.nota" class="mb-2 text-sm text-slate-600">Nota: {{ e.nota }}</p>
            <p v-if="e.corregidaEn" class="mb-2 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900"><b>Corregida el {{ formatearFechaHora(e.corregidaEn) }}.</b> Motivo: {{ e.correccionMotivo }}</p>
            <div class="tabla-fija rounded-lg border border-slate-200">
              <table class="min-w-full text-sm">
                <thead class="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <tr><th class="px-3 py-2">Producto</th><th class="px-3 py-2 text-right">Cantidad</th><th class="px-3 py-2 text-right">Existencia antes</th><th class="px-3 py-2 text-right">Costo factura</th><th class="px-3 py-2">Costo de la tienda</th><th class="px-3 py-2">Precios cambiados</th></tr>
                </thead>
                <tbody>
                  <tr v-for="l in e.lineas" :key="l.varianteId" class="border-t border-slate-100 align-top">
                    <td class="px-3 py-2 font-semibold">{{ etiqueta(l) }}<span class="block text-xs font-normal text-slate-500">{{ l.nombre }}</span></td>
                    <td class="px-3 py-2 text-right font-semibold tabular-nums">{{ textoCantidad(l.pares, l.unidad) }}<span v-if="l.paresOriginal !== null && l.paresOriginal !== undefined && l.paresOriginal !== l.pares" class="block text-xs font-normal text-slate-500">antes: {{ l.paresOriginal }}</span></td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ l.existenciaAntes ?? '—' }}</td>
                    <td class="px-3 py-2 text-right tabular-nums">{{ dinero(l.costo) }}<span v-if="l.costoOriginal !== null && l.costoOriginal !== undefined && l.costoOriginal !== l.costo" class="block text-xs text-slate-500">antes: {{ dinero(l.costoOriginal) }}</span></td>
                    <td class="px-3 py-2 tabular-nums">{{ cambio(l.costoAntes, l.costoDespues) ?? 'Sin cambio' }}</td>
                    <td class="px-3 py-2"><template v-if="precios(l).length"><span v-for="p in precios(l)" :key="p" class="block tabular-nums">{{ p }}</span></template><span v-else class="text-slate-500">Sin cambio</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-3">
              <button v-if="e.tieneFoto" type="button" class="text-sm font-bold text-blue-700 underline" @click="verFoto(e)">Ver foto de la factura</button>
              <p v-else class="text-xs text-slate-500">Sin foto de la factura.</p>
              <button v-if="puedeCorregir && !e.prueba" type="button" class="btn-secondary !px-3 !py-1 !text-sm" @click="corregir(e)">Corregir cantidades, costos y unidad</button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <div v-if="foto" class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" @click="foto = null">
      <p v-if="foto.cargando" class="text-lg font-bold text-white">Cargando…</p>
      <img v-else-if="foto.foto" :src="foto.foto" alt="Foto de la factura" class="max-h-full max-w-full rounded-xl" />
      <p v-else class="text-lg font-bold text-white">Esta factura no tiene foto.</p>
    </div>
    <div v-if="corr" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3" @click.self="corr = null">
      <form class="max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5" @submit.prevent="guardarCorreccion">
        <p class="text-lg font-bold text-slate-900">Corregir entrada — {{ corr.titulo }}</p>
        <p class="text-sm text-slate-500">{{ corr.tienda }}. Total de la factura sin IVA: <b>{{ formatearColones(corr.monto) }}</b>. Al guardar se ajusta el inventario de la tienda (queda un movimiento en el kardex), se recalcula el costo promedio y se anota el antes y el después.</p>
        <div class="mt-3 flex flex-col gap-3">
          <div v-for="f in corr.filas" :key="f.varianteId" class="rounded-lg border border-slate-200 p-3">
            <p class="font-bold">{{ f.nombre }}<span class="block text-xs font-normal text-slate-500">{{ f.descripcion }} · antes: {{ textoCantidad(f.paresAntes, f.unidad) }} a {{ dinero(f.costoAntes) }}</span></p>
            <div class="mt-2 flex flex-wrap items-end gap-3">
              <label class="flex flex-col text-xs font-semibold text-slate-600">Unidad de venta
                <select v-model="f.unidadNueva" class="input w-36 text-lg font-bold"><option v-for="u in UNIDADES" :key="u.valor" :value="u.valor">{{ u.etiqueta }}</option></select>
              </label>
              <label class="flex flex-col text-xs font-semibold text-slate-600">Cantidad ({{ nombreUnidad(f.unidadNueva) }})
                <input v-model="f.cantidad" type="number" min="1" step="1" class="input w-32 text-right text-lg font-bold" @input="alCantidad(f)" />
              </label>
              <label class="flex flex-col text-xs font-semibold text-slate-600">Costo por unidad sin IVA ₡
                <input v-model="f.costo" type="number" min="0.01" step="0.01" class="input w-40 text-right text-lg font-bold" />
              </label>
              <p class="pb-2 text-sm text-slate-600">Total de la línea: <b>{{ formatearColones((Math.round(Number(f.cantidad)) || 0) * (Number(f.costo) || 0)) }}</b></p>
            </div>
          </div>
        </div>
        <p v-if="cambioUnidad" class="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          La unidad de venta es del <b>producto</b> y vale para todas las tiendas. Cambiarla <b>no convierte</b> existencias ni precios: si pasa de docena a par, anote aquí la cantidad en pares y revise después el precio de venta en «Productos de tienda».
        </p>
        <p class="mt-3 text-sm font-semibold" :class="cuadraCorr ? 'text-green-700' : 'text-red-600'">Los productos suman {{ formatearColones(sumaCorr) }} · {{ cuadraCorr ? 'cuadra con la factura' : 'no cuadra con la factura' }}</p>
        <div class="mt-3"><label class="label">Motivo de la corrección (obligatorio)</label><input v-model="corr.motivo" class="input" maxlength="200" placeholder="Ej.: el papel dice 12 cajas de 3 y se anotaron 60" /></div>
        <p v-if="errorCorr" class="mt-2 text-sm font-medium text-red-600">{{ errorCorr }}</p>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="btn-secondary" :disabled="guardando" @click="corr = null">Cancelar</button>
          <button type="submit" class="btn-primary" :disabled="guardando || !hayCambiosCorr">{{ guardando ? 'Guardando…' : 'Guardar corrección' }}</button>
        </div>
      </form>
    </div>
  </div>
</template>
