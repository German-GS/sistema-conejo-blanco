<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { buscar, entradasPorEnviar, entradasRechazadas, fotoDeEntrada, fotosPorSubir, guardarEntradaFactura, listarEntradas, pos, reducirFoto, reintentarEntradas } from '../../lib/pos.js';
import { formatearColones } from '../../lib/format.js';

// Entrada de mercadería por factura de compra. Solo sube el inventario de la tienda: no genera asientos, pagos ni cambios al cierre de caja.
// Proveedor, número de factura y monto son obligatorios; la foto de la factura es opcional.
const hoyCR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' });
const abierto = ref(false);
const historial = ref([]);
const error = ref('');
const ok = ref('');
const enviando = ref(false);
const foto = ref('');
const procesandoFoto = ref(false);
const verFoto = ref(null);
const form = reactive({ proveedor: '', numeroFactura: '', monto: '', fecha: hoyCR(), nota: '' });
const texto = ref('');
const lineas = ref([]);

const resultados = computed(() => (texto.value.trim().length >= 2 ? buscar(texto.value, 8, true) : []));
const pares = computed(() => lineas.value.reduce((a, l) => a + (Math.round(Number(l.cantidad)) || 0), 0));
const etiqueta = (v) => `${v.codigo}${v.color && v.color !== 'Único' ? ` ${v.color}` : ''}`;

function agregar(v) {
  const ya = lineas.value.find((l) => l.varianteId === v.varianteId);
  if (ya) ya.cantidad = Number(ya.cantidad || 0) + 1;
  else lineas.value.push({ varianteId: v.varianteId, codigo: v.codigo, color: v.color, nombre: v.nombre, cantidad: 1 });
  texto.value = '';
}
async function elegirFoto(ev) {
  const archivo = ev.target.files?.[0];
  ev.target.value = '';
  if (!archivo) return;
  error.value = '';
  procesandoFoto.value = true;
  try {
    foto.value = await reducirFoto(archivo);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'No se pudo usar la foto.';
  } finally {
    procesandoFoto.value = false;
  }
}
async function cargar() {
  if (!pos.enLinea || !navigator.onLine) return;
  try {
    historial.value = await listarEntradas();
  } catch {
    /* el historial es solo para consultar */
  }
}
async function guardar() {
  error.value = '';
  ok.value = '';
  enviando.value = true;
  try {
    await guardarEntradaFactura({
      proveedor: form.proveedor,
      numeroFactura: form.numeroFactura,
      monto: form.monto,
      fecha: form.fecha,
      nota: form.nota,
      lineas: lineas.value.map((l) => ({ varianteId: l.varianteId, cantidad: l.cantidad })),
      foto: foto.value,
    });
    ok.value = `Factura ${form.numeroFactura.trim()} registrada: ${pares.value} pares sumados al inventario.`;
    lineas.value = [];
    foto.value = '';
    form.proveedor = '';
    form.numeroFactura = '';
    form.monto = '';
    form.nota = '';
    form.fecha = hoyCR();
    await cargar();
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'No se pudo registrar la factura.';
  } finally {
    enviando.value = false;
  }
}
async function mirar(e) {
  verFoto.value = { cargando: true, id: e.id };
  try {
    verFoto.value = { id: e.id, foto: (await fotoDeEntrada(e.id)).foto };
  } catch (err) {
    verFoto.value = null;
    error.value = err instanceof Error ? err.message : 'No se pudo abrir la foto.';
  }
}
onMounted(cargar);
</script>

