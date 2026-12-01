<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from './stores/auth.js';
import AppFooter from './components/AppFooter.vue';
import { iniciarControlInactividad, fijarMinutosInactividad } from './lib/inactividad.js';
import { temaDe } from './lib/tema.js';
import { red } from './lib/red.js';
import { version } from './lib/version.js';
import AvisosGlobales from './components/AvisosGlobales.vue';
import ConfirmarDialogo from './components/ConfirmarDialogo.vue';
import AvisoInactividad from './components/AvisoInactividad.vue';
import PaletaBusqueda from './components/PaletaBusqueda.vue';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const rutaLista = ref(false);
router.isReady().then(() => (rutaLista.value = true));

let detener = null;

// Los perfiles de gerencia eligen tema oscuro o claro (el administrador del sistema parte en oscuro; los demás, en claro).
watch(
  () => (auth.esAdministracion ? temaDe(auth.usuario) : 'claro'),
  (elegido) => document.documentElement.classList.toggle('tema-oscuro', elegido === 'oscuro'),
  { immediate: true },
);
const mantenimiento = ref('');
const recargar = () => window.location.reload();

// En la caja (POS) el aviso de versión nueva es tranquilo: no tapa nada y no recarga hasta que no haya nada a medias ni pendiente de enviar.
const enCaja = computed(() => route.path.startsWith('/pos'));
const actualizando = ref(false);
const motivoNoActualiza = ref('');
const avisoOculto = ref(false);
let ocultarTimer = null;
async function actualizarCaja() {
  if (actualizando.value) return;
  actualizando.value = true;
  motivoNoActualiza.value = '';
  try {
    const { prepararActualizacion } = await import('./lib/pos.js');
    const r = await prepararActualizacion();
    if (r.ok) return recargar();
    motivoNoActualiza.value = r.motivo;
  } catch {
    motivoNoActualiza.value = 'No se pudo preparar la actualización. Intente de nuevo en un momento; lo que ya cobró está guardado.';
  } finally {
    actualizando.value = false;
  }
}
function masTarde() {
  avisoOculto.value = true;
  motivoNoActualiza.value = '';
  clearTimeout(ocultarTimer);
  ocultarTimer = setTimeout(() => (avisoOculto.value = false), 10 * 60_000);
}
onBeforeUnmount(() => clearTimeout(ocultarTimer));

function alMantenimiento(e) {
  if (auth.esSistema) return;
  mantenimiento.value = e.detail || 'El sistema está en mantenimiento.';
}
window.addEventListener('mantenimiento', alMantenimiento);

async function reintentar() {
  await auth.cargarConfig();
  if (!auth.config.mantenimiento?.activo) {
    mantenimiento.value = '';
    window.location.reload();
  }
}

// Al iniciar sesión se carga el perfil y la configuración.
watch(
  () => auth.autenticado,
  (autenticado) => {
    if (!autenticado) return;
    auth.refrescarPerfil();
    auth.cargarConfig().then(() => {
      fijarMinutosInactividad(auth.config.inactividadMinutos);
      if (auth.config.mantenimiento?.activo && !auth.esSistema) mantenimiento.value = auth.config.mantenimiento.mensaje;
    });
  },
  { immediate: true },
);

// El control de inactividad solo corre mientras hay sesión: arranca al iniciar sesión y se apaga al salir (a mano o por inactividad).
// No corre en las pantallas fijas de marca (/punto, /marcar): no usan la sesión y una tablet encendida todo el día no debe pedir «¿Sigue ahí?».
// El encargado de tienda tampoco se desconecta: la caja queda abierta durante su turno.
watch(
  () => [auth.autenticado, rutaLista.value, route.meta.sinInactividad === true, auth.esEncargadoTienda],
  ([autenticado, lista, exenta, encargado]) => {
    detener?.();
    detener = null;
    if (!autenticado || !lista || exenta || encargado) return;
    detener = iniciarControlInactividad(() => {
      auth.logout();
      router.push({ name: 'login', query: { expirada: '1' } });
    });
  },
  { immediate: true },
);

function alSesionInvalida() {
  if (!auth.autenticado) return;
  // El encargado de tienda sigue en su caja (con la venta que tenga a medias); solo se le pide confirmar la contraseña.
  if (auth.esEncargadoTienda) {
    // pos.js se carga solo cuando hace falta (el administrador no lo usa): se mira si hay una caja abierta para decirlo bien en el registro.
    import('./lib/pos.js').then(({ pos }) => auth.pasarASesionLocal(Boolean(pos.caja)), () => auth.pasarASesionLocal());
    return;
  }
  auth.logout();
  router.push({ name: 'login', query: { expirada: '1' } });
}
window.addEventListener('sesion-invalida', alSesionInvalida);

