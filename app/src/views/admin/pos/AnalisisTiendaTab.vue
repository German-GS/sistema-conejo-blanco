<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import Cargando from '../../../components/Cargando.vue';
import BarrasHorizontales from '../../../components/BarrasHorizontales.vue';
import BarrasPeriodo from '../../../components/BarrasPeriodo.vue';
import { api, ApiError } from '../../../lib/api.js';
import { descargarCsv } from '../../../lib/csv.js';
import { fechaHoyISO, formatearFecha } from '../../../lib/format.js';

// Análisis de ventas de las tiendas para la oficina: qué se vende más, qué mueve más pares, cuándo y quién vende.
// Solo mira lo cobrado en caja (sin tiquetes anulados ni de prueba). No existe en la caja (POS).
defineProps({ ubicaciones: { type: Array, default: () => [] } });

// ---- Filtros
const MS_DIA = 86_400_000;
const hoy = fechaHoyISO();
const aMs = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const aIso = (ms) => new Date(ms).toISOString().slice(0, 10);
const sumarDias = (iso, n) => aIso(aMs(iso) + n * MS_DIA);
const primeroDelMes = (iso) => `${iso.slice(0, 8)}01`;
const mesAnterior = () => {
  const y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7));
  return [aIso(Date.UTC(y, m - 2, 1)), aIso(Date.UTC(y, m - 1, 0))];
};
const PRESETS = [
  ['Hoy', () => [hoy, hoy]],
  ['7 días', () => [sumarDias(hoy, -6), hoy]],
  ['30 días', () => [sumarDias(hoy, -29), hoy]],
  ['Este mes', () => [primeroDelMes(hoy), hoy]],
  ['Mes anterior', mesAnterior],
  ['3 meses', () => [aIso(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 3, 1)), hoy]],
  ['Este año', () => [`${hoy.slice(0, 4)}-01-01`, hoy]],
  ['Todo', () => ['', '']],
];
const desde = ref(sumarDias(hoy, -29));
const hasta = ref(hoy);
const presetActivo = ref('30 días');
const tienda = ref('');
const producto = ref('');
const lista = ref('');
const agrupar = ref('');
function aplicarPreset(nombre, f) {
  [desde.value, hasta.value] = f();
  presetActivo.value = nombre;
}
const cambioManual = () => (presetActivo.value = '');

// ---- Carga
const datos = ref(null);
const cargando = ref(true);
const error = ref('');
let ticket = 0;
async function cargar() {
  const mio = ++ticket;
  cargando.value = true;
  error.value = '';
  try {
    const q = new URLSearchParams();
    if (desde.value) q.set('desde', desde.value);
    if (hasta.value) q.set('hasta', hasta.value);
    if (tienda.value) q.set('ubicacionId', tienda.value);
    if (producto.value.trim()) q.set('producto', producto.value.trim());
    if (lista.value) q.set('lista', lista.value);
    if (agrupar.value) q.set('agrupar', agrupar.value);
    const r = await api.get(`/pos/analisis?${q}`);
    if (mio === ticket) datos.value = r;
  } catch (err) {
    if (mio === ticket) error.value = err instanceof ApiError ? err.message : 'No se pudo cargar el análisis.';
  } finally {
    if (mio === ticket) cargando.value = false;
  }
}
let espera = null;
watch([desde, hasta, tienda, lista, agrupar], cargar);
watch(producto, () => {
  clearTimeout(espera);
  espera = setTimeout(cargar, 450);
});
onMounted(cargar);
onBeforeUnmount(() => clearTimeout(espera));

// ---- Formatos
const crc = (v) => new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(v ?? 0);
const num = (v) => new Intl.NumberFormat('es-CR', { maximumFractionDigits: 1 }).format(v ?? 0);
const pct = (v) => `${num(v)} %`;
const LISTA = { detalle: 'Precio normal', promo: 'Promoción', mayorista: 'Mayorista' };
const MEDIO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', sinpe: 'SINPE', transferencia: 'Transferencia', nota_credito: 'Nota de crédito' };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const etiquetaPeriodo = (p) => {
  const agr = datos.value?.filtros.agrupar;
  if (agr === 'mes') return `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(2, 4)}`;
  return `${p.slice(8, 10)}/${p.slice(5, 7)}`;
};

