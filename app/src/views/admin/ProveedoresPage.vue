<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { Download, Plus, Search, X } from '@lucide/vue';
import { api, ApiError } from '../../lib/api.js';
import { descargarCsv } from '../../lib/csv.js';
import { fechaHoyISO } from '../../lib/format.js';
import { recordarFiltros } from '../../lib/filtros.js';
import { useAuthStore } from '../../stores/auth.js';

// Administración de proveedores: lista, búsqueda, alta, modificación y exportación a Excel (CSV).
const proveedores = ref([]);
const tiendas = ref([]);
const filtroTienda = ref(''); // '' = todos, 'general' = generales, o id de tienda
const alcance = ref(''); // formulario: '' = general, o id de tienda
const cargando = ref(false);
const error = ref('');
const aviso = ref('');
const buscar = ref('');
const mostrarInactivos = ref(false);
recordarFiltros('proveedores', { buscar, mostrarInactivos, filtroTienda });

const CONDICIONES = ['Contado', 'Crédito 15 días', 'Crédito 30 días', 'Crédito 45 días', 'Crédito 60 días'];

const formulario = ref(false);
const editandoId = ref(null);
const guardando = ref(false);
const errorForm = ref('');
const campos = reactive({ nombre: '', cedula: '', contacto: '', telefono: '', email: '', direccion: '', condicionesPago: '', notas: '', activo: true });

async function cargar() {
  cargando.value = true;
  error.value = '';
  try {
    const q = new URLSearchParams();
    if (mostrarInactivos.value) q.set('inactivos', '1');
    proveedores.value = await api.get(`/proveedores?${q}`);
    if (!tiendas.value.length) tiendas.value = (await api.get('/ubicaciones')).filter((u) => u.tipo === 'tienda' && u.activa);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'No se pudo cargar los proveedores.';
  } finally {
    cargando.value = false;
  }
}
onMounted(cargar);
watch(mostrarInactivos, cargar);

const normal = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const visibles = computed(() => {
  const palabras = normal(buscar.value).split(/\s+/).filter(Boolean);
  return proveedores.value
    .filter((p) => !filtroTienda.value || (filtroTienda.value === 'general' ? !p.ubicacionId : p.ubicacionId === filtroTienda.value))
    .filter((p) => palabras.every((w) => normal(`${p.nombre} ${p.cedula ?? ''} ${p.contacto ?? ''} ${p.telefono ?? ''} ${p.email ?? ''}`).includes(w)));
});

function abrirNuevo() {
  editandoId.value = null;
  errorForm.value = '';
  alcance.value = '';
  Object.assign(campos, { nombre: '', cedula: '', contacto: '', telefono: '', email: '', direccion: '', condicionesPago: 'Contado', notas: '', activo: true });
  formulario.value = true;
}
function abrirEditar(p) {
  editandoId.value = p.id;
  errorForm.value = '';
  alcance.value = p.ubicacionId ?? '';
  Object.assign(campos, { nombre: p.nombre, cedula: p.cedula ?? '', contacto: p.contacto ?? '', telefono: p.telefono ?? '', email: p.email ?? '', direccion: p.direccion ?? '', condicionesPago: p.condicionesPago ?? '', notas: p.notas ?? '', activo: p.activo });
  formulario.value = true;
}
async function guardar() {
  errorForm.value = '';
  if (campos.nombre.trim().length < 2) return (errorForm.value = 'Escriba el nombre del proveedor.');
  if (campos.email.trim() && !/^\S+@\S+\.\S+$/.test(campos.email.trim())) return (errorForm.value = 'El correo no es válido.');
  const cuerpo = { ubicacionId: alcance.value || null, nombre: campos.nombre.trim(), cedula: campos.cedula.trim(), contacto: campos.contacto.trim(), telefono: campos.telefono.trim(), email: campos.email.trim(), direccion: campos.direccion.trim(), condicionesPago: campos.condicionesPago.trim(), notas: campos.notas.trim() };
  guardando.value = true;
  try {
    if (editandoId.value) await api.patch(`/proveedores/${editandoId.value}`, { ...cuerpo, activo: campos.activo });
    else await api.post('/proveedores', cuerpo);
    formulario.value = false;
    aviso.value = editandoId.value ? 'Proveedor actualizado.' : 'Proveedor registrado.';
    await cargar();
  } catch (err) {
    errorForm.value = err instanceof ApiError ? err.message : 'No se pudo guardar el proveedor.';
  } finally {
    guardando.value = false;
  }
}

