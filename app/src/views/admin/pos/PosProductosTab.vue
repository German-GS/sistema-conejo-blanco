<script setup>
import { exito } from '../../../lib/avisos.js';
import Cargando from '../../../components/Cargando.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { api, ApiError } from '../../../lib/api.js';
import { formatearColones } from '../../../lib/format.js';
import { UNIDADES, nombreUnidad, unidadValida } from '../../../lib/unidades.js';

const props = defineProps({ ubicaciones: { type: Array, default: () => [] } });
const tienda = ref('');
const filas = ref([]);
const buscar = ref('');
const soloSinPrecio = ref(false);
const cargando = ref(false);
const guardando = ref(false);
const error = ref('');
const aviso = ref('');
const factor = ref('');
const filtroUnidad = ref('');
const unidadMasiva = ref('pieza');

watch(
  () => props.ubicaciones,
  (u) => {
    if (!tienda.value && u.length) tienda.value = u[0].id;
  },
  { immediate: true },
);

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function cargar() {
  if (!tienda.value) return;
  cargando.value = true;
  error.value = '';
  try {
    const [productos, stock] = await Promise.all([api.get('/catalogo/productos'), api.get(`/inventario/stock?ubicacionId=${tienda.value}`)]);
    const porVariante = new Map(stock.map((s) => [s.varianteId, s]));
    filas.value = productos
      .filter((p) => p.activo)
      .flatMap((p) =>
        (p.variantes ?? [])
          .filter((v) => v.activo)
          .map((v) => {
            const s = porVariante.get(v.id);
            return {
              varianteId: v.id,
              codigo: p.codigo,
              nombre: p.nombre,
              color: v.color,
              unidad: unidadValida(v.unidadVenta),
              precioPorPar: v.precioPorPar,
              costo: v.costo,
              precioTienda: v.precioTienda ?? '',
              precio2: v.precioTienda2 ?? '',
              precio3: v.precioTienda3 ?? '',
              aplicaPromo: !!v.aplicaPromo,
              promoMinimo: Number(v.promoMinimo ?? 3),
              aplicaMayorista: !!v.aplicaMayorista,
              rebajoMaxPct: Number(v.rebajoMaxPct ?? 0),
              codigoBarras: v.codigoBarras ?? '',
              stock: s?.cantidad ?? 0,
              minimo: s?.stockMinimo ?? 0,
              orig: { promoMinimo: Number(v.promoMinimo ?? 3), unidad: unidadValida(v.unidadVenta), precioTienda: v.precioTienda ?? '', precio2: v.precioTienda2 ?? '', precio3: v.precioTienda3 ?? '', aplicaPromo: !!v.aplicaPromo, aplicaMayorista: !!v.aplicaMayorista, codigoBarras: v.codigoBarras ?? '', minimo: s?.stockMinimo ?? 0, rebajoMaxPct: Number(v.rebajoMaxPct ?? 0) },
            };
          }),
      )
      .sort((a, b) => a.codigo.localeCompare(b.codigo) || a.color.localeCompare(b.color));
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo cargar el catálogo.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch(tienda, cargar);

// Subir o bajar la existencia de un producto de la tienda desde aquí. Siempre con motivo; queda en el kardex, en la bitácora y en
// Actividad de la tienda (marcado como «Inventario ajustado desde el Panel»). No genera asientos ni toca el cierre de caja.
const MOTIVOS = ['Conteo físico', 'Mercadería recibida sin factura', 'Mercadería dañada o perdida', 'Corrección de un error'];
const ajuste = ref(null); // { fila, modo: 'subir' | 'bajar', cantidad, motivo, guardando, error }
function abrirAjuste(f, modo) {
  ajuste.value = { fila: f, modo, cantidad: '', motivo: '', guardando: false, error: '' };
}
const cantidadAjuste = computed(() => Math.max(0, Math.trunc(Number(ajuste.value?.cantidad) || 0)));
const quedara = computed(() => (ajuste.value ? ajuste.value.fila.stock + (ajuste.value.modo === 'subir' ? cantidadAjuste.value : -cantidadAjuste.value) : 0));
async function guardarAjuste() {
  const a = ajuste.value;
  a.error = '';
  if (!(cantidadAjuste.value > 0)) return (a.error = 'Escriba cuántos va a ' + (a.modo === 'subir' ? 'subir.' : 'bajar.'));
  if (a.modo === 'bajar' && cantidadAjuste.value > a.fila.stock) return (a.error = `No se puede bajar ${cantidadAjuste.value}: solo hay ${a.fila.stock}.`);
  if (a.motivo.trim().length < 5) return (a.error = 'Escriba el motivo del ajuste (al menos 5 letras).');
  a.guardando = true;
  try {
    const r = await api.post('/pos/ajuste-inventario', { ubicacionId: tienda.value, varianteId: a.fila.varianteId, cantidad: a.modo === 'subir' ? cantidadAjuste.value : -cantidadAjuste.value, motivo: a.motivo.trim() });
    a.fila.stock = r.despues;
    exito(`Inventario ajustado: ${r.codigo} pasó de ${r.antes} a ${r.despues}. Quedó anotado en Actividad y en el kardex.`);
    ajuste.value = null;
  } catch (err) {
    a.error = err instanceof ApiError ? err.message : 'No se pudo ajustar el inventario.';
  } finally {
    if (ajuste.value) ajuste.value.guardando = false;
  }
}

const visibles = computed(() => {
  const palabras = sinTildes(buscar.value).split(/\s+/).filter(Boolean);
  return filas.value.filter((f) => (!soloSinPrecio.value || !f.precioTienda) && (!filtroUnidad.value || f.unidad === filtroUnidad.value) && palabras.every((p) => sinTildes(`${f.codigo} ${f.nombre} ${f.color} ${f.codigoBarras}`).includes(p)));
});
const cambioPrecio = (f) => String(f.precioTienda ?? '') !== String(f.orig.precioTienda ?? '');
const cambioCodigo = (f) => (f.codigoBarras ?? '') !== (f.orig.codigoBarras ?? '');
const cambioMinimo = (f) => Number(f.minimo || 0) !== Number(f.orig.minimo || 0);
const cambioRebajo = (f) => Number(f.rebajoMaxPct) !== Number(f.orig.rebajoMaxPct);
const cambioPrecio2 = (f) => String(f.precio2 ?? '') !== String(f.orig.precio2 ?? '');
const cambioPrecio3 = (f) => String(f.precio3 ?? '') !== String(f.orig.precio3 ?? '');
const cambioPromoMin = (f) => Number(f.promoMinimo) !== Number(f.orig.promoMinimo);
const cambioUnidad = (f) => f.unidad !== f.orig.unidad;
const cambioMarcas = (f) => f.aplicaPromo !== f.orig.aplicaPromo || f.aplicaMayorista !== f.orig.aplicaMayorista;
// Cambios que se guardan en la variante (precios, marcas, rebajo, unidad de venta y código de barras).
const cambioVariante = (f) => cambioUnidad(f) || cambioPrecio(f) || cambioCodigo(f) || cambioRebajo(f) || cambioPrecio2(f) || cambioPrecio3(f) || cambioPromoMin(f) || cambioMarcas(f);
// Con el catálogo de la fábrica son más de mil filas: se dibujan las primeras 300 que coinciden y el resto se alcanza con Buscar o los filtros.
const LIMITE_FILAS = 300;
const mostradas = computed(() => visibles.value.slice(0, LIMITE_FILAS));
const sucias = computed(() => filas.value.filter((f) => cambioVariante(f) || cambioMinimo(f)));
const sinPrecio = computed(() => filas.value.filter((f) => !f.precioTienda).length);

// Códigos de barras internos EAN-13 (prefijo 200 = uso interno de la tienda) para los productos que aún no tienen uno.
function digitoControl(doce) {
  const suma = [...doce].reduce((a, d, i) => a + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return String((10 - (suma % 10)) % 10);
}
function generarCodigos() {
  let max = 0;
  for (const f of filas.value) if (/^200\d{10}$/.test(f.codigoBarras)) max = Math.max(max, Number(f.codigoBarras.slice(3, 12)));
  let n = 0;
  for (const f of filas.value) {
    if (f.codigoBarras) continue;
    max += 1;
    const base = `200${String(max).padStart(9, '0')}`;
    f.codigoBarras = base + digitoControl(base);
    n += 1;
  }
  aviso.value = n ? `Se asignaron ${n} códigos. Revise y guarde; luego imprima las etiquetas con ese código.` : 'Todos los productos ya tienen código de barras.';
}

// Pone la misma unidad de venta a todo lo que se ve con el filtro actual (por ejemplo, buscar «pijama» y pasarlas a «juego»).
function aplicarUnidad() {
  const afectadas = visibles.value.filter((f) => f.unidad !== unidadMasiva.value);
  for (const f of visibles.value) f.unidad = unidadMasiva.value;
  error.value = '';
  aviso.value = afectadas.length ? `${afectadas.length} fila(s) pasan a «${nombreUnidad(unidadMasiva.value, 1)}». Revise y guarde.` : 'Todo lo que se ve ya tiene esa unidad.';
}

function rellenarPrecios() {
  const x = Number(factor.value);
  if (!(x > 0)) return (error.value = 'Indique por cuánto multiplicar el precio de mayoreo (por ejemplo 1.5).');
  error.value = '';
  let n = 0;
  for (const f of filas.value) {
    if (f.precioTienda) continue;
    f.precioTienda = String(Math.round((Number(f.precioPorPar) * x) / 50) * 50);
    n += 1;
  }
  aviso.value = `${n} precios sugeridos (mayoreo × ${x}, redondeado a ₡50). Revíselos antes de guardar.`;
}

async function guardar() {
  guardando.value = true;
  error.value = '';
  aviso.value = '';
  let hechos = 0;
  try {
    for (const f of sucias.value.filter(cambioVariante)) {
      const cuerpo = {};
      if (cambioUnidad(f)) cuerpo.unidadVenta = f.unidad;
      if (cambioPrecio(f)) cuerpo.precioTienda = f.precioTienda === '' ? null : Number(f.precioTienda);
      if (cambioPrecio2(f)) cuerpo.precioTienda2 = f.precio2 === '' ? null : Number(f.precio2);
      if (cambioPrecio3(f)) cuerpo.precioTienda3 = f.precio3 === '' ? null : Number(f.precio3);
      if (cambioPromoMin(f)) cuerpo.promoMinimo = Math.max(2, Math.trunc(Number(f.promoMinimo) || 3));
      if (cambioMarcas(f)) {
        cuerpo.aplicaPromo = !!f.aplicaPromo;
        cuerpo.aplicaMayorista = !!f.aplicaMayorista;
      }
      if (cambioCodigo(f)) cuerpo.codigoBarras = f.codigoBarras.trim() === '' ? null : f.codigoBarras.trim();
      if (cambioRebajo(f)) cuerpo.rebajoMaxPct = Math.min(100, Math.max(0, Math.round(Number(f.rebajoMaxPct) || 0)));
      try {
        await api.patch(`/catalogo/productos/variantes/${f.varianteId}`, cuerpo);
        f.orig.unidad = f.unidad;
        f.orig.precioTienda = f.precioTienda;
        f.orig.precio2 = f.precio2;
        f.orig.precio3 = f.precio3;
        f.orig.promoMinimo = Number(f.promoMinimo);
        f.orig.aplicaPromo = f.aplicaPromo;
        f.orig.aplicaMayorista = f.aplicaMayorista;
        f.orig.codigoBarras = f.codigoBarras;
        f.orig.rebajoMaxPct = f.rebajoMaxPct;
        hechos += 1;
      } catch (err) {
        throw new Error(`${f.codigo} ${f.color}: ${err instanceof ApiError ? err.message : 'no se pudo guardar'}`);
      }
    }
    const minimos = sucias.value.filter(cambioMinimo).map((f) => ({ varianteId: f.varianteId, minimo: Number(f.minimo || 0) }));
    if (minimos.length) {
      try {
        await api.put('/inventario/minimos', { ubicacionId: tienda.value, minimos });
      } catch (err) {
        throw new Error(`No se pudieron guardar los mínimos${hechos ? ' (los precios y códigos sí se guardaron)' : ''}: ${err instanceof ApiError ? err.message : 'error de conexión'}.`);
      }
      for (const f of filas.value) f.orig.minimo = Number(f.minimo || 0);
      hechos += minimos.length;
    }
    exito(hechos ? 'Cambios guardados. La caja los recibe al actualizar el catálogo (cada 10 minutos o al reconectarse).' : 'No había cambios que guardar.');
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'No se pudo guardar.';
  } finally {
    guardando.value = false;
  }
}
</script>

<template>
  <div class="card flex flex-col gap-3">
    <div>
      <p class="text-base font-semibold text-slate-900">Productos de la tienda</p>
      <p class="text-sm text-slate-500">Precio al detalle, unidad de venta (par, pieza, juego…), código de barras (el que lee el lector) y stock mínimo para la alerta de inventario bajo. Un producto sin precio de tienda no aparece en la caja.</p>
    </div>
    <div class="flex flex-wrap items-end gap-3">
      <label class="flex flex-col text-xs font-semibold text-slate-500">Tienda
        <select v-model="tienda" class="input mt-1"><option v-for="u in ubicaciones" :key="u.id" :value="u.id">{{ u.nombre }}</option></select>
      </label>
      <label class="flex flex-col text-xs font-semibold text-slate-500">Buscar<input v-model="buscar" type="text" placeholder="código, nombre o color" class="input mt-1" /></label>
      <label class="flex flex-col text-xs font-semibold text-slate-500">Unidad
        <select v-model="filtroUnidad" class="input mt-1"><option value="">Todas</option><option v-for="u in UNIDADES" :key="u.valor" :value="u.valor">{{ u.etiqueta }}</option></select>
      </label>
      <label class="flex items-center gap-2 pb-2 text-sm text-slate-700"><input v-model="soloSinPrecio" type="checkbox" /> Solo sin precio de tienda ({{ sinPrecio }})</label>
    </div>
    <div class="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 p-2">
      <label class="flex flex-col text-xs font-semibold text-slate-500">Rellenar precios vacíos: mayoreo ×<input v-model="factor" type="number" min="0" step="0.05" placeholder="1.5" class="input mt-1 !w-28" /></label>
      <button type="button" class="btn-secondary" @click="rellenarPrecios">Sugerir precios</button>
      <button type="button" class="btn-secondary" @click="generarCodigos">Asignar códigos de barras faltantes</button>
      <label class="flex flex-col text-xs font-semibold text-slate-500">Unidad de venta de lo que se ve ({{ visibles.length }})
        <select v-model="unidadMasiva" class="input mt-1"><option v-for="u in UNIDADES" :key="u.valor" :value="u.valor">{{ u.etiqueta }}</option></select>
      </label>
      <button type="button" class="btn-secondary" :disabled="!visibles.length" @click="aplicarUnidad">Poner esa unidad</button>
    </div>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <p v-if="aviso" class="text-sm text-green-600">{{ aviso }}</p>
    <Cargando v-if="cargando" texto="Cargando…" compacto />
    <div class="tabla-fija">
      <table class="w-full min-w-[88rem] text-sm">
        <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Producto</th><th class="py-1 pr-2">Color</th><th class="py-1 pr-2">Unidad</th><th class="py-1 pr-2 text-right">Mayoreo</th><th class="py-1 pr-2">Precio tienda</th><th class="py-1 pr-2" title="Precio 2: se cobra a los pares del mismo código desde el mínimo de promoción (solo si el producto entra en la promoción).">Precio 2 (promo)</th><th class="py-1 pr-2" title="Precio 3: se cobra a clientes mayoristas, a cualquier cantidad (solo si el producto entra en precio mayorista).">Precio 3 (mayorista)</th><th class="py-1 pr-2" title="Desde cuántas unidades del mismo código se cobra el precio 2 (promoción): 3, 6 u otra cantidad.">Promo desde</th><th class="py-1 pr-2">Promo</th><th class="py-1 pr-2">Mayorista</th><th class="py-1 pr-2" title="Porcentaje máximo que la caja puede rebajar este producto (0 = no se rebaja). Nunca se vende por debajo del costo.">Rebajo máx. %</th><th class="py-1 pr-2">Código de barras</th><th class="py-1 pr-2 text-right">Existencia</th><th class="py-1 pr-2">Inventario</th><th class="py-1">Mínimo</th></tr></thead>
        <tbody>
          <tr v-for="f in mostradas" :key="f.varianteId" class="border-b border-slate-100">
            <td class="py-1 pr-2"><span class="font-medium text-slate-800">{{ f.codigo }}</span><span class="block text-xs text-slate-500">{{ f.nombre }}</span></td>
            <td class="py-1 pr-2">{{ f.color }}</td>
            <td class="py-1 pr-2"><select v-model="f.unidad" class="input !w-28" :class="cambioUnidad(f) ? '!border-blue-500' : ''" :aria-label="`Unidad de venta: ${f.codigo} ${f.color}`"><option v-for="u in UNIDADES" :key="u.valor" :value="u.valor">{{ u.etiqueta }}</option></select></td>
            <td class="py-1 pr-2 text-right tabular-nums text-slate-500">{{ formatearColones(f.precioPorPar) }}</td>
            <td class="py-1 pr-2"><input v-model="f.precioTienda" type="number" min="0" step="0.01" class="input !w-28" :class="cambioPrecio(f) ? '!border-blue-500' : ''" /></td>
            <td class="py-1 pr-2"><input v-model="f.precio2" type="number" min="0" step="0.01" class="input !w-28" :class="cambioPrecio2(f) ? '!border-blue-500' : ''" :aria-label="`Precio 2 (promo): ${f.codigo} ${f.color}`" /></td>
            <td class="py-1 pr-2"><input v-model="f.precio3" type="number" min="0" step="0.01" class="input !w-28" :class="cambioPrecio3(f) ? '!border-blue-500' : ''" :aria-label="`Precio 3 (mayorista): ${f.codigo} ${f.color}`" /></td>
            <td class="py-1 pr-2"><input v-model="f.promoMinimo" type="number" min="2" max="48" step="1" class="input !w-20" :class="cambioPromoMin(f) ? '!border-blue-500' : ''" :aria-label="`Promoción desde cuántas unidades: ${f.codigo} ${f.color}`" /></td>
            <td class="py-1 pr-2 text-center"><input v-model="f.aplicaPromo" type="checkbox" class="size-4" :aria-label="`Entra en promoción: ${f.codigo} ${f.color}`" /></td>
            <td class="py-1 pr-2 text-center"><input v-model="f.aplicaMayorista" type="checkbox" class="size-4" :aria-label="`Entra en precio mayorista: ${f.codigo} ${f.color}`" /></td>
            <td class="py-1 pr-2"><input v-model="f.rebajoMaxPct" type="number" min="0" max="100" step="1" class="input !w-20" :class="cambioRebajo(f) ? '!border-blue-500' : ''" :aria-label="`Rebajo máximo %: ${f.codigo} ${f.color}`" /></td>
            <td class="py-1 pr-2"><input v-model="f.codigoBarras" type="text" maxlength="40" class="input !w-44 font-mono" :class="cambioCodigo(f) ? '!border-blue-500' : ''" /></td>
            <td class="py-1 pr-2 text-right font-semibold" :class="f.stock <= 0 ? 'text-red-600' : ''">{{ f.stock }}<span class="block text-xs font-normal text-slate-500">{{ nombreUnidad(f.unidad, f.stock) }}</span></td>
            <td class="py-1 pr-2 whitespace-nowrap">
              <button type="button" class="rounded-lg border-2 border-green-600 px-2 py-1 text-xs font-bold text-green-700 hover:bg-green-50" :aria-label="`Subir inventario: ${f.codigo} ${f.color}`" @click="abrirAjuste(f, 'subir')">▲ Subir</button>
              <button type="button" class="ml-1 rounded-lg border-2 border-red-600 px-2 py-1 text-xs font-bold text-red-700 hover:bg-red-50" :aria-label="`Bajar inventario: ${f.codigo} ${f.color}`" @click="abrirAjuste(f, 'bajar')">▼ Bajar</button>
            </td>
            <td class="py-1"><input v-model="f.minimo" type="number" min="0" step="1" class="input !w-20" :class="cambioMinimo(f) ? '!border-blue-500' : ''" /></td>
          </tr>
          <tr v-if="visibles.length > LIMITE_FILAS"><td colspan="15" class="py-2 text-sm font-semibold text-amber-700">Se muestran {{ LIMITE_FILAS }} de {{ visibles.length }} productos: use «Buscar» o los filtros para ver el resto.</td></tr>
          <tr v-if="!visibles.length && !cargando"><td colspan="15" class="py-3 text-slate-500">No hay productos con ese filtro.</td></tr>
        </tbody>
      </table>
    </div>
    <div v-if="ajuste" class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" @click.self="ajuste = null">
      <div class="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl" role="dialog" aria-modal="true">
        <p class="text-lg font-bold" :class="ajuste.modo === 'subir' ? 'text-green-700' : 'text-red-700'">{{ ajuste.modo === 'subir' ? '▲ Subir' : '▼ Bajar' }} el inventario</p>
        <p class="text-sm text-slate-700"><b>{{ ajuste.fila.codigo }}</b><span v-if="ajuste.fila.color && ajuste.fila.color !== 'Único'"> {{ ajuste.fila.color }}</span> · {{ ajuste.fila.nombre }}<br />En {{ ubicaciones.find((u) => u.id === tienda)?.nombre }} hay <b>{{ ajuste.fila.stock }}</b> {{ nombreUnidad(ajuste.fila.unidad, ajuste.fila.stock) }}.</p>
        <label class="flex flex-col text-sm font-semibold text-slate-700">¿Cuántos va a {{ ajuste.modo === 'subir' ? 'subir' : 'bajar' }}?
          <input v-model="ajuste.cantidad" type="number" min="1" step="1" inputmode="numeric" class="input mt-1 text-lg font-bold" />
        </label>
        <label class="flex flex-col text-sm font-semibold text-slate-700">Motivo (obligatorio)
          <input v-model="ajuste.motivo" type="text" maxlength="250" class="input mt-1" placeholder="Por qué se ajusta" />
        </label>
        <div class="flex flex-wrap gap-1"><button v-for="m in MOTIVOS" :key="m" type="button" class="rounded-full border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100" @click="ajuste.motivo = m">{{ m }}</button></div>
        <p v-if="cantidadAjuste > 0" class="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-800">Quedará en <b>{{ quedara }}</b> {{ nombreUnidad(ajuste.fila.unidad, quedara) }} (hoy {{ ajuste.fila.stock }}).</p>
        <p class="text-xs text-slate-500">Queda anotado en el kardex, en la bitácora y en Actividad de la tienda con su nombre y el motivo. No genera asientos ni cambia el cierre de caja.</p>
        <p v-if="ajuste.error" class="rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">{{ ajuste.error }}</p>
        <div class="flex gap-2">
          <button type="button" class="btn-secondary flex-1" @click="ajuste = null">Cancelar</button>
          <button type="button" class="btn-primary flex-1" :disabled="ajuste.guardando" @click="guardarAjuste">{{ ajuste.guardando ? 'Guardando…' : ajuste.modo === 'subir' ? 'Subir inventario' : 'Bajar inventario' }}</button>
        </div>
      </div>
    </div>
    <div class="sticky bottom-0 flex items-center justify-between gap-2 border-t border-slate-200 bg-white py-2">
      <p class="text-sm text-slate-500">{{ sucias.length }} fila(s) con cambios</p>
      <button type="button" class="btn-primary" :disabled="!sucias.length || guardando" @click="guardar">{{ guardando ? 'Guardando…' : 'Guardar cambios' }}</button>
    </div>
  </div>
</template>
