<script setup>
import Cargando from '../../components/Cargando.vue';
import { computed, onMounted, ref } from 'vue';
import { Users, Package, UserCog, ClipboardList, LayoutGrid, PackageSearch } from '@lucide/vue';
import { api, ApiError } from '../../lib/api.js';
import { useAuthStore } from '../../stores/auth.js';
import { formatearColones, formatearFecha } from '../../lib/format.js';
import VentasEmpresa from './inicio/VentasEmpresa.vue';
import VentasTiendas from './inicio/VentasTiendas.vue';
import AlertasUbicaciones from './inicio/AlertasUbicaciones.vue';
import CuentasPorCobrar from './inicio/CuentasPorCobrar.vue';
import VentasVendedores from './inicio/VentasVendedores.vue';
import MargenTiendas from './inicio/MargenTiendas.vue';
import ProductosMasVendidos from './inicio/ProductosMasVendidos.vue';

const auth = useAuthStore();
const resumen = ref({ pedidos: 0, clientes: 0, productos: 0, personal: 0 });
const error = ref('');

// Cada tarjeta solo se pide y se muestra si el usuario tiene el permiso
// correspondiente — un contador o asistente no debe ni intentar golpear
// /usuarios (exclusivo de administración) o ver la tarjeta de Personal.
// color/borde: mismo criterio visual que un panel de indicadores — cada
// tarjeta con su propio acento para distinguirlas de un vistazo.
const TARJETAS = [
  {
    icono: ClipboardList,
    etiqueta: 'Pedidos',
    clave: 'pedidos',
    to: { name: 'admin-pedidos' },
    permiso: 'pedidos.ver',
    endpoint: '/pedidos',
    borde: 'border-blue-600',
    color: 'text-blue-600',
  },
  {
    icono: Users,
    etiqueta: 'Clientes',
    clave: 'clientes',
    to: { name: 'admin-clientes' },
    permiso: 'clientes.gestionar',
    endpoint: '/clientes',
    borde: 'border-purple-600',
    color: 'text-purple-600',
  },
  {
    icono: Package,
    etiqueta: 'Inventario',
    clave: 'productos',
    to: { name: 'admin-inventario' },
    permiso: 'catalogo.gestionar',
    endpoint: '/catalogo/productos',
    borde: 'border-teal-600',
    color: 'text-teal-600',
  },
  {
    icono: UserCog,
    etiqueta: 'Accesos',
    clave: 'personal',
    to: { name: 'admin-accesos' },
    soloSistema: true,
    endpoint: '/usuarios',
    borde: 'border-amber-600',
    color: 'text-amber-600',
  },
];

const tarjetas = computed(() =>
  TARJETAS.filter((t) => {
    if (t.soloSistema) return auth.esSistema;
    return auth.tienePermiso(t.permiso);
  }),
);

onMounted(async () => {
  // Cada tarjeta se pide por separado: si una falla (ej. sin permiso para
  // ese endpoint) las demás igual se cargan en vez de dejar todo en 0.
  for (const t of tarjetas.value) {
    try {
      const datos = await api.get(t.endpoint);
      resumen.value[t.clave] = t.clave === 'personal' ? datos.filter((u) => u.rol === 'vendedor').length : datos.length;
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : 'No se pudo cargar el resumen.';
    }
  }
});

// --- Gráfico: ventas de los últimos 6 meses (contado vs crédito) --------
const pedidosTienda = ref(null);
const puedeVerPedidosTienda = auth.tienePermiso('pos.ver') && auth.moduloActivo('pos');
onMounted(async () => {
  if (!puedeVerPedidosTienda) return;
  try {
    pedidosTienda.value = await api.get('/pos/ordenes/resumen');
  } catch {
    /* el aviso es informativo */
  }
});
const irAPedidosTienda = () => sessionStorage.setItem('cb-pedidos-pestana', 'tiendas');
const puedeVerFacturas = auth.tienePermiso('facturacion.gestionar');
const puedeVerAlertas = auth.tienePermiso('inventario.ver') && auth.moduloActivo('inventario');
const puedeVerTiendas = auth.tienePermiso('pos.ver') && auth.moduloActivo('pos');

// --- Pedidos pendientes de alistar ---------------------------------------
// No existe (todavía) un estado digital de "alistado" — bodega marca la
// hoja impresa a mano. La mejor señal disponible hoy es: pedido activo
// que aún no se facturó (facturar es el momento en que este sistema
// considera la venta ya despachada/real).
const puedeVerPedidos = auth.tienePermiso('pedidos.ver');
const pedidosPorAlistar = ref([]);
const cargandoPedidos = ref(true);