<template>
  <section class="mb-4 rounded-2xl border-2 border-slate-200 bg-white p-4">
    <p class="text-lg font-extrabold text-slate-900">Entrada de mercadería por factura</p>
    <p class="mb-3 text-sm text-slate-600">Registre la factura de compra y lo que llegó: sube el inventario de esta tienda. No toca el dinero ni el cierre de caja.</p>
    <p v-if="entradasPorEnviar.length" class="mb-2 rounded-xl bg-blue-100 px-3 py-2 text-sm font-semibold text-blue-900">{{ entradasPorEnviar.length }} factura(s) por enviar. Ya cuentan en el inventario y se enviarán solas cuando haya internet.</p>
    <p v-if="fotosPorSubir.length" class="mb-2 rounded-xl bg-blue-100 px-3 py-2 text-sm font-semibold text-blue-900">{{ fotosPorSubir.length }} foto(s) de factura por subir.</p>
    <p v-if="entradasRechazadas.length" class="mb-2 rounded-xl bg-red-100 px-3 py-2 text-sm font-bold text-red-700">
      El servidor no aceptó una factura: {{ entradasRechazadas[0].error }}
      <button type="button" class="ml-2 underline" @click="reintentarEntradas">Reintentar</button>
    </p>

    <button v-if="!abierto" type="button" class="w-full rounded-xl bg-slate-800 px-4 py-3 text-base font-bold text-white hover:bg-slate-900" @click="abierto = true">Registrar factura de compra</button>

    <div v-else class="space-y-3">
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input v-model="form.proveedor" type="text" maxlength="120" placeholder="Nombre del proveedor (obligatorio)" class="input" />
        <input v-model="form.numeroFactura" type="text" maxlength="60" placeholder="Número de factura (obligatorio)" class="input" />
        <input v-model="form.monto" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Monto de la factura (obligatorio)" class="input" />
        <input v-model="form.fecha" type="date" :max="hoyCR()" class="input" aria-label="Fecha de la factura" />
      </div>

      <div>
        <input v-model="texto" type="text" placeholder="Buscar producto: código, color o nombre" class="input" />
        <div v-if="resultados.length" class="mt-1 rounded-xl border border-slate-200">
          <button v-for="v in resultados" :key="v.varianteId" type="button" class="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-slate-50" @click="agregar(v)">
            <span class="font-bold">{{ etiqueta(v) }}</span>
            <span class="ml-2 truncate text-sm text-slate-500">{{ v.nombre }}</span>
          </button>
        </div>
      </div>

      <div v-if="lineas.length" class="rounded-xl border border-slate-200">
        <div v-for="(l, i) in lineas" :key="l.varianteId" class="flex items-center gap-2 border-b border-slate-100 px-3 py-2 last:border-0">
          <span class="flex-1 font-bold">{{ etiqueta(l) }}<span class="block text-xs font-normal text-slate-500">{{ l.nombre }}</span></span>
          <input v-model="l.cantidad" type="number" min="1" step="1" inputmode="numeric" class="input !min-h-10 w-24 text-right text-lg font-extrabold" :aria-label="`Pares de ${etiqueta(l)}`" />
          <button type="button" class="px-2 text-xl text-red-600" :aria-label="`Quitar ${etiqueta(l)}`" @click="lineas.splice(i, 1)">×</button>
        </div>
        <p class="px-3 py-2 text-right text-sm font-extrabold text-slate-700">{{ pares }} pares</p>
      </div>

      <input v-model="form.nota" type="text" maxlength="300" placeholder="Nota (opcional)" class="input" />

      <div class="flex flex-wrap items-center gap-2">
        <label class="cursor-pointer rounded-xl border-2 border-slate-300 px-4 py-2.5 text-base font-bold hover:bg-slate-100">
          {{ procesandoFoto ? 'Preparando foto…' : foto ? 'Cambiar foto' : 'Foto de la factura (opcional)' }}
          <input type="file" accept="image/*" capture="environment" class="hidden" @change="elegirFoto" />
        </label>
        <button v-if="foto" type="button" class="text-sm font-bold text-red-700 underline" @click="foto = ''">Quitar foto</button>
      </div>
      <img v-if="foto" :src="foto" alt="Foto de la factura" class="max-h-48 rounded-xl border border-slate-200" />

      <p v-if="error" class="rounded-xl bg-red-100 px-3 py-2 text-base font-bold text-red-700">{{ error }}</p>
      <div class="flex gap-2">
        <button type="button" class="flex-1 rounded-xl border-2 border-slate-300 px-4 py-3 text-base font-bold hover:bg-slate-100" @click="abierto = false">Cerrar</button>
        <button type="button" class="flex-[2] rounded-xl bg-green-600 px-4 py-3 text-lg font-extrabold text-white hover:bg-green-700 disabled:bg-slate-300" :disabled="enviando || procesandoFoto" @click="guardar">{{ enviando ? 'Guardando…' : 'REGISTRAR ENTRADA' }}</button>
      </div>
    </div>
    <p v-if="ok" class="mt-2 rounded-xl bg-green-100 px-3 py-2 text-base font-bold text-green-800">{{ ok }}</p>

    <div v-if="historial.length" class="mt-4">
      <p class="text-sm font-extrabold text-slate-800">Últimas facturas registradas</p>
      <div v-for="e in historial.slice(0, 10)" :key="e.id" class="mt-1 flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm">
        <span><b>{{ e.proveedor }}</b> · factura {{ e.numeroFactura }} · {{ e.fecha }}<span class="block text-slate-500">{{ e.pares }} pares · {{ formatearColones(e.monto) }} · {{ e.usuario ?? '' }}</span></span>
        <button v-if="e.tieneFoto" type="button" class="font-bold text-blue-700 underline" @click="mirar(e)">Ver foto</button>
      </div>
    </div>

    <div v-if="verFoto" class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" @click="verFoto = null">
      <p v-if="verFoto.cargando" class="text-lg font-bold text-white">Cargando…</p>
      <img v-else-if="verFoto.foto" :src="verFoto.foto" alt="Foto de la factura" class="max-h-full max-w-full rounded-xl" />
      <p v-else class="text-lg font-bold text-white">Esta factura no tiene foto.</p>
    </div>
  </section>
</template>