// ---- Resumen con comparación
const r = computed(() => datos.value?.resumen);
function cambio(actual, anterior) {
  if (!anterior || anterior <= 0) return null;
  const p = ((actual - anterior) / anterior) * 100;
  return { texto: `${p >= 0 ? '▲' : '▼'} ${num(Math.abs(p))} %`, clase: p > 0.05 ? 'text-emerald-600' : p < -0.05 ? 'text-red-600' : 'text-slate-500' };
}
const tarjetas = computed(() => {
  if (!r.value) return [];
  const a = r.value.anterior;
  const t = (titulo, valor, clave, formato, ayuda) => ({ titulo, valor: formato(valor), cambio: a ? cambio(valor, a[clave]) : null, ayuda });
  return [
    t('Ventas', r.value.ventas, 'ventas', crc, 'Suma de lo cobrado por los productos (sin anulados ni pruebas).'),
    t('Unidades vendidas', r.value.pares, 'pares', num, 'Volumen: cantidad de unidades (pares, piezas, juegos…).'),
    t('Tiquetes', r.value.tiquetes, 'tiquetes', num, 'Cantidad de ventas (clientes atendidos).'),
    t('Ticket promedio', r.value.ticketPromedio, 'ticketPromedio', crc, 'Ventas ÷ tiquetes.'),
    t('Unidades por tiquete', r.value.paresPorTiquete, 'paresPorTiquete', num, 'Cuántas unidades lleva cada cliente en promedio.'),
    t('Precio promedio por unidad', r.value.precioPromedioPar, 'precioPromedioPar', crc, 'Ventas ÷ unidades.'),
    t('Utilidad bruta', r.value.utilidadBruta, 'utilidadBruta', crc, `Ventas − costo de lo vendido. Margen ${pct(r.value.margen)}.`),
  ];
});

// ---- Ranking de productos
const MEDIDAS = {
  ventas: { nombre: 'Más vendidos (monto)', corto: 'Ventas', formato: crc, color: '#6366f1' },
  pares: { nombre: 'Mayor volumen (unidades)', corto: 'Unidades', formato: num, color: '#0d9488' },
  tiquetes: { nombre: 'Más tiquetes (más clientes lo compran)', corto: 'Tiquetes', formato: num, color: '#7c3aed' },
  utilidadBruta: { nombre: 'Mayor utilidad', corto: 'Utilidad', formato: crc, color: '#16a34a' },
  margen: { nombre: 'Mejor margen', corto: 'Margen', formato: pct, color: '#d97706' },
};
const medida = ref('ventas');
const sentido = ref('mayores');
const nivel = ref('producto');
const top = ref(15);
const filasRanking = computed(() => {
  const base = (nivel.value === 'color' ? datos.value?.colores : datos.value?.productos) ?? [];
  const k = medida.value;
  const signo = sentido.value === 'mayores' ? -1 : 1;
  return [...base].sort((x, y) => signo * (x[k] - y[k]) || y.ventas - x.ventas);
});
const visibles = computed(() => filasRanking.value.slice(0, top.value));
const nombreFila = (f) => `${f.codigo} · ${f.nombre}${f.color ? ` · ${f.color}` : ''}`;
const barras = computed(() => visibles.value.map((f) => ({ etiqueta: nombreFila(f), valor: f[medida.value], extra: `${num(f.pares)} unidades · ${crc(f.ventas)}` })));
const totalVentas = computed(() => r.value?.ventas || 0);
const participacion = (f) => (totalVentas.value > 0 ? (f.ventas / totalVentas.value) * 100 : 0);

function exportar() {
  const conColor = nivel.value === 'color';
  const columnas = [
    ['Código', (f) => f.codigo],
    ['Producto', (f) => f.nombre],
    ...(conColor ? [['Color', (f) => f.color]] : []),
    ['Unidades', (f) => f.pares],
    ['Tiquetes', (f) => f.tiquetes],
    ['Ventas', (f) => f.ventas],
    ['% de las ventas', (f) => Math.round(participacion(f) * 10) / 10],
    ['Costo', (f) => f.costo],
    ['Utilidad bruta', (f) => f.utilidadBruta],
    ['Margen %', (f) => f.margen],
    ...(conColor ? [] : [['Última venta', (f) => f.ultimaVenta]]),
  ];
  descargarCsv(`analisis-tienda-${conColor ? 'producto-color' : 'producto'}-${desde.value || 'inicio'}-a-${hasta.value || 'hoy'}`, columnas, filasRanking.value);
}