function exportar() {
  descargarCsv(`proveedores-${fechaHoyISO()}`, [
    ['Nombre', (p) => p.nombre],
    ['Alcance', (p) => p.ubicacion?.nombre ?? 'General (empresa)'],
    ['Cédula', (p) => p.cedula ?? ''],
    ['Contacto', (p) => p.contacto ?? ''],
    ['Teléfono', (p) => p.telefono ?? ''],
    ['Correo', (p) => p.email ?? ''],
    ['Dirección', (p) => p.direccion ?? ''],
    ['Condiciones de pago', (p) => p.condicionesPago ?? ''],
    ['Notas', (p) => p.notas ?? ''],
    ['Estado', (p) => (p.activo ? 'Activo' : 'Inactivo')],
  ], visibles.value);
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 class="text-lg font-bold text-slate-900">Proveedores</h1>
        <p class="text-sm text-slate-500">Los proveedores de la empresa: mercadería, servicios y gastos. Se desactivan en vez de borrarse.</p>
      </div>
      <div class="flex gap-2">
        <button type="button" class="btn-secondary" :disabled="!visibles.length" @click="exportar"><Download class="size-4" /> Exportar a Excel</button>
        <button type="button" class="btn-primary" @click="abrirNuevo"><Plus class="size-4" /> Nuevo proveedor</button>
      </div>
    </div>

    <div class="card flex flex-wrap items-center gap-3 !p-3">
      <label class="relative flex min-w-64 flex-1 items-center">
        <Search class="pointer-events-none absolute left-3 size-4 text-slate-400" />
        <input v-model="buscar" type="search" placeholder="Buscar por nombre, cédula, contacto o teléfono" class="input !pl-9" />
      </label>
      <select v-model="filtroTienda" class="input !min-h-10 !w-auto text-sm">
        <option value="">Todos los alcances</option>
        <option value="general">Solo generales</option>
        <option v-for="t in tiendas" :key="t.id" :value="t.id">Solo {{ t.nombre }}</option>
      </select>
      <label class="flex items-center gap-2 text-sm text-slate-700"><input v-model="mostrarInactivos" type="checkbox" class="size-4" /> Mostrar inactivos</label>
      <span class="text-sm text-slate-500">{{ visibles.length }} proveedor(es)</span>
    </div>

    <p v-if="aviso" class="text-sm font-medium text-green-700">{{ aviso }}</p>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>

    <div class="card overflow-x-auto !p-0">
      <table class="w-full min-w-[60rem] text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
            <th class="px-3 py-2">Nombre</th><th class="px-3 py-2">Alcance</th><th class="px-3 py-2">Cédula</th><th class="px-3 py-2">Contacto</th><th class="px-3 py-2">Teléfono</th><th class="px-3 py-2">Correo</th><th class="px-3 py-2">Condiciones de pago</th><th class="px-3 py-2">Estado</th><th class="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in visibles" :key="p.id" class="border-b border-slate-100 hover:bg-slate-50">
            <td class="px-3 py-2 font-semibold text-slate-900">{{ p.nombre }}</td>
            <td class="px-3 py-2"><span class="rounded-full px-2 py-0.5 text-xs font-semibold" :class="p.ubicacion ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'">{{ p.ubicacion?.nombre ?? 'General' }}</span></td>
            <td class="px-3 py-2 tabular-nums">{{ p.cedula || '—' }}</td>
            <td class="px-3 py-2">{{ p.contacto || '—' }}</td>
            <td class="px-3 py-2 tabular-nums">{{ p.telefono || '—' }}</td>
            <td class="px-3 py-2">{{ p.email || '—' }}</td>
            <td class="px-3 py-2">{{ p.condicionesPago || '—' }}</td>
            <td class="px-3 py-2"><span :class="p.activo ? 'text-green-700' : 'text-slate-500'">{{ p.activo ? 'Activo' : 'Inactivo' }}</span></td>
            <td class="px-3 py-2 text-right"><button type="button" class="btn-secondary" @click="abrirEditar(p)">Modificar</button></td>
          </tr>
          <tr v-if="!visibles.length && !cargando"><td colspan="9" class="px-3 py-6 text-center text-slate-500">{{ buscar ? 'Ningún proveedor coincide con la búsqueda.' : 'Todavía no hay proveedores registrados.' }}</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="formulario" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3" @click.self="formulario = false">
      <form class="max-h-full w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" @submit.prevent="guardar">
        <div class="mb-3 flex items-start justify-between">
          <h2 class="text-base font-bold text-slate-900">{{ editandoId ? 'Modificar proveedor' : 'Nuevo proveedor' }}</h2>
          <button type="button" class="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Cerrar" @click="formulario = false"><X class="size-5" /></button>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <label class="col-span-2 flex flex-col text-sm font-semibold text-slate-700">Nombre *<input v-model="campos.nombre" type="text" maxlength="160" class="input mt-1" /></label>
          <label class="col-span-2 flex flex-col text-sm font-semibold text-slate-700">Alcance
            <select v-model="alcance" class="input mt-1">
              <option value="">General: para toda la empresa</option>
              <option v-for="t in tiendas" :key="t.id" :value="t.id">Solo {{ t.nombre }}</option>
            </select>
          </label>
          <label class="flex flex-col text-sm font-semibold text-slate-700">Cédula<input v-model="campos.cedula" type="text" maxlength="40" class="input mt-1" /></label>
          <label class="flex flex-col text-sm font-semibold text-slate-700">Persona de contacto<input v-model="campos.contacto" type="text" maxlength="120" class="input mt-1" /></label>
          <label class="flex flex-col text-sm font-semibold text-slate-700">Teléfono<input v-model="campos.telefono" type="text" maxlength="40" class="input mt-1" /></label>
          <label class="flex flex-col text-sm font-semibold text-slate-700">Correo<input v-model="campos.email" type="email" maxlength="160" class="input mt-1" /></label>
          <label class="col-span-2 flex flex-col text-sm font-semibold text-slate-700">Dirección<input v-model="campos.direccion" type="text" maxlength="255" class="input mt-1" /></label>
          <label class="flex flex-col text-sm font-semibold text-slate-700">Condiciones de pago
            <input v-model="campos.condicionesPago" type="text" maxlength="120" list="condiciones-pago" class="input mt-1" />
            <datalist id="condiciones-pago"><option v-for="c in CONDICIONES" :key="c" :value="c" /></datalist>
          </label>
          <label v-if="editandoId" class="flex items-center gap-2 self-end pb-2 text-sm font-semibold text-slate-700"><input v-model="campos.activo" type="checkbox" class="size-4" /> Activo</label>
          <label class="col-span-2 flex flex-col text-sm font-semibold text-slate-700">Notas<textarea v-model="campos.notas" rows="2" maxlength="255" class="input mt-1 !min-h-16"></textarea></label>
        </div>
        <p v-if="errorForm" class="mt-3 rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">{{ errorForm }}</p>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="btn-secondary" @click="formulario = false">Cancelar</button>
          <button type="submit" class="btn-primary" :disabled="guardando">{{ guardando ? 'Guardando…' : 'Guardar' }}</button>
        </div>
      </form>
    </div>
  </div>
</template>