async function cargarPedidosPorAlistar() {
  cargandoPedidos.value = true;
  try {
    const pedidos = await api.get('/pedidos');
    pedidosPorAlistar.value = pedidos.filter((p) => p.estado === 'activo' && !p.facturas?.length).slice(0, 8);
  } catch {
    // Informativo — no bloquea el resto del dashboard.
  } finally {
    cargandoPedidos.value = false;
  }
}

onMounted(() => {
  if (puedeVerPedidos) cargarPedidosPorAlistar();
});
</script>

<template>
  <div class="flex flex-col gap-6">
    <h1 class="text-xl font-bold text-slate-900">Resumen</h1>
    <p v-if="error" class="text-sm font-medium text-red-600">{{ error }}</p>

    <div class="card flex flex-col gap-4">
      <div class="flex items-center gap-2">
        <LayoutGrid class="size-5 text-slate-500" />
        <h2 class="text-base font-bold text-slate-900">Indicadores</h2>
      </div>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <router-link
          v-for="t in tarjetas"
          :key="t.clave"
          :to="t.to"
          class="flex flex-col gap-2 rounded-xl border-l-4 bg-slate-50 p-4 transition-colors hover:bg-slate-100"
          :class="t.borde"
        >
          <component :is="t.icono" class="size-5" :class="t.color" />
          <p class="text-2xl font-bold text-slate-900">{{ resumen[t.clave] }}</p>
          <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ t.etiqueta }}</p>
        </router-link>
      </div>
    </div>

    <!-- Pedidos de reposición de las tiendas -->
    <router-link v-if="pedidosTienda && (pedidosTienda.pendientes > 0 || pedidosTienda.enProceso > 0 || pedidosTienda.enCamino > 0)" :to="{ name: 'admin-pedidos' }" class="card flex items-center justify-between gap-3 border-l-4 border-blue-500 hover:bg-slate-50" @click="irAPedidosTienda">
      <div><p class="text-base font-bold text-slate-900">Pedidos de mercadería de las tiendas</p><p class="text-sm text-slate-600"><b>{{ pedidosTienda.pendientes }}</b> por revisar<span v-if="pedidosTienda.urgentes" class="font-semibold text-red-600"> ({{ pedidosTienda.urgentes }} urgente(s))</span> · {{ pedidosTienda.enProceso }} por alistar o enviar · {{ pedidosTienda.enCamino }} en camino</p></div>
      <span class="text-sm font-semibold text-blue-600 underline">Atender</span>
    </router-link>

    <VentasEmpresa v-if="puedeVerFacturas || puedeVerTiendas" />
    <VentasTiendas v-if="puedeVerTiendas" />
    <div v-if="puedeVerFacturas || puedeVerTiendas" class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <VentasVendedores v-if="puedeVerFacturas" />
      <MargenTiendas v-if="puedeVerTiendas" />
    </div>
    <ProductosMasVendidos />
    <AlertasUbicaciones v-if="puedeVerAlertas" />
    <CuentasPorCobrar v-if="puedeVerFacturas" />

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <!-- Pedidos pendientes de alistar -->
      <div v-if="puedeVerPedidos" class="card flex flex-col gap-4 lg:col-span-2">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <PackageSearch class="size-5 text-purple-600" />
            <h2 class="text-base font-bold text-slate-900">Pedidos pendientes de alistar</h2>
          </div>
          <router-link :to="{ name: 'admin-pedidos' }" class="text-sm font-semibold text-blue-600 underline">Ver todos</router-link>
        </div>
        <p class="-mt-2 text-xs text-slate-500">Pedidos activos que todavía no se facturaron.</p>

        <Cargando v-if="cargandoPedidos" texto="Cargando…" compacto />
        <p v-else-if="pedidosPorAlistar.length === 0" class="text-sm text-slate-500">No hay pedidos pendientes de alistar.</p>
        <ul v-else class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <li v-for="p in pedidosPorAlistar" :key="p.id">
            <router-link
              :to="{ name: 'pedido-detalle', params: { id: p.id } }"
              class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"
            >
              <div>
                <p class="text-sm font-semibold text-slate-900">
                  Orden #{{ p.numeroOrden }} — {{ p.cliente?.nombre ?? p.clientePendiente?.nombre ?? 'Cliente sin nombre' }}
                </p>
                <p class="text-sm text-slate-500">{{ formatearFecha(p.fecha) }} · {{ p.vendedor?.nombre }}</p>
              </div>
              <p class="text-sm font-bold text-slate-900">{{ formatearColones(p.total) }}</p>
            </router-link>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>