onBeforeUnmount(() => {
  detener?.();
  window.removeEventListener('sesion-invalida', alSesionInvalida);
  window.removeEventListener('mantenimiento', alMantenimiento);
});
</script>

<template>
  <!-- Las páginas crecen (flex-1) para que el pie quede siempre abajo, aunque haya poco contenido. -->
  <div class="flex min-h-screen flex-col">
    <router-view />
    <AppFooter />
  </div>
  <div v-if="version.nueva && enCaja && !avisoOculto" class="fixed inset-x-3 bottom-4 z-[115] mx-auto flex max-w-xl flex-col gap-2 rounded-2xl border border-blue-300 bg-blue-50 px-4 py-3 text-sm text-slate-900 shadow-lg sm:inset-x-auto sm:left-4 sm:mx-0" role="status">
    <p class="font-bold text-blue-800">Hay una actualización del sistema</p>
    <p>No se preocupe, puede seguir trabajando. Cuando termine de cobrar y no tenga clientes, toque «Actualizar». Antes de actualizar el sistema envía todo lo que falta, así no se pierde nada.</p>
    <p v-if="motivoNoActualiza" class="rounded-lg bg-amber-100 px-3 py-2 font-semibold text-amber-900" role="alert">{{ motivoNoActualiza }}</p>
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100" @click="masTarde">Más tarde</button>
      <button type="button" class="rounded-lg bg-blue-700 px-3 py-1.5 font-bold text-white hover:bg-blue-800 disabled:opacity-60" :disabled="actualizando" @click="actualizarCaja">{{ actualizando ? 'Enviando lo pendiente…' : 'Actualizar' }}</button>
    </div>
  </div>
  <div v-else-if="version.nueva && !enCaja" class="fixed inset-x-0 top-0 z-[115] flex flex-wrap items-center justify-center gap-3 bg-blue-700 px-4 py-2 text-center text-sm font-semibold text-white" role="status">
    <span>Hay una versión nueva del sistema. Actualice para evitar errores en pantallas que cambiaron.</span>
    <button type="button" class="rounded-lg bg-white px-3 py-1 font-bold text-blue-700 hover:bg-blue-50" @click="recargar">Actualizar ahora</button>
  </div>
  <AvisosGlobales />
  <PaletaBusqueda />
  <ConfirmarDialogo />
  <AvisoInactividad />
  <!-- Indicador de carga: barra fina arriba mientras algo espera respuesta y, si tarda, un aviso con salida. -->
  <div v-if="red.activas > 0" class="barra-carga" role="progressbar" aria-label="Cargando" />
  <div v-if="red.lentas > 0" class="fixed inset-x-3 bottom-4 z-[90] mx-auto flex max-w-md items-center justify-center gap-3 rounded-2xl border border-amber-600 bg-amber-500 px-4 py-3 text-sm font-semibold text-slate-900 shadow-lg" role="status">
    <span class="cargando-anillo size-5 shrink-0" aria-hidden="true" />
    <span>Está tardando más de lo normal. Revise su conexión a internet.</span>
    <button type="button" class="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-black" @click="recargar">Recargar</button>
  </div>
  <div v-else-if="red.error" class="fixed inset-x-3 bottom-4 z-[90] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-red-800 bg-red-700 px-4 py-3 text-sm font-semibold text-white shadow-lg" role="alert">
    <span>{{ red.error }}</span>
    <button type="button" class="rounded-lg px-2 py-1 font-semibold underline" @click="red.error = ''">Cerrar</button>
  </div>
  <div v-if="mantenimiento" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 px-4">
    <div class="card w-full max-w-sm text-center">
      <p class="mb-2 text-xl font-bold text-slate-900">Sistema en mantenimiento</p>
      <p class="mb-4 text-base text-slate-600">{{ mantenimiento }}</p>
      <button type="button" class="btn-primary w-full" @click="reintentar">Reintentar</button>
      <button type="button" class="mt-2 w-full text-sm text-slate-500 underline" @click="auth.logout(); mantenimiento = ''; router.push({ name: 'login' })">Salir</button>
    </div>
  </div>
</template>
