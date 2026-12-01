<script setup>
import { computed, onMounted, ref } from 'vue';
import { exito } from '../../../lib/avisos.js';
import { confirmar } from '../../../lib/confirmar.js';
import { api, ApiError } from '../../../lib/api.js';
import { useAuthStore } from '../../../stores/auth.js';
import { formatearFechaHora } from '../../../lib/format.js';

// Las tiendas de la empresa: crear una nueva, renombrarla y desactivarla o reactivarla. Cada tienda tiene su propio inventario, caja,
// libro, tiquetes y numeración (el código va en el número de cada tiquete: T01-000143). El código no se cambia una vez creada.
const emit = defineEmits(['cambio']);
const auth = useAuthStore();
const puedeEditar = auth.tienePermiso('pos.gestionar');
const tiendas = ref([]);
const cargando = ref(true);
const error = ref('');
const abierto = ref(false);
const nueva = ref({ nombre: '', codigo: '' });
const guardando = ref(false);
const creada = ref(null);
const renombrando = ref(null); // { id, nombre }

async function cargar() {
  error.value = '';
  try {
    tiendas.value = await api.get('/pos/tiendas-admin');
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudieron leer las tiendas.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);

// Siguiente código libre con el formato de siempre (T01, T02…).
const codigoSugerido = computed(() => {
  const usados = new Set(tiendas.value.map((t) => t.codigo.toUpperCase()));
  for (let n = 1; n < 100; n++) {
    const c = `T${String(n).padStart(2, '0')}`;
    if (!usados.has(c)) return c;
  }
  return '';
});
function abrir() {
  abierto.value = !abierto.value;
  creada.value = null;
  error.value = '';
  if (abierto.value) nueva.value = { nombre: '', codigo: codigoSugerido.value };
}
const codigoValido = computed(() => /^[A-Z0-9]{2,6}$/.test(nueva.value.codigo.trim().toUpperCase()));
const puedeCrear = computed(() => nueva.value.nombre.trim().length >= 3 && codigoValido.value && !guardando.value);

async function crear() {
  error.value = '';
  const n = { nombre: nueva.value.nombre.trim(), codigo: nueva.value.codigo.trim().toUpperCase() };
  if (!await confirmar(`¿Crear la tienda «${n.nombre}» con el código ${n.codigo}? El código va en el número de cada tiquete (${n.codigo}-000001) y no se puede cambiar después.`, { aceptar: 'Sí, crear la tienda' })) return;
  guardando.value = true;
  try {
    creada.value = await api.post('/pos/tiendas-admin', n);
    abierto.value = false;
    exito(`Tienda ${n.nombre} creada.`);
    await cargar();
    emit('cambio');
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo crear la tienda.';
  } finally {
    guardando.value = false;
  }
}

async function guardarNombre() {
  const r = renombrando.value;
  error.value = '';
  try {
    await api.patch(`/pos/tiendas-admin/${r.id}`, { nombre: r.nombre.trim() });
    renombrando.value = null;
    exito('Nombre guardado.');
    await cargar();
    emit('cambio');
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo guardar el nombre.';
  }
}

async function alternar(t) {
  error.value = '';
  const texto = t.activa
    ? `¿Desactivar la tienda «${t.nombre}»? Deja de aparecer en la caja, en los pedidos y en los accesos. Sus ventas y su historial se conservan.`
    : `¿Reactivar la tienda «${t.nombre}»?`;
  if (!await confirmar(texto, { aceptar: t.activa ? 'Sí, desactivar' : 'Sí, reactivar', peligro: t.activa })) return;
  try {
    await api.patch(`/pos/tiendas-admin/${t.id}`, { activa: !t.activa });
    exito(t.activa ? 'Tienda desactivada.' : 'Tienda reactivada.');
    await cargar();
    emit('cambio');
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo cambiar el estado de la tienda.';
  }
}
</script>

<template>
  <div class="card flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p class="text-base font-semibold text-slate-900">Tiendas</p>
        <p class="text-sm text-slate-500">Cada tienda tiene su propio inventario, caja, libro, tiquetes y numeración. El código va en el número de cada tiquete y no se cambia.</p>
      </div>
      <button v-if="puedeEditar" type="button" class="btn-primary" @click="abrir">{{ abierto ? 'Cancelar' : '+ Tienda nueva' }}</button>
    </div>

    <div v-if="abierto" class="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
      <div><label class="label">Nombre de la tienda</label><input v-model="nueva.nombre" type="text" maxlength="120" class="input" placeholder="Por ejemplo: Soxlandia Desamparados" /></div>
      <div><label class="label">Código</label><input v-model="nueva.codigo" type="text" maxlength="6" class="input font-mono uppercase" placeholder="T02" /></div>
      <button type="button" class="btn-primary" :disabled="!puedeCrear" @click="crear">{{ guardando ? 'Creando…' : 'Crear tienda' }}</button>
      <p v-if="nueva.codigo && !codigoValido" class="text-xs font-medium text-red-600 sm:col-span-3">El código debe tener de 2 a 6 letras o números, por ejemplo T02.</p>
    </div>

    <div v-if="creada" class="rounded-xl border-2 border-green-300 bg-green-50 p-3 text-sm text-green-900">
      <p class="font-bold">La tienda {{ creada.nombre }} ({{ creada.codigo }}) ya existe. Para dejarla trabajando falta:</p>
      <ol class="mt-1 list-decimal space-y-0.5 pl-5">
        <li><b>Datos del tiquete</b> (razón social, cédula jurídica, teléfono, dirección): abajo, en «Datos de cada tienda para su tiquete».</li>
        <li><b>El acceso del encargado:</b> en Accesos, crear el usuario con el perfil «Encargado de tienda» y elegir esta tienda.</li>
        <li><b>Los precios de tienda</b> valen para todas las tiendas. Revíselos y ponga los mínimos en Inventario → Productos y precios (elija esta tienda).</li>
        <li><b>La mercadería:</b> por pedido desde la bodega, por entrada de factura en la caja, o con «▲ Subir» en Productos y precios (con motivo).</li>
        <li><b>La computadora de la caja:</b> abrir la caja, entrar con el encargado y elegir esta tienda la primera vez.</li>
      </ol>
    </div>

    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>
    <p v-if="cargando" class="text-sm text-slate-500">Cargando…</p>
    <div v-else class="overflow-x-auto">
      <table class="w-full min-w-[40rem] text-sm">
        <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1 pr-2">Código</th><th class="py-1 pr-2">Tienda</th><th class="py-1 pr-2">Estado</th><th class="py-1 pr-2 text-right">Existencias</th><th class="py-1 pr-2">Caja</th><th class="py-1 pr-2 text-right">Encargados</th><th class="py-1 pr-2">Creada</th><th class="py-1"></th></tr></thead>
        <tbody>
          <tr v-for="t in tiendas" :key="t.id" class="border-b border-slate-100 align-top">
            <td class="py-1 pr-2 font-mono font-semibold">{{ t.codigo }}</td>
            <td class="py-1 pr-2">
              <div v-if="renombrando?.id === t.id" class="flex gap-1">
                <input v-model="renombrando.nombre" type="text" maxlength="120" class="input !min-h-9" @keyup.enter="guardarNombre" />
                <button type="button" class="btn-primary !min-h-9 !px-2 text-xs" @click="guardarNombre">Guardar</button>
                <button type="button" class="btn-secondary !min-h-9 !px-2 text-xs" @click="renombrando = null">×</button>
              </div>
              <span v-else class="font-semibold text-slate-800">{{ t.nombre }}</span>
            </td>
            <td class="py-1 pr-2"><span :class="t.activa ? 'text-green-700' : 'text-slate-500'">{{ t.activa ? 'Activa' : 'Desactivada' }}</span></td>
            <td class="py-1 pr-2 text-right tabular-nums">{{ t.existencias }}</td>
            <td class="py-1 pr-2">{{ t.cajaAbierta ? 'Abierta' : 'Cerrada' }}</td>
            <td class="py-1 pr-2 text-right tabular-nums">{{ t.encargados }}</td>
            <td class="py-1 pr-2 whitespace-nowrap text-xs text-slate-500">{{ formatearFechaHora(t.creadaEn) }}</td>
            <td class="py-1 whitespace-nowrap">
              <template v-if="puedeEditar">
                <button v-if="renombrando?.id !== t.id" type="button" class="text-xs font-bold text-blue-700 underline" @click="renombrando = { id: t.id, nombre: t.nombre }">Renombrar</button>
                <button type="button" class="ml-3 text-xs font-bold underline" :class="t.activa ? 'text-red-700' : 'text-green-700'" @click="alternar(t)">{{ t.activa ? 'Desactivar' : 'Reactivar' }}</button>
              </template>
            </td>
          </tr>
          <tr v-if="!tiendas.length"><td colspan="8" class="py-3 text-slate-500">Todavía no hay tiendas.</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