// ---- Gráficos por tiempo (una sola medida para los tres)
const METRICAS_TIEMPO = [['ventas', 'Ventas (₡)'], ['pares', 'Unidades'], ['tiquetes', 'Tiquetes']];
const metricaTiempo = ref('ventas');
const formatoTiempo = computed(() => (metricaTiempo.value === 'ventas' ? crc : num));
const colorTiempo = computed(() => ({ ventas: '#6366f1', pares: '#0d9488', tiquetes: '#7c3aed' })[metricaTiempo.value]);
const periodosTendencia = computed(() => (datos.value?.tendencia ?? []).map((t) => ({ etiqueta: etiquetaPeriodo(t.periodo), a: t[metricaTiempo.value] })));
const periodosHora = computed(() => {
  const horas = datos.value?.porHora ?? [];
  const con = horas.filter((h) => h.tiquetes > 0).map((h) => h.clave);
  if (!con.length) return [];
  const [min, max] = [Math.min(...con), Math.max(...con)];
  return horas.filter((h) => h.clave >= Math.min(min, 8) && h.clave <= Math.max(max, 18)).map((h) => ({ etiqueta: `${h.clave}h`, a: h[metricaTiempo.value] }));
});
const periodosDia = computed(() => (datos.value?.porDiaSemana ?? []).map((d) => ({ etiqueta: DIAS[d.clave - 1], a: d[metricaTiempo.value] })));
const hayVentas = computed(() => (r.value?.tiquetes ?? 0) > 0);
const mejorHora = computed(() => {
  const h = [...(datos.value?.porHora ?? [])].sort((a, b) => b.tiquetes - a.tiquetes)[0];
  return h && h.tiquetes > 0 ? `${h.clave}:00 a ${h.clave + 1}:00` : '';
});
const mejorDia = computed(() => {
  const d = [...(datos.value?.porDiaSemana ?? [])].sort((a, b) => b.ventas - a.ventas)[0];
  return d && d.ventas > 0 ? ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'][d.clave - 1] : '';
});

// ---- Desgloses
const filasVenta = (lista, etiqueta = (x) => x.etiqueta) => (lista ?? []).map((x) => ({ etiqueta: etiqueta(x), valor: x.ventas, extra: `${num(x.pares ?? 0)} unidades · ${x.tiquetes} tiquetes` }));
const porTienda = computed(() => filasVenta(datos.value?.porTienda));
const porCajero = computed(() => filasVenta(datos.value?.porCajero));
const porLista = computed(() => filasVenta(datos.value?.porLista, (x) => LISTA[x.etiqueta] ?? x.etiqueta));
const porMedio = computed(() => (datos.value?.porMedio ?? []).map((x) => ({ etiqueta: MEDIO[x.etiqueta] ?? x.etiqueta, valor: x.ventas, extra: `${x.tiquetes} tiquetes` })));

// ---- Sin movimiento
const verTodos = ref(false);
const sinMov = computed(() => datos.value?.sinMovimiento ?? []);
const sinMovVisibles = computed(() => (verTodos.value ? sinMov.value : sinMov.value.slice(0, 15)));
const paresParados = computed(() => sinMov.value.reduce((a, x) => a + x.existencia, 0));
const rangoTexto = computed(() => (desde.value || hasta.value ? `${desde.value ? formatearFecha(desde.value) : 'el inicio'} al ${hasta.value ? formatearFecha(hasta.value) : 'hoy'}` : 'todo el tiempo'));
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Filtros -->
    <div class="card flex flex-col gap-3">
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex flex-col text-xs font-semibold text-slate-500">Desde<input v-model="desde" type="date" class="input mt-1" @input="cambioManual" /></label>
        <label class="flex flex-col text-xs font-semibold text-slate-500">Hasta<input v-model="hasta" type="date" class="input mt-1" @input="cambioManual" /></label>
        <label class="flex flex-col text-xs font-semibold text-slate-500">Tienda
          <select v-model="tienda" class="input mt-1"><option value="">Todas</option><option v-for="u in ubicaciones" :key="u.id" :value="u.id">{{ u.nombre }}</option></select>
        </label>
        <label class="flex flex-col text-xs font-semibold text-slate-500">Producto (código o nombre)
          <input v-model="producto" type="search" class="input mt-1 !w-56" placeholder="Ej.: KW034" />
        </label>
        <label class="flex flex-col text-xs font-semibold text-slate-500">Precio con que se vendió
          <select v-model="lista" class="input mt-1"><option value="">Todos</option><option value="detalle">Precio normal</option><option value="promo">Promoción</option><option value="mayorista">Mayorista</option></select>
        </label>
        <label class="flex flex-col text-xs font-semibold text-slate-500">Gráficos por
          <select v-model="agrupar" class="input mt-1"><option value="">Automático</option><option value="dia">Día</option><option value="semana">Semana</option><option value="mes">Mes</option></select>
        </label>
      </div>
      <div class="flex flex-wrap gap-2">
        <button v-for="p in PRESETS" :key="p[0]" type="button" class="rounded-lg border px-3 py-1 text-xs font-semibold" :class="presetActivo === p[0] ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'" @click="aplicarPreset(p[0], p[1])">{{ p[0] }}</button>
      </div>
    </div>

    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <Cargando v-if="cargando && !datos" texto="Calculando el análisis…" compacto />

    <template v-if="datos">
      <p v-if="cargando" class="text-xs text-slate-500">Actualizando…</p>
      <p v-if="!hayVentas" class="card text-sm text-slate-600">No hay ventas con estos filtros ({{ rangoTexto }}). Pruebe con otro período o quite el filtro de producto.</p>

      <template v-if="hayVentas">
        <!-- Indicadores -->
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          <div v-for="t in tarjetas" :key="t.titulo" class="card !p-3" :title="t.ayuda">
            <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ t.titulo }}</p>
            <p class="mt-1 text-lg font-bold tabular-nums text-slate-900">{{ t.valor }}</p>
            <p v-if="t.cambio" class="text-xs font-semibold tabular-nums" :class="t.cambio.clase">{{ t.cambio.texto }} <span class="font-normal text-slate-500">vs. período anterior</span></p>
          </div>
        </div>
        <p class="-mt-2 text-xs text-slate-500">
          Período: {{ rangoTexto }}<template v-if="r.rangoAnterior"> · se compara con {{ formatearFecha(r.rangoAnterior[0]) }} al {{ formatearFecha(r.rangoAnterior[1]) }}</template>.
          <template v-if="r.devoluciones && r.devoluciones.notas"> Notas de crédito en el período: {{ r.devoluciones.notas }} ({{ r.devoluciones.pares }} unidades, {{ crc(r.devoluciones.monto) }}); no se restan de las ventas de arriba.</template>
          <template v-if="r.lineasSinCosto"> {{ r.lineasSinCosto }} líneas vendidas no tienen costo guardado y cuentan con costo ₡0 (la utilidad de esas queda alta).</template>
        </p>

        <!-- Ranking de productos -->
        <section class="card flex flex-col gap-3">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p class="text-base font-semibold text-slate-900">Ranking de productos</p>
              <p class="text-sm text-slate-500">Escoja qué medir: lo que más dinero deja, lo que más unidades mueve, lo que más ganancia da o lo que menos se vende.</p>
            </div>
            <button type="button" class="btn-secondary" @click="exportar">Descargar CSV</button>
          </div>
          <div class="flex flex-wrap items-end gap-3">
            <label class="flex flex-col text-xs font-semibold text-slate-500">Medir por
              <select v-model="medida" class="input mt-1"><option v-for="(m, k) in MEDIDAS" :key="k" :value="k">{{ m.nombre }}</option></select>
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-500">Mostrar
              <select v-model="sentido" class="input mt-1"><option value="mayores">Los de más arriba</option><option value="menores">Los de más abajo</option></select>
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-500">Detalle
              <select v-model="nivel" class="input mt-1"><option value="producto">Por producto</option><option value="color">Por producto y color</option></select>
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-500">Cuántos
              <select v-model.number="top" class="input mt-1"><option :value="10">10</option><option :value="15">15</option><option :value="30">30</option><option :value="50">50</option><option :value="1000">Todos</option></select>
            </label>
          </div>
          <BarrasHorizontales :filas="barras" :formato="MEDIDAS[medida].formato" :color="MEDIDAS[medida].color" />
          <div class="tabla-fija rounded-lg border border-slate-200">
            <table class="min-w-full text-sm">
              <thead class="whitespace-nowrap bg-slate-50 text-left text-xs font-semibold text-slate-600">
                <tr>
                  <th class="px-3 py-2">#</th><th class="px-3 py-2">Código</th><th class="px-3 py-2">Producto</th><th v-if="nivel === 'color'" class="px-3 py-2">Color</th>
                  <th class="px-3 py-2 text-right">Unidades</th><th class="px-3 py-2 text-right">Tiquetes</th><th class="px-3 py-2 text-right">Ventas</th><th class="px-3 py-2 text-right">% del total</th>
                  <th class="px-3 py-2 text-right">Utilidad</th><th class="px-3 py-2 text-right">Margen</th><th v-if="nivel === 'producto'" class="px-3 py-2">Última venta</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(f, i) in visibles" :key="f.codigo + (f.color ?? '')" class="border-t border-slate-100">
                  <td class="px-3 py-1.5 text-slate-500">{{ i + 1 }}</td>
                  <td class="px-3 py-1.5 font-semibold">{{ f.codigo }}</td>
                  <td class="px-3 py-1.5">{{ f.nombre }}</td>
                  <td v-if="nivel === 'color'" class="px-3 py-1.5">{{ f.color }}</td>
                  <td class="px-3 py-1.5 text-right tabular-nums" :class="medida === 'pares' ? 'font-bold' : ''">{{ num(f.pares) }}</td>
                  <td class="px-3 py-1.5 text-right tabular-nums" :class="medida === 'tiquetes' ? 'font-bold' : ''">{{ num(f.tiquetes) }}</td>
                  <td class="px-3 py-1.5 text-right tabular-nums" :class="medida === 'ventas' ? 'font-bold' : ''">{{ crc(f.ventas) }}</td>
                  <td class="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-slate-600">{{ pct(participacion(f)) }}</td>
                  <td class="px-3 py-1.5 text-right tabular-nums" :class="medida === 'utilidadBruta' ? 'font-bold' : ''">{{ crc(f.utilidadBruta) }}</td>
                  <td class="px-3 py-1.5 text-right tabular-nums" :class="medida === 'margen' ? 'font-bold' : ''">{{ pct(f.margen) }}</td>
                  <td v-if="nivel === 'producto'" class="px-3 py-1.5 text-slate-600">{{ f.ultimaVenta ? formatearFecha(f.ultimaVenta) : '' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="filasRanking.length > visibles.length" class="text-xs text-slate-500">Se muestran {{ visibles.length }} de {{ filasRanking.length }}. Cambie «Cuántos» o descargue el CSV para verlos todos.</p>
        </section>

        <!-- Tiempo -->
        <section class="card flex flex-col gap-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-base font-semibold text-slate-900">Cuándo se vende</p>
              <p class="text-sm text-slate-500"><template v-if="mejorHora">La hora con más tiquetes es de {{ mejorHora }}. </template><template v-if="mejorDia">El día con más ventas es el {{ mejorDia }}.</template></p>
            </div>
            <div class="flex gap-1">
              <button v-for="m in METRICAS_TIEMPO" :key="m[0]" type="button" class="rounded-lg border px-3 py-1 text-xs font-semibold" :class="metricaTiempo === m[0] ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'" @click="metricaTiempo = m[0]">{{ m[1] }}</button>
            </div>
          </div>
          <div>
            <p class="mb-1 text-sm font-semibold text-slate-700">Evolución por {{ { dia: 'día', semana: 'semana', mes: 'mes' }[datos.filtros.agrupar] }}</p>
            <BarrasPeriodo :periodos="periodosTendencia" :nombres="[METRICAS_TIEMPO.find((m) => m[0] === metricaTiempo)[1]]" :colores="[colorTiempo]" :formato="formatoTiempo" />
          </div>
          <div class="grid gap-4 lg:grid-cols-2">
            <div>
              <p class="mb-1 text-sm font-semibold text-slate-700">Por hora del día</p>
              <BarrasPeriodo :periodos="periodosHora" :nombres="[METRICAS_TIEMPO.find((m) => m[0] === metricaTiempo)[1]]" :colores="[colorTiempo]" :formato="formatoTiempo" />
            </div>
            <div>
              <p class="mb-1 text-sm font-semibold text-slate-700">Por día de la semana</p>
              <BarrasPeriodo :periodos="periodosDia" :nombres="[METRICAS_TIEMPO.find((m) => m[0] === metricaTiempo)[1]]" :colores="[colorTiempo]" :formato="formatoTiempo" />
            </div>
          </div>
        </section>

        <!-- Desgloses -->
        <section class="grid gap-4 lg:grid-cols-2">
          <div v-if="porTienda.length > 1" class="card flex flex-col gap-2"><p class="text-base font-semibold text-slate-900">Ventas por tienda</p><BarrasHorizontales :filas="porTienda" :formato="crc" /></div>
          <div class="card flex flex-col gap-2"><p class="text-base font-semibold text-slate-900">Ventas por cajero</p><BarrasHorizontales :filas="porCajero" :formato="crc" color="#0d9488" /></div>
          <div class="card flex flex-col gap-2"><p class="text-base font-semibold text-slate-900">Precio con que se vendió</p><BarrasHorizontales :filas="porLista" :formato="crc" color="#d97706" /><p class="text-xs text-slate-500">Normal, promoción por pares o mayorista.</p></div>
          <div class="card flex flex-col gap-2"><p class="text-base font-semibold text-slate-900">Formas de pago</p><BarrasHorizontales :filas="porMedio" :formato="crc" color="#7c3aed" /><p class="text-xs text-slate-500">Monto de los tiquetes que entran en el filtro, según cómo pagó el cliente.</p></div>
        </section>
      </template>

      <!-- Sin movimiento (se muestra aunque no haya ventas en el filtro) -->
      <section class="card flex flex-col gap-2">
        <div>
          <p class="text-base font-semibold text-slate-900">Mercadería de tienda sin ventas en el período</p>
          <p class="mt-1 inline-block rounded bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Solo inventario de las tiendas. No incluye la bodega ni la fábrica.</p>
          <p class="mt-1 text-sm text-slate-500">Productos que están en una tienda y que en esa tienda no se vendieron del {{ rangoTexto }}. Sirven para decidir rebajas, traslados o qué no volver a enviar.<template v-if="sinMov.length"> En total hay {{ num(paresParados) }} pares quietos en tiendas ({{ sinMov.length }}{{ sinMov.length >= 300 ? ' o más' : '' }} renglones).</template> Este cuadro solo respeta el filtro de tienda.</p>
        </div>
        <p v-if="!sinMov.length" class="text-sm text-slate-500">Todo lo que hay en las tiendas tuvo ventas en este período.</p>
        <div v-else class="tabla-fija rounded-lg border border-slate-200">
          <table class="min-w-full text-sm">
            <thead class="whitespace-nowrap bg-slate-50 text-left text-xs font-semibold text-slate-600"><tr><th class="px-3 py-2">Tienda</th><th class="px-3 py-2">Código</th><th class="px-3 py-2">Producto</th><th class="px-3 py-2 text-right">Pares en la tienda</th><th class="px-3 py-2">Última venta en la tienda</th></tr></thead>
            <tbody>
              <tr v-for="x in sinMovVisibles" :key="x.codigo + x.tienda" class="border-t border-slate-100">
                <td class="px-3 py-1.5">{{ x.tienda }}</td><td class="px-3 py-1.5 font-semibold">{{ x.codigo }}</td><td class="px-3 py-1.5">{{ x.nombre }}</td>
                <td class="px-3 py-1.5 text-right tabular-nums">{{ num(x.existencia) }}</td>
                <td class="px-3 py-1.5 text-slate-600">{{ x.ultimaVenta ? formatearFecha(x.ultimaVenta) : 'Nunca se ha vendido ahí' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="sinMov.length > 15" type="button" class="btn-secondary self-start" @click="verTodos = !verTodos">{{ verTodos ? 'Ver menos' : `Ver los ${sinMov.length}` }}</button>
      </section>
    </template>
  </div>
</template>
