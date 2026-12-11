<script setup>
import { confirmar } from '../../lib/confirmar.js';
import CampoClave from '../../components/CampoClave.vue';
import CambiarVista from '../../layout/CambiarVista.vue';
import CambiarTema from '../../layout/CambiarTema.vue';
import { descargarCsv, fechaArchivo } from '../../lib/csv.js';
import { registrarActividad } from '../../lib/actividad.js';
import { normalizarParaImpresora } from '../../lib/textoImpresion.js';
import { UNIDADES, nombreUnidad, textoCantidad, textoTotales } from '../../lib/unidades.js';
import { cambiarUnidades, unidadDe } from '../../lib/pos.js';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Banknote, Barcode, Boxes, Cloud, Download, CloudOff, CircleCheck, FlaskConical, CreditCard, Info, KeyRound, Landmark, LogOut, Minus, PackagePlus, Plus, Printer, Receipt, RefreshCw, ScanBarcode, Smartphone, Trash2, Truck, TriangleAlert, Wallet, X } from '@lucide/vue';
import logoMenu from '../../logo/logo-menu.png';
import { useAuthStore } from '../../stores/auth.js';
import { api, ApiError } from '../../lib/api.js';
import { fechaHoyISO, formatearColones, formatearFechaHora } from '../../lib/format.js';
import { fechaDeReferenciaSinpe } from '../../lib/sinpe.js';
import {
  cuentaVenta, abrirCaja, terminarCajaPrueba, alertasLocales, buscar, buscarExacto, cambiarTienda, esVendible, cerrarCaja, cobrar, descargarCatalogo, detenerPos, efectivoEsperado, elegirTienda, movimientosDeCaja, registrarMovimiento, registrarClienteCaja, registrarProveedorCaja, buscarTiqueteNota, crearNotaCredito,
  BILLETES, MONEDAS, OTROS_MEDIOS, totalesDeCierre, guardarDosCopiasTarjeta, guardarImprimirAuto, redondearTotal, iniciarPos, minimoDe, ajustesPorEnviar, ajustesRechazados, desdeUltimoRespaldo, entradasPorEnviar, entradasRechazadas, reintentarEntradas, guardarConteo, respaldar, restaurar, reintentarAjustes, recepcionPendiente, recepcionesPorEnviar, recepcionesRechazadas, reintentarRecepciones, numeroTexto, pendientes, pos, rechazadas, reintentarRechazadas, resumenTurno, sincronizar, stockDe, sugerenciasPedido, ordenesPendientes,
} from '../../lib/pos.js';
import { listaEsperada, NOMBRE_LISTA, pisoRebajo, precioDeLista, PROMO_MINIMO_PARES_POR_DEFECTO } from '../../lib/precios-pos.js';
import TiquetePos from './TiquetePos.vue';
import NotaCreditoPos from './NotaCreditoPos.vue';
import CierrePos from './CierrePos.vue';
import ListaDiaPos from './ListaDiaPos.vue';
import EntradaFacturaPanel from './EntradaFacturaPanel.vue';
import ComprobanteEntradaPos from './ComprobanteEntradaPos.vue';
import LibroDiarioPanel from './LibroDiarioPanel.vue';
import LibroDiarioPos from './LibroDiarioPos.vue';
import PedidoReposicion from './PedidoReposicion.vue';

const auth = useAuthStore();
const router = useRouter();
const cajero = computed(() => ({ id: auth.usuario.id, nombre: auth.usuario.nombre }));
const ETIQUETA_ROL = { encargado_tienda: 'Encargado de tienda', administracion: 'Administración', gerente_general: 'Gerente general', sistema: 'Administrador del sistema' };

// Solo el administrador del sistema. Para practicar sin molestar a nadie se usa una CAJA DE PRUEBA: solo esa caja trabaja con la copia del
// inventario y las demás siguen vendiendo lo real. El modo de prueba general (todas las cajas) se enciende desde el panel; aquí solo se apaga.
const cambiandoPrueba = ref(false);
async function alternarModoPrueba() {
  const texto = '¿Apagar el modo de prueba de TODAS las cajas? Se borra la copia del inventario y TODO lo que se hizo con ella: ventas de práctica, pedidos, existencias, cajas de prueba y sus asientos. Lo real no se toca.';
  if (!(await confirmar(texto, { aceptar: 'Sí, apagar y borrar todo', peligro: true }))) return;
  cambiandoPrueba.value = true;
  try {
    await api.patch('/pos/configuracion', { modoPrueba: false });
    await descargarCatalogo();
  } catch (err) {
    avisar(err instanceof ApiError ? err.message : 'No se pudo cambiar el modo de prueba.');
  } finally {
    cambiandoPrueba.value = false;
  }
}
async function terminarPrueba() {
  if (!(await confirmar('¿Terminar la caja de prueba? Se borra la caja y TODO lo que se hizo en ella (ventas de práctica, pedidos, facturas de compra y existencias de la copia). Las demás cajas y lo real no se tocan.', { aceptar: 'Sí, terminar y borrar', peligro: true }))) return;
  cambiandoPrueba.value = true;
  try {
    await terminarCajaPrueba();
    ultimaVenta.value = null;
    panel.value = '';
    avisar('Caja de prueba terminada: todo lo que generó se borró.');
  } catch (err) {
    avisar(err instanceof Error ? err.message : 'No se pudo terminar la caja de prueba.');
  } finally {
    cambiandoPrueba.value = false;
  }
}
async function abrirPrueba() {
  errorCaja.value = '';
  cambiandoPrueba.value = true;
  try {
    await abrirCaja(Number(fondo.value || 0), cajero.value, true);
    fondo.value = '';
    panel.value = '';
    avisar('Caja de prueba abierta: solo esta caja practica; las demás siguen en real.');
  } catch (err) {
    errorCaja.value = err instanceof Error ? err.message : 'No se pudo abrir la caja de prueba.';
  } finally {
    cambiandoPrueba.value = false;
  }
}

// Lo que hay en esta tienda (con existencias o con mínimo definido) y el panel de inventario.
const enTienda = computed(() => (pos.catalogo?.variantes ?? []).filter((v) => stockDe(v.varianteId) > 0 || minimoDe(v.varianteId) > 0));
const invTexto = ref('');
const invTodo = ref(false);
const invFilas = computed(() => {
  const base = invTexto.value.trim() ? buscar(invTexto.value, 500, true) : pos.catalogo?.variantes ?? [];
  return [...base].filter((v) => invTodo.value || stockDe(v.varianteId) > 0 || minimoDe(v.varianteId) > 0).sort((a, b) => a.codigo.localeCompare(b.codigo) || a.color.localeCompare(b.color)).slice(0, 150);
});
// Cambiar la unidad de venta (par, pieza, juego…) desde el inventario: de un producto o de todo lo que se ve con la búsqueda. Pide el permiso de inventario.
const unidadMasiva = ref('pieza');
const cambiandoUnidad = ref(false);
async function ponerUnidad(filas, unidad) {
  const cambian = filas.filter((v) => unidadDe(v.varianteId) !== unidad);
  if (!cambian.length) return avisar(`Todo lo que se ve ya está en «${nombreUnidad(unidad, 1)}».`);
  const texto = cambian.length === 1
    ? `¿Cambiar la unidad de ${cambian[0].codigo} ${cambian[0].color} a «${nombreUnidad(unidad, 1)}»?\nLa unidad es del producto y vale para todas las tiendas. No cambia las existencias ni los precios.`
    : `¿Cambiar la unidad de ${cambian.length} productos a «${nombreUnidad(unidad, 1)}»?\nLa unidad es de cada producto y vale para todas las tiendas. No cambia las existencias ni los precios.`;
  if (!(await confirmar(texto, { aceptar: 'Sí, cambiar' }))) return;
  cambiandoUnidad.value = true;
  try {
    await cambiarUnidades(cambian.map((v) => v.varianteId), unidad);
    avisar(`Listo: ${cambian.length === 1 ? 'el producto pasó' : `${cambian.length} productos pasaron`} a «${nombreUnidad(unidad, 1)}».`);
  } catch (err) {
    avisar(err instanceof Error ? err.message : 'No se pudo cambiar la unidad.');
  } finally {
    cambiandoUnidad.value = false;
  }
}
// El selector de cada fila: si se cancela o falla, vuelve a mostrar la unidad que tiene el producto.
async function cambiarUnaUnidad(v, ev) {
  const selector = ev.target;
  await ponerUnidad([v], selector.value);
  selector.value = unidadDe(v.varianteId);
}
const invTotales = computed(() => textoTotales(invFilas.value.map((v) => ({ unidad: unidadDe(v.varianteId), cantidad: Math.max(stockDe(v.varianteId), 0) }))));
// La administración puede ir directo a ponerle precio a lo que ya está en la tienda.
function irAPrecios() {
  try {
    sessionStorage.setItem('cb-tienda-pestana', 'inventario');
    sessionStorage.setItem('cb-tienda-inventario', 'productos');
  } catch {
    /* sin sessionStorage solo abre la primera pestaña */
  }
  router.push({ name: 'admin-tienda' });
}

// ---- Informes en CSV (se arman con lo guardado en esta computadora, así que funcionan sin internet)
const ZONA_CR = 'America/Costa_Rica';
const diaCR = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: ZONA_CR });
const horaCR = (d) => new Date(d).toLocaleTimeString('es-CR', { timeZone: ZONA_CR, hour: '2-digit', minute: '2-digit', hour12: false });
// Rango de fechas (AAAA-MM-DD, día de Costa Rica). Vacío = sin límite. Los botones rápidos solo llenan estos dos campos.
const informeDesde = ref(diaCR(Date.now()));
const informeHasta = ref(diaCR(Date.now()));
const PERIODOS = [['hoy', 'Hoy'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['todo', 'Todo lo guardado']];
function elegirPeriodo(p) {
  const hoy = diaCR(Date.now());
  const atras = (n) => diaCR(Date.now() - n * 86_400_000);
  informeHasta.value = hoy;
  informeDesde.value = p === 'todo' ? '' : p === 'hoy' ? hoy : atras(Number(p) - 1);
}
const periodoElegido = computed(() => PERIODOS.find(([p]) => {
  const antes = { desde: informeDesde.value, hasta: informeHasta.value };
  const hoy = diaCR(Date.now());
  const esperado = p === 'todo' ? { desde: '', hasta: hoy } : { desde: p === 'hoy' ? hoy : diaCR(Date.now() - (Number(p) - 1) * 86_400_000), hasta: hoy };
  return antes.desde === esperado.desde && antes.hasta === esperado.hasta;
})?.[0] ?? '');
const rangoInvalido = computed(() => Boolean(informeDesde.value && informeHasta.value && informeDesde.value > informeHasta.value));
const ventasInforme = computed(() => {
  if (rangoInvalido.value) return [];
  return pos.ventas
    .filter((v) => (v.ubicacionId ?? pos.tienda?.id) === pos.tienda?.id && (!informeDesde.value || diaCR(v.fecha) >= informeDesde.value) && (!informeHasta.value || diaCR(v.fecha) <= informeHasta.value))
    .sort((a, b) => a.numero - b.numero);
});
function exportarVentas() {
  const filas = [];
  for (const v of ventasInforme.value) v.lineas.forEach((l, i) => filas.push({ v, l, primera: i === 0 }));
  const columnas = [
    ['Tiquete', (f) => numeroTexto(f.v)],
    ['Fecha', (f) => diaCR(f.v.fecha)],
    ['Hora', (f) => horaCR(f.v.fecha)],
    ['Cajero', (f) => f.v.cajero],
    ['Cliente', (f) => f.v.clienteNombre ?? ''],
    ['Cédula', (f) => f.v.clienteCedula ?? ''],
    ['Estado', (f) => (f.v.anulada ? 'Anulado' : 'Vigente')],
    ['Prueba', (f) => !!f.v.esPrueba],
    ['Código', (f) => f.l.codigo],
    ['Producto', (f) => f.l.nombre],
    ['Color', (f) => f.l.color],
    ['Lista de precio', (f) => ({ detalle: 'Precio normal', promo: 'Promoción', mayorista: 'Mayorista' })[f.l.lista] ?? 'Precio normal'],
    ['Cantidad', (f) => f.l.cantidad],
    ['Precio unitario', (f) => f.l.precioUnitario],
    ['Subtotal', (f) => f.l.subtotal],
    ['Total del tiquete (solo en su primera línea)', (f) => (f.primera ? f.v.total : '')],
    ['Formas de pago', (f) => f.v.pagos.map((p) => ETIQUETA[p.medio] ?? p.medio).join(' + ')],
    ['Cobrado sin internet', (f) => !!f.v.sinConexion],
    ['Enviado al sistema', (f) => !!f.v.enviada],
  ];
  const rango = informeDesde.value || informeHasta.value ? `${informeDesde.value || 'inicio'}-a-${informeHasta.value || 'hoy'}` : 'todo';
  descargarCsv(`ventas-${pos.tienda.codigo}-${rango}`, columnas, filas);
  avisar(`Se descargó el informe de ventas (${ventasInforme.value.length} tiquete(s)).`);
}
function exportarInventario() {
  const estado = (v) => (stockDe(v.varianteId) <= 0 ? 'Agotado' : minimoDe(v.varianteId) > 0 && stockDe(v.varianteId) <= minimoDe(v.varianteId) ? 'Bajo' : 'Normal');
  const columnas = [
    ['Tienda', () => pos.tienda.nombre],
    ['Código', (v) => v.codigo],
    ['Producto', (v) => v.nombre],
    ['Color', (v) => v.color],
    ['Código de barras', (v) => v.codigoBarras ?? ''],
    ['Existencia en tienda', (v) => stockDe(v.varianteId)],
    ['Mínimo', (v) => minimoDe(v.varianteId)],
    ['Estado', estado],
    ['Precio de tienda', (v) => (esVendible(v) ? v.precio : '')],
    ['Prueba', (v) => !!v.prueba],
  ];
  descargarCsv(`inventario-${pos.tienda.codigo}-${fechaArchivo()}`, columnas, invFilas.value);
  avisar(`Se descargó el inventario (${invFilas.value.length} producto(s)).`);
}

// ---- Cambiar el inventario (entradas por factura y ajustes que suben o bajan): solo quien tiene el permiso de inventario de las tiendas.
// El servidor lo vuelve a comprobar; esto solo decide qué botones se muestran. Queda en el kardex y en la bitácora del sistema.
const puedeInventario = computed(() => auth.tienePermiso('pos.inventario'));
const contando = ref(false);
const conteo = ref({});
const notaConteo = ref('');
const errorConteo = ref('');
const guardandoConteo = ref(false);
const diferenciaConteo = (v) => Math.round(Number(conteo.value[v.varianteId])) - stockDe(v.varianteId);
const lineasConteo = computed(() => Object.entries(conteo.value).filter(([, c]) => c !== '' && c !== undefined && c !== null && Number.isFinite(Number(c))).map(([varianteId]) => ({ varianteId, cantidad: diferenciaConteo({ varianteId }) })));
const paresSuben = computed(() => lineasConteo.value.filter((l) => l.cantidad > 0).reduce((a, l) => a + l.cantidad, 0));
const paresBajan = computed(() => lineasConteo.value.filter((l) => l.cantidad < 0).reduce((a, l) => a - l.cantidad, 0));
const textoSuben = computed(() => textoTotales(lineasConteo.value.filter((l) => l.cantidad > 0).map((l) => ({ unidad: unidadDe(l.varianteId), cantidad: l.cantidad }))));
const textoBajan = computed(() => textoTotales(lineasConteo.value.filter((l) => l.cantidad < 0).map((l) => ({ unidad: unidadDe(l.varianteId), cantidad: -l.cantidad }))));
const conteoValido = computed(() => (paresSuben.value > 0 || paresBajan.value > 0) && notaConteo.value.trim().length >= 3);
function empezarConteo() {
  conteo.value = {};
  notaConteo.value = '';
  errorConteo.value = '';
  invTodo.value = true;
  contando.value = true;
}
async function guardarElConteo() {
  errorConteo.value = '';
  guardandoConteo.value = true;
  try {
    await guardarConteo(lineasConteo.value.filter((l) => l.cantidad !== 0), notaConteo.value);
    avisar(`Ajuste guardado${paresSuben.value ? `: se sumaron ${textoSuben.value}` : ''}${paresBajan.value ? `${paresSuben.value ? ' y' : ':'} se restaron ${textoBajan.value}` : ''}.`);
    contando.value = false;
    conteo.value = {};
  } catch (err) {
    errorConteo.value = err instanceof Error ? err.message : 'No se pudo guardar el ajuste.';
  } finally {
    guardandoConteo.value = false;
  }
}
// ---- Entrar de nuevo con internet (la sesión se confirmó sin internet o venció con la caja abierta)
const mostrarReauth = ref(false);
const claveReauth = ref('');
const errorReauth = ref('');
const reautenticando = ref(false);
const faltaConfirmar = computed(() => auth.sesionLocal && pos.enLinea);
watch(faltaConfirmar, async (falta) => {
  if (!falta) return;
  if (await auth.reautenticarSilencioso()) {
    await sincronizar();
    await descargarCatalogo();
  }
}, { immediate: true });
async function confirmarClave() {
  errorReauth.value = '';
  reautenticando.value = true;
  try {
    await auth.reautenticar(claveReauth.value);
    claveReauth.value = '';
    mostrarReauth.value = false;
    await sincronizar();
    await descargarCatalogo();
  } catch (err) {
    errorReauth.value = err instanceof Error ? err.message : 'No se pudo confirmar la contraseña.';
  } finally {
    reautenticando.value = false;
  }
}

// ---- Respaldo de seguridad (por si se borran los datos del navegador)
const restauradoMsg = ref('');
const porEnviarTotal = computed(() => pendientes.value.length + ordenesPendientes.value.length + recepcionesPorEnviar.value.length + ajustesPorEnviar.value.length + entradasPorEnviar.value.length);
async function guardarRespaldo() {
  const r = await respaldar();
  avisar(`Respaldo guardado en la carpeta de descargas (${r.ventas} venta(s), ${r.cajas} caja(s), ${r.ordenes} pedido(s)).`);
}
async function alElegirRespaldo(e) {
  const archivo = e.target.files?.[0];
  e.target.value = '';
  if (!archivo) return;
  try {
    const nuevos = await restaurar(await archivo.text());
    restauradoMsg.value = nuevos ? `Se recuperaron ${nuevos} registro(s) del respaldo. Se enviarán al sistema cuando haya internet.` : 'El respaldo no trae nada nuevo: todo eso ya estaba en esta computadora.';
  } catch (err) {
    restauradoMsg.value = err instanceof Error ? err.message : 'No se pudo restaurar el respaldo.';
  }
}

// ---- Tienda de esta terminal
const tiendas = ref([]);
const errorTienda = ref('');
async function cargarTiendas() {
  errorTienda.value = '';
  try {
    tiendas.value = await api.get('/pos/tiendas');
  } catch (err) {
    errorTienda.value = err instanceof ApiError ? err.message : 'No se pudo leer la lista de tiendas. Se necesita internet la primera vez.';
  }
}

// ---- Búsqueda y tiquete
const texto = ref('');
const entrada = ref(null);
const carrito = ref([]);
// Se busca en todo lo que hay en la tienda; lo que no tiene precio de tienda se ve pero no se puede vender.
const resultados = computed(() => [...buscar(texto.value, 24, true)].sort((a, b) => Number(esVendible(b)) - Number(esVendible(a))));
const subtotalCarrito = computed(() => Math.round(carrito.value.reduce((a, l) => a + l.precio * l.cantidad, 0) * 100) / 100);
const total = computed(() => redondearTotal(subtotalCarrito.value));
const redondeoCarrito = computed(() => Math.round((total.value - subtotalCarrito.value) * 100) / 100);
const pares = computed(() => carrito.value.reduce((a, l) => a + l.cantidad, 0));
const textoCarrito = computed(() => textoTotales(carrito.value.map((l) => ({ unidad: unidadDe(l.varianteId), cantidad: l.cantidad }))));
// Lo más vendido en esta caja (ventas guardadas en la terminal, así funciona sin internet). Sin productos de prueba ni ventas anuladas.
const masVendidos = computed(() => {
  const vendidos = new Map();
  for (const v of pos.ventas) {
    if (v.anulada || v.esPrueba) continue;
    for (const l of v.lineas) vendidos.set(l.varianteId, (vendidos.get(l.varianteId) ?? 0) + Number(l.cantidad));
  }
  return (pos.catalogo?.variantes ?? [])
    .filter((x) => esVendible(x) && !x.prueba && vendidos.has(x.varianteId))
    .map((x) => ({ ...x, vendidos: vendidos.get(x.varianteId) }))
    .sort((a, b) => b.vendidos - a.vendidos || a.codigo.localeCompare(b.codigo))
    .slice(0, 12);
});
const aviso = ref('');
let avisoTimer = null;
function avisar(m) {
  aviso.value = m;
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => (aviso.value = ''), 4000);
}

// ---- Cliente del tiquete y listas de precio (promoción y mayorista)
const cliente = ref(null); // { id, nombre, cedula, esMayorista } o null = cliente general
const buscarCliente = ref('');
const clientesCoinciden = computed(() => {
  const t = buscarCliente.value.trim().toLowerCase();
  if (!t) return [];
  return (pos.catalogo?.clientes ?? []).filter((c) => `${c.nombre} ${c.cedula}`.toLowerCase().includes(t)).slice(0, 8);
});
const minimoPromo = computed(() => pos.catalogo?.promoMinimoPares ?? PROMO_MINIMO_PARES_POR_DEFECTO);
// Los datos de precio de una línea, con el mismo formato que usa precios-pos.js.
const datosPrecio = (l) => ({ precio: l.precioTienda, precio2: l.precio2, precio3: l.precio3, aplicaPromo: l.aplicaPromo, aplicaMayorista: l.aplicaMayorista, promoMinimo: l.promoMinimo });
// Un código agrupa todos sus colores. Con un catálogo viejo (sin productoId) se usa el código.
const claveCodigo = (l) => l.productoId ?? l.codigo;
const puedeLista = (l) => (l.aplicaPromo && l.precio2 != null) || (l.aplicaMayorista && l.precio3 != null);
// Vuelve a poner el precio de cada línea según su lista, el cliente y los pares de cada código. Se llama cada vez que cambia el tiquete.
function recalcular() {
  const mayorista = Boolean(cliente.value?.esMayorista);
  const paresPorCodigo = {};
  for (const l of carrito.value) paresPorCodigo[claveCodigo(l)] = (paresPorCodigo[claveCodigo(l)] ?? 0) + l.cantidad;
  for (const l of carrito.value) {
    const lista = listaEsperada(datosPrecio(l), paresPorCodigo[claveCodigo(l)] ?? 0, mayorista, l.normal, minimoPromo.value);
    if (lista === 'detalle') {
      // Solo el precio normal admite rebajo: se calcula sobre el precio de tienda.
      const precio = l.rebaja > 0 ? Math.round(l.precioTienda * (1 - l.rebaja / 100)) : l.precioTienda;
      if (l.lista !== lista) l.lista = lista;
      if (l.precio !== precio) l.precio = precio;
    } else {
      if (l.rebaja !== 0) l.rebaja = 0;
      if (l.lista !== lista) l.lista = lista;
      const precio = precioDeLista(datosPrecio(l), lista, mayorista);
      if (l.precio !== precio) l.precio = precio;
    }
  }
}
// ---- Registrar un cliente nuevo desde la caja (sobre todo mayoristas)
const formCliente = ref(false);
const nuevoCliente = reactive({ nombre: '', tipoIdentificacion: '01', cedula: '', telefono: '', email: '', esMayorista: true });
const errorCliente = ref('');
const guardandoCliente = ref(false);
function abrirFormCliente() {
  errorCliente.value = '';
  Object.assign(nuevoCliente, { nombre: buscarCliente.value.trim(), cedula: /^\d[\d-]*$/.test(buscarCliente.value.trim()) ? buscarCliente.value.trim() : '' });
  formCliente.value = true;
}
async function guardarCliente() {
  errorCliente.value = '';
  if (nuevoCliente.nombre.trim().length < 2) return (errorCliente.value = 'Escriba el nombre del cliente.');
  if (nuevoCliente.cedula.trim().length < 4) return (errorCliente.value = 'Escriba la cédula (al menos 4 caracteres).');
  if (nuevoCliente.telefono.trim().length < 4) return (errorCliente.value = 'Escriba el teléfono.');
  if (!/^\S+@\S+\.\S+$/.test(nuevoCliente.email.trim())) return (errorCliente.value = 'Escriba un correo válido (lo pide la factura electrónica).');
  guardandoCliente.value = true;
  try {
    const c = await registrarClienteCaja({ ...nuevoCliente, nombre: nuevoCliente.nombre.trim(), cedula: nuevoCliente.cedula.trim(), telefono: nuevoCliente.telefono.trim(), email: nuevoCliente.email.trim() });
    formCliente.value = false;
    elegirCliente({ id: c.id, nombre: c.nombre, cedula: c.cedula, esMayorista: c.esMayorista });
    avisar(`Cliente registrado: ${c.nombre}.`);
  } catch (err) {
    errorCliente.value = err instanceof Error ? err.message : 'No se pudo registrar el cliente.';
  } finally {
    guardandoCliente.value = false;
  }
}
function elegirCliente(c) {
  cliente.value = c;
  buscarCliente.value = '';
  recalcular();
}
function quitarCliente() {
  cliente.value = null;
  recalcular();
}
function alternarNormal(l) {
  l.normal = !l.normal;
  recalcular();
}
// Deja el tiquete y el cliente en blanco (después de cobrar, al vaciar o al cerrar la caja).
function limpiarTiquete() {
  carrito.value = [];
  cliente.value = null;
  buscarCliente.value = '';
}
// Pares que faltan para que el producto entre en la promoción (si ya está en promo o es de mayorista, no falta nada).
function faltanParaPromo(l) {
  if (!l.aplicaPromo || l.precio2 == null || l.lista !== 'detalle' || l.normal) return 0;
  const pares = carrito.value.filter((x) => claveCodigo(x) === claveCodigo(l)).reduce((a, x) => a + x.cantidad, 0);
  return Math.max(0, (l.promoMinimo > 0 ? l.promoMinimo : minimoPromo.value) - pares);
}

function agregar(v) {
  if (!esVendible(v)) return avisar(`${v.codigo} ${v.color} está en la tienda pero todavía no tiene precio de tienda: avise a la administración para poder venderlo.`);
  const existente = carrito.value.find((l) => l.varianteId === v.varianteId);
  if (existente) existente.cantidad += 1;
  else {
    if (carrito.value.length && carrito.value.some((l) => !!l.prueba !== !!v.prueba)) return avisar('No se pueden mezclar productos de PRUEBA con productos reales en el mismo tiquete. Termine o borre el tiquete actual.');
    carrito.value.push({ varianteId: v.varianteId, productoId: v.productoId, codigo: v.codigo, nombre: v.nombre, color: v.color, precio: v.precio, precioTienda: v.precio, precio2: v.precio2 ?? null, precio3: v.precio3 ?? null, aplicaPromo: !!v.aplicaPromo, aplicaMayorista: !!v.aplicaMayorista, promoMinimo: v.promoMinimo ?? null, lista: 'detalle', normal: false, piso: Number(v.piso) || 0, rebajoMaxPct: Number(v.rebajoMaxPct) || 0, rebaja: 0, cantidad: 1, prueba: !!v.prueba });
  }
  recalcular();
  if (stockDe(v.varianteId) - (carrito.value.find((l) => l.varianteId === v.varianteId)?.cantidad ?? 0) < 0) avisar(`${v.codigo} ${v.color}: según el sistema no hay existencias suficientes. Puede venderlo igual y revisar el conteo después.`);
  texto.value = '';
  entrada.value?.focus();
}

function alEnter() {
  const exacto = buscarExacto(texto.value);
  if (exacto) return agregar(exacto);
  if (resultados.value.length === 1) return agregar(resultados.value[0]);
  if (!resultados.value.length && texto.value.trim()) avisar('No se encontró ese producto. Pruebe con otra parte del nombre o del código.');
}

function cambiarCantidad(l, d) {
  l.cantidad = Math.max(1, l.cantidad + d);
  recalcular();
}
// Rebaja por porcentaje sobre el precio de tienda, hasta el máximo del producto. Nunca por debajo del costo (el piso).
function cambiarRebaja(l, texto) {
  if (l.lista !== 'detalle') return avisar(`${l.codigo} ${l.color} va a ${NOMBRE_LISTA[l.lista].toLowerCase()}: el rebajo solo se hace sobre el precio normal. Use «Cobrar a precio normal» si quiere rebajarlo.`);
  const pct = Math.round(Number(String(texto).replace(',', '.')) || 0);
  if (pct < 0) return avisar('La rebaja no puede ser negativa.');
  if (pct > l.rebajoMaxPct) return avisar(l.rebajoMaxPct ? `${l.codigo} ${l.color}: el rebajo máximo para este producto es ${l.rebajoMaxPct} %.` : `${l.codigo} ${l.color} no tiene rebajo en caja.`);
  const nuevo = Math.round(l.precioTienda * (1 - pct / 100));
  // El mínimo no se muestra: puede ser el costo, y el cajero no lo ve.
  if (nuevo < pisoRebajo(datosPrecio(l), l.piso)) return avisar(`${l.codigo} ${l.color}: esa rebaja deja el precio por debajo del mínimo permitido. Baje el porcentaje.`);
  const anterior = l.precio;
  l.rebaja = pct;
  recalcular();
  if (pct > 0) void registrarActividad('rebaja_en_caja', `Rebaja de ${pct} % en ${l.codigo} ${l.color}: ${formatearColones(anterior)} → ${formatearColones(l.precio)}`);
}
function quitar(l) {
  void registrarActividad('linea_quitada', `Quitó ${l.cantidad} × ${l.codigo} ${l.color} (${formatearColones(l.precio * l.cantidad)}) del tiquete antes de cobrar`);
  carrito.value = carrito.value.filter((x) => x !== l);
  recalcular();
  entrada.value?.focus();
}
async function vaciar() {
  if (carrito.value.length && await confirmar('¿Vaciar el tiquete?')) {
    void registrarActividad('tiquete_vaciado', `Vació el tiquete sin cobrar: ${textoCarrito.value}, ${formatearColones(total.value)}`);
    limpiarTiquete();
  }
  entrada.value?.focus();
}

// ---- Cobro
const cobrando = ref(false);
const pagos = ref([]);
const errorCobro = ref('');
const guardando = ref(false);
const MEDIOS = [
  ['efectivo', 'Efectivo', Banknote],
  ['tarjeta', 'Tarjeta', CreditCard],
  ['sinpe', 'SINPE Móvil', Smartphone],
  ['transferencia', 'Transferencia', Landmark],
  ['nota_credito', 'Nota de crédito', Receipt],
];
// Qué tiene que hacer la persona según cómo paga el cliente (en palabras sencillas).
const INSTRUCCION = {
  efectivo: ['Cobre en efectivo', ['Reciba el dinero del cliente.', 'Escriba cuánto le dieron (o toque el billete).', 'Dé el VUELTO que le indica el sistema y entregue el tiquete.']],
  tarjeta: ['Cobre en el datáfono', ['Cobre el monto en el datáfono.', 'Si dice APROBADO, escriba abajo el número del voucher.', 'Toque CONFIRMAR COBRO. Si lo RECHAZÓ, NO confirme: pida otra forma de pago.']],
  sinpe: ['Cobro por SINPE Móvil', ['Pídale al cliente que haga el SINPE por el monto exacto.', 'Revise en SU celular que el dinero YA LLEGÓ.', 'Solo entonces toque CONFIRMAR COBRO.']],
  nota_credito: ['Pago con nota de crédito', ['Escriba el código de la nota (por ejemplo NC-T01-000001).', 'Revise que tenga saldo suficiente para el monto.', 'Solo entonces toque CONFIRMAR COBRO.']],
  transferencia: ['Cobro por transferencia', ['Pídale al cliente que haga la transferencia por el monto exacto.', 'Revise que el dinero YA LLEGÓ a la cuenta.', 'Solo entonces toque CONFIRMAR COBRO.']],
};
const dividido = ref(false);
// El botón de confirmar dice con qué medio se va a anotar el cobro, para que se vea antes de tocarlo.
const textoConfirmar = computed(() => {
  const medios = [...new Set(pagos.value.map((p) => p.medio).filter(Boolean))];
  if (!medios.length || pagos.value.some((p) => !p.medio)) return 'ELIJA CÓMO PAGA EL CLIENTE';
  const nombres = medios.map((m) => (MEDIOS.find((x) => x[0] === m)?.[1] ?? m).toUpperCase());
  return `CONFIRMAR COBRO EN ${nombres.join(' + ')} (F12)`;
});
function elegirMedio(m) {
  const p = pagos.value[0];
  p.medio = m;
  p.recibido = '';
  p.referencia = '';
  errorCobro.value = '';
}
const pagado = computed(() => Math.round(pagos.value.reduce((a, p) => a + (Number(p.monto) || 0), 0) * 100) / 100);
const faltante = computed(() => Math.round((total.value - pagado.value) * 100) / 100);
const vuelto = computed(() => pagos.value.filter((p) => p.medio === 'efectivo' && p.recibido !== '' && p.recibido !== null).reduce((a, p) => a + Math.max(0, Number(p.recibido) - Number(p.monto)), 0));

function abrirCobro() {
  if (!carrito.value.length) return;
  if (!pos.caja) {
    panel.value = 'caja';
    return;
  }
  errorCobro.value = '';
  // Sin medio marcado: la persona tiene que tocar cómo paga el cliente (antes abría en efectivo y los cobros con tarjeta quedaban como efectivo).
  pagos.value = [{ medio: '', monto: total.value, referencia: '', recibido: '' }];
  dividido.value = false;
  cobrando.value = true;
}
function agregarPago(medio) {
  pagos.value.push({ medio, monto: Math.max(0, faltante.value), referencia: '', recibido: '' });
}
function quitarPago(i) {
  pagos.value.splice(i, 1);
}
function billete(p, v) {
  p.recibido = v;
}
const RAPIDOS = [1000, 2000, 5000, 10000, 20000, 50000];

// Nombre del tiquete (vigente, de esta terminal) que ya trae ese número de voucher; sirve para avisar si se repite.
function tiqueteConVoucher(ref, medio = 'tarjeta') {
  const r = String(ref ?? '').trim();
  if (!r) return null;
  const v = pos.ventas.find((x) => !x.anulada && !x.esPrueba && x.pagos?.some((p) => p.medio === medio && String(p.referencia ?? '').trim() === r));
  return v ? numeroTexto(v) : null;
}
async function confirmarCobro() {
  errorCobro.value = '';
  for (const p of pagos.value) {
    if (!p.medio) return (errorCobro.value = dividido.value ? 'Elija la forma de pago de cada renglón.' : 'Primero toque cómo paga el cliente: Efectivo, Tarjeta…');
    if (!(Number(p.monto) > 0)) return (errorCobro.value = 'Cada forma de pago debe tener un monto.');
    if (p.medio === 'efectivo' && (p.recibido === '' || p.recibido === null || p.recibido === undefined)) return (errorCobro.value = 'Escriba cuánto dinero le dieron (o toque «Exacto»).');
    if (p.medio === 'efectivo' && Number(p.recibido) < Number(p.monto)) return (errorCobro.value = 'El efectivo recibido es menor que el monto.');
    if (p.medio === 'tarjeta' && !String(p.referencia ?? '').trim()) return (errorCobro.value = 'Escriba el número del voucher que sale en el datáfono.');
    if (p.medio === 'sinpe' && !String(p.referencia ?? '').trim()) return (errorCobro.value = 'Escriba el número de referencia del comprobante SINPE (sale en el celular del cliente o en el del negocio).');
  }
  if (Math.abs(faltante.value) > 0.001) return (errorCobro.value = faltante.value > 0 ? `Faltan ${formatearColones(faltante.value)}.` : `Los pagos se pasan por ${formatearColones(-faltante.value)}.`);
  for (const p of pagos.value.filter((x) => x.medio === 'tarjeta')) {
    const otro = tiqueteConVoucher(p.referencia);
    if (otro && !(await confirmar(`El voucher ${String(p.referencia).trim()} ya está en el tiquete ${otro}. Revise el número que sale en el datáfono.\n\n¿Está bien así?`, { aceptar: 'Sí, está bien', cancelar: 'No, voy a revisarlo' }))) return;
  }
  // SINPE: el número de referencia trae la fecha del pago. Si no es de hoy casi seguro es un comprobante viejo.
  for (const p of pagos.value.filter((x) => x.medio === 'sinpe')) {
    const fechaRef = fechaDeReferenciaSinpe(p.referencia);
    if (fechaRef && fechaRef !== fechaHoyISO()) {
      if (!(await confirmar(`La referencia SINPE ${String(p.referencia).trim()} es del ${fechaRef}, no de hoy.\n\nSi el cliente pagó con SINPE hace un momento, pídale el comprobante de ahora. Si pagó en efectivo, cambie la forma de pago.\n\n¿Está bien así?`, { aceptar: 'Sí, es de otro día', cancelar: 'No, voy a revisarlo' }))) return;
    }
    const otro = tiqueteConVoucher(p.referencia, 'sinpe');
    if (otro && !(await confirmar(`La referencia SINPE ${String(p.referencia).trim()} ya está en el tiquete ${otro}. Revise el comprobante.\n\n¿Está bien así?`, { aceptar: 'Sí, está bien', cancelar: 'No, voy a revisarlo' }))) return;
  }
  guardando.value = true;
  try {
    const venta = await cobrar(
      carrito.value,
      pagos.value.map((p) => ({ medio: p.medio, monto: Number(p.monto), referencia: p.referencia, recibido: p.medio === 'efectivo' && p.recibido !== '' ? Number(p.recibido) : undefined })),
      cajero.value,
      cliente.value,
    );
    limpiarTiquete();
    cobrando.value = false;
    ultimaVenta.value = venta;
    if (pos.imprimirAuto) await imprimir(venta);
  } catch (err) {
    errorCobro.value = err instanceof Error ? err.message : 'No se pudo guardar la venta.';
  } finally {
    guardando.value = false;
  }
}

const vueltoVenta = (v) => (v ? v.pagos.filter((p) => p.medio === 'efectivo' && p.recibido !== undefined).reduce((a, p) => a + Math.max(0, p.recibido - p.monto), 0) : 0);
function siguienteVenta() {
  ultimaVenta.value = null;
  entrada.value?.focus();
}

// ---- Tiquete e impresión
// Márgenes del tiquete (mm): cada impresora de rollo corta un poco distinto, así que se ajustan aquí y quedan guardados en esta computadora.
const MARGENES_LADO = [4, 6, 8, 10, 12, 14];
const MARGENES_SUP = [4, 6, 8, 10, 14, 18];
const margenLado = ref(8);
const margenSup = ref(8);
try {
  const g = JSON.parse(localStorage.getItem('cb-tiquete-margenes') ?? 'null');
  if (g?.lado) margenLado.value = Number(g.lado);
  if (g?.sup) margenSup.value = Number(g.sup);
} catch {
  /* sin almacenamiento se usan los márgenes por defecto */
}
watch([margenLado, margenSup], () => {
  document.documentElement.style.setProperty('--tq-lado', `${margenLado.value}mm`);
  document.documentElement.style.setProperty('--tq-sup', `${margenSup.value}mm`);
  try {
    localStorage.setItem('cb-tiquete-margenes', JSON.stringify({ lado: margenLado.value, sup: margenSup.value }));
  } catch {
    /* no pasa nada: se pierde el ajuste al cerrar */
  }
}, { immediate: true });
function imprimirPrueba() {
  imprimir({ id: 'prueba', numero: 0, tiendaCodigo: pos.tienda?.codigo, fecha: new Date().toISOString(), cajero: auth.usuario?.nombre ?? 'Cajero', esPrueba: true, total: 12500, lineas: [{ cantidad: 2, codigo: 'KW000', color: 'Negro', precioUnitario: 5000, subtotal: 10000 }, { cantidad: 1, codigo: 'KW111', color: 'Azul', precioUnitario: 2500, subtotal: 2500 }], pagos: [{ medio: 'efectivo', monto: 12500, recibido: 15000 }] });
}
const ultimaVenta = ref(null);
const ventaImpresion = ref(null);
const esReimpresion = ref(false);
// Si la venta incluye tarjeta, el tiquete sale dos veces seguidas (cliente y voucher), salvo que se apague en el cobro.
// Una sola copia siempre: el tiquete sale una vez. Para otra copia está el botón Reimprimir.
const dosCopias = computed(() => false);
const notaImpresion = ref(null);
const cierreImpresion = ref(null);
const listaDiaImpresion = ref(null);
const libroImpresion = ref(null);
const comprobanteImpresion = ref(null);
const etiquetaImpresion = ref(''); // texto en recuadro arriba del tiquete (p. ej. «COPIA DEL COMERCIO»)
async function imprimir(venta, copia = false) {
  if (copia) void registrarActividad('tiquete_reimpreso', `Reimprimió el tiquete ${numeroTexto(venta)} por ${formatearColones(venta.total)}`);
  ventaImpresion.value = venta;
  notaImpresion.value = null;
  cierreImpresion.value = null;
  listaDiaImpresion.value = null;
  esReimpresion.value = copia;
  etiquetaImpresion.value = '';
  await lanzarImpresion();
}
const ETIQUETA_COMERCIO = 'COPIA DEL COMERCIO · adjuntar al voucher del datáfono';
const conTarjeta = (v) => !!v?.pagos?.some((p) => p.medio === 'tarjeta');
// Con tarjeta el comercio guarda su copia junto al voucher del datáfono: sale con su rótulo, en su propio trabajo de impresión.
async function imprimirCopiaComercio(venta) {
  void registrarActividad('tiquete_copia_comercio', `Imprimió la copia del comercio del tiquete ${numeroTexto(venta)} por ${formatearColones(venta.total)}`);
  ventaImpresion.value = venta;
  notaImpresion.value = null;
  cierreImpresion.value = null;
  listaDiaImpresion.value = null;
  libroImpresion.value = null;
  esReimpresion.value = false;
  etiquetaImpresion.value = ETIQUETA_COMERCIO;
  await lanzarImpresion();
}
// Imprime una nota de crédito (una sola copia).
async function imprimirNota(nota, reimpresion = false) {
  notaImpresion.value = nota;
  ventaImpresion.value = null;
  cierreImpresion.value = null;
  listaDiaImpresion.value = null;
  esReimpresion.value = reimpresion;
  void registrarActividad('nota_credito_impresa', `Imprimió la nota de crédito ${nota.codigo}`);
  await lanzarImpresion();
}
// Imprime el libro diario de la tienda (cierres y asientos de un día).
async function imprimirLibroDiario(datos) {
  libroImpresion.value = datos;
  ventaImpresion.value = null;
  notaImpresion.value = null;
  cierreImpresion.value = null;
  listaDiaImpresion.value = null;
  esReimpresion.value = false;
  void registrarActividad('libro_diario_impreso', `Imprimió el libro diario del ${datos.fecha}`);
  await lanzarImpresion();
}
// Imprime el comprobante de una entrada de mercadería por factura de compra.
async function imprimirComprobanteEntrada(datos) {
  comprobanteImpresion.value = datos;
  ventaImpresion.value = null;
  notaImpresion.value = null;
  cierreImpresion.value = null;
  listaDiaImpresion.value = null;
  libroImpresion.value = null;
  esReimpresion.value = false;
  void registrarActividad('comprobante_entrada_impreso', `Imprimió el comprobante de la factura ${datos.numeroFactura} de ${datos.proveedor}`);
  await lanzarImpresion();
}
// Imprime la lista consolidada del día (solo mercadería): código, color, pares y monto.
async function imprimirListaDia() {
  listaDiaImpresion.value = {
    tienda: pos.tienda?.nombre ?? '',
    dia: diaVentas.value,
    productos: productosDelDia.value.map((p) => ({ codigo: p.codigo, color: p.color, unidad: p.unidad, pares: p.pares, monto: p.monto })),
    impresoEn: new Date().toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', hour12: false }),
  };
  ventaImpresion.value = null;
  notaImpresion.value = null;
  cierreImpresion.value = null;
  esReimpresion.value = false;
  void registrarActividad('lista_dia_impresa', `Imprimió la lista de ventas del día ${diaVentas.value}`);
  await lanzarImpresion();
}
// Imprime el cierre de caja: efectivo con desglose, tarjeta, SINPE y transferencia, y la diferencia total.
async function imprimirCierre(caja) {
  cierreImpresion.value = caja;
  ventaImpresion.value = null;
  notaImpresion.value = null;
  listaDiaImpresion.value = null;
  esReimpresion.value = false;
  void registrarActividad('cierre_impreso', `Imprimió el cierre de la caja de ${caja.cajero ?? 'la caja'}`);
  await lanzarImpresion();
}
// El estilo de impresión (index.css) vive dentro de @media print: que la marca «imprimiendo-tiquete» siga puesta no cambia nada en pantalla.
// Por eso se quita cuando el navegador avisa que terminó (afterprint) o, si nunca avisa, mucho después. Antes se quitaba a los 1,5 s: si el
// navegador tarda en preparar la vista previa, o la vuelve a armar cuando se cambia la impresora o una opción del cuadro, el tiquete ya no
// estaba y salía en blanco o salía otra cosa, y había que reimprimir.
let deshacerImpresion = null;
let impresionesAnotadas = 0;
async function lanzarImpresion() {
  await nextTick();
  // La impresora de la tienda no imprime bien las tildes: lo que va al papel sale sin ellas (en pantalla no cambia nada).
  normalizarParaImpresora(document.getElementById('ticket-print'));
  deshacerImpresion?.();
  document.body.classList.add('imprimiendo-tiquete');
  let terminoAviso = false;
  let hecho = false;
  const limpiar = () => {
    if (hecho) return;
    hecho = true;
    clearTimeout(tope);
    window.removeEventListener('afterprint', alTerminar);
    document.body.classList.remove('imprimiendo-tiquete');
    if (deshacerImpresion === limpiar) deshacerImpresion = null;
  };
  const alTerminar = () => {
    terminoAviso = true;
    limpiar();
  };
  const tope = setTimeout(limpiar, 10 * 60_000);
  window.addEventListener('afterprint', alTerminar);
  deshacerImpresion = limpiar;
  const inicio = performance.now();
  window.print();
  const tardo = Math.round(performance.now() - inicio);
  // Si print() esperó a que se cerrara el cuadro, ya terminó: se limpia de una vez. Si volvió enseguida (el navegador no espera, o imprime en
  // silencio), se espera el aviso de fin.
  if (tardo >= 500) limpiar();
  // Diagnóstico: las primeras impresiones de cada vez que se abre la caja dejan anotado cómo se comporta este navegador (se ve en Actividad).
  if (impresionesAnotadas < 3) {
    impresionesAnotadas += 1;
    setTimeout(() => {
      void registrarActividad('impresion_info', `print() ${tardo >= 500 ? 'esperó al cuadro' : 'volvió enseguida'} (${tardo} ms); aviso de fin: ${terminoAviso ? 'sí' : 'no'} · ${navigator.userAgent.slice(0, 140)}`);
    }, 3000);
  }
}

// ---- Caja
const panel = ref(''); // '', 'caja', 'turno', 'alertas', 'rechazadas'
watch(panel, (p) => {
  if (p !== 'inventario') contando.value = false;
});
const pidiendo = ref(false);
const enCaminoTienda = computed(() => pos.ordenesRecientes.filter((o) => o.puedeRecibir && !recepcionPendiente(o.id)).length);
const fondo = ref('');
const denom = reactive({});
const otrosMedios = reactive({ tarjeta: '', sinpe: '', transferencia: '' });
const totalConteo = computed(() => Object.entries(denom).reduce((a, [v, n]) => a + Number(v) * (Math.max(0, Math.round(Number(n) || 0))), 0));
const hayConteo = computed(() => Object.values(denom).some((n) => n !== '' && n !== undefined));
// Cierre en vivo: efectivo más tarjeta, SINPE y transferencia, contra lo que el sistema dice que debe haber.
const cierreVivo = computed(() => totalesDeCierre({
  efectivoEsperado: efectivoEsperado(),
  efectivoContado: totalConteo.value,
  mediosEsperados: turno.value.porMedio,
  mediosContados: Object.fromEntries(OTROS_MEDIOS.map((m) => [m, Number(otrosMedios[m]) || 0])),
}));
const textoDiferencia = (d) => (d === 0 ? 'La caja cuadra exacto' : d < 0 ? `Faltan ${formatearColones(-d)}` : `Sobran ${formatearColones(d)}`);
// Pie de la vista de caja (tapa el pie general del sistema): versión y fecha del build.
const versionApp = __APP_VERSION__;
const compiladoApp = __APP_COMPILADO__.split('-').reverse().join('/');
const notasCaja = ref('');
const errorCaja = ref('');
async function hacerAbrirCaja() {
  errorCaja.value = '';
  try {
    await abrirCaja(Number(fondo.value || 0), cajero.value);
    fondo.value = '';
    panel.value = '';
    entrada.value?.focus();
  } catch (err) {
    errorCaja.value = err instanceof Error ? err.message : 'No se pudo abrir la caja.';
  }
}
const cierreHecho = ref(null);
const cierreTotales = computed(() => (cierreHecho.value ? totalesDeCierre({
  efectivoEsperado: cierreHecho.value.efectivoEsperado,
  efectivoContado: cierreHecho.value.efectivoContado,
  mediosEsperados: cierreHecho.value.mediosEsperados,
  mediosContados: cierreHecho.value.mediosContados ?? null,
}) : null));
async function hacerCerrarCaja() {
  errorCaja.value = '';
  if (!hayConteo.value) return (errorCaja.value = 'Cuente los billetes y las monedas de la gaveta e indíquelos.');
  const falta = OTROS_MEDIOS.find((m) => (turno.value.porMedio[m] ?? 0) > 0 && otrosMedios[m] === '');
  if (falta) return (errorCaja.value = `Escriba lo que suma ${ETIQUETA[falta].toLowerCase()} del día (según el voucher o los SINPE).`);
  if (carrito.value.length && !await confirmar('Hay un tiquete sin cobrar que se perderá. ¿Cerrar la caja de todos modos?')) return;
  try {
    limpiarTiquete();
    cierreHecho.value = await cerrarCaja(denom, notasCaja.value, otrosMedios);
    for (const m of OTROS_MEDIOS) otrosMedios[m] = '';
    for (const k of Object.keys(denom)) delete denom[k];
    notasCaja.value = '';
  } catch (err) {
    errorCaja.value = err instanceof Error ? err.message : 'No se pudo cerrar la caja.';
  }
}
const turno = computed(() => resumenTurno());
// ---- Gastos (solo constancia: no descuentan del cierre) y depósitos de la gaveta (se registran con internet; los depósitos sí descuentan del efectivo esperado)
const formMov = ref(''); // '', 'gasto' o 'deposito'
// Lo que está a medias en pantalla: mientras haya algo, el aviso de «actualización disponible» no deja recargar (se perdería).
watch([() => carrito.value.length, contando, formMov], () => {
  pos.trabajoEnCurso = carrito.value.length ? 'el tiquete que tiene sin cobrar' : contando.value ? 'el conteo de inventario' : formMov.value ? 'el gasto o depósito que está registrando' : '';
});
onBeforeUnmount(() => (pos.trabajoEnCurso = ''));
const CATEGORIAS_GASTO = [['5911', 'Limpieza'], ['5912', 'Servicios (agua, luz, internet)'], ['5913', 'Transporte'], ['5914', 'Papelería'], ['5915', 'Otros']];
const movGasto = reactive({ categoria: '5912', monto: '', descripcion: '', proveedor: '', factura: '', fechaFactura: fechaHoyISO() });
const movDeposito = reactive({ monto: '', bancoId: '', referencia: '' });
const errorMov = ref('');
const guardandoMov = ref(false);
// ---- Notas de crédito de la tienda: devolución de pares de un tiquete y saldo a favor del cliente
const numeroTiqueteNota = ref('');
const tiqueteNota = ref(null);
const devolver = reactive({});
const motivoNota = ref('');
const notaCreada = ref(null);
const buscandoNota = ref(false);
const creandoNota = ref(false);
const errorNota = ref('');
async function buscarNota() {
  errorNota.value = '';
  notaCreada.value = null;
  tiqueteNota.value = null;
  buscandoNota.value = true;
  try {
    const t = await buscarTiqueteNota(numeroTiqueteNota.value.trim());
    tiqueteNota.value = t;
    for (const k of Object.keys(devolver)) delete devolver[k];
    for (const l of t.lineas) devolver[l.varianteId] = 0;
  } catch (err) {
    errorNota.value = err instanceof Error ? err.message : 'No se pudo buscar el tiquete.';
  } finally {
    buscandoNota.value = false;
  }
}
const textoDevueltos = computed(() => (tiqueteNota.value ? textoTotales(tiqueteNota.value.lineas.map((l) => ({ unidad: unidadDe(l.varianteId), cantidad: Math.min(l.disponible, Math.max(0, Math.round(Number(devolver[l.varianteId]) || 0))) }))) : '0 unidades'));
const paresDevueltos = computed(() => (tiqueteNota.value ? tiqueteNota.value.lineas.reduce((a, l) => a + Math.min(l.disponible, Math.max(0, Math.round(Number(devolver[l.varianteId]) || 0))), 0) : 0));
const totalDevuelto = computed(() => (tiqueteNota.value ? Math.round(tiqueteNota.value.lineas.reduce((a, l) => a + l.precioUnitario * Math.min(l.disponible, Math.max(0, Math.round(Number(devolver[l.varianteId]) || 0))), 0) * 100) / 100 : 0));
async function crearNota() {
  errorNota.value = '';
  const lineas = tiqueteNota.value.lineas.map((l) => ({ varianteId: l.varianteId, cantidad: Math.min(l.disponible, Math.max(0, Math.round(Number(devolver[l.varianteId]) || 0))) })).filter((l) => l.cantidad > 0);
  if (!lineas.length) return (errorNota.value = 'Indique cuántas unidades devuelve.');
  if (motivoNota.value.trim().length < 5) return (errorNota.value = 'Escriba el motivo de la devolución.');
  creandoNota.value = true;
  try {
    const tq = tiqueteNota.value;
    const r = await crearNotaCredito(tq, motivoNota.value.trim(), lineas);
    notaCreada.value = {
      ...r,
      motivo: motivoNota.value.trim(),
      fecha: new Date().toISOString(),
      numeroTiquete: tq.numeroTexto,
      lineas: lineas.map((l) => {
        const d = tq.lineas.find((x) => x.varianteId === l.varianteId);
        return { codigo: d.codigo, color: d.color, cantidad: l.cantidad, precioUnitario: d.precioUnitario, subtotal: Math.round(d.precioUnitario * l.cantidad * 100) / 100 };
      }),
    };
    void cargarNotasLista();
    tiqueteNota.value = null;
    numeroTiqueteNota.value = '';
    motivoNota.value = '';
    avisar(`Nota de crédito ${notaCreada.value.codigo} creada: ${formatearColones(notaCreada.value.total)}.`);
  } catch (err) {
    errorNota.value = err instanceof Error ? err.message : 'No se pudo crear la nota de crédito.';
  } finally {
    creandoNota.value = false;
  }
}
// Proveedores de esta tienda (los registra la propia tienda, solo se ven aquí).
const nuevoProveedor = reactive({ nombre: '', cedula: '', telefono: '', condicionesPago: 'Contado' });
const errorProveedor = ref('');
const guardandoProveedor = ref(false);
const CONDICIONES_PROVEEDOR = ['Contado', 'Crédito 15 días', 'Crédito 30 días', 'Crédito 45 días', 'Crédito 60 días'];
async function guardarProveedor() {
  errorProveedor.value = '';
  if (nuevoProveedor.nombre.trim().length < 2) return (errorProveedor.value = 'Escriba el nombre del proveedor.');
  guardandoProveedor.value = true;
  try {
    const p = await registrarProveedorCaja({ nombre: nuevoProveedor.nombre.trim(), cedula: nuevoProveedor.cedula.trim() || undefined, telefono: nuevoProveedor.telefono.trim() || undefined, condicionesPago: nuevoProveedor.condicionesPago });
    Object.assign(nuevoProveedor, { nombre: '', cedula: '', telefono: '', condicionesPago: 'Contado' });
    avisar(`Proveedor registrado: ${p.nombre}.`);
  } catch (err) {
    errorProveedor.value = err instanceof Error ? err.message : 'No se pudo registrar el proveedor.';
  } finally {
    guardandoProveedor.value = false;
  }
}
const movimientosTurno = computed(() => (pos.caja ? movimientosDeCaja(pos.caja.id).lista : []));
function abrirMov(tipo) {
  errorMov.value = '';
  formMov.value = formMov.value === tipo ? '' : tipo;
  if (tipo === 'deposito' && !movDeposito.bancoId && pos.catalogo?.bancos?.length) movDeposito.bancoId = pos.catalogo.bancos[0].id;
}
async function guardarGasto() {
  errorMov.value = '';
  const monto = Number(movGasto.monto);
  if (!(monto > 0)) return (errorMov.value = 'Escriba cuánto se pagó.');
  if (movGasto.descripcion.trim().length < 3) return (errorMov.value = 'Describa el gasto (por ejemplo: agua del mes).');
  if (!movGasto.proveedor.trim()) return (errorMov.value = 'Escoja el proveedor. Si no está en la lista, regístrelo primero en «Proveedores».');
  if (!movGasto.factura.trim()) return (errorMov.value = 'Escriba el número de la factura.');
  guardandoMov.value = true;
  try {
    await registrarMovimiento('gasto', { categoria: movGasto.categoria, monto, descripcion: movGasto.descripcion.trim(), proveedor: movGasto.proveedor.trim(), numeroFactura: movGasto.factura.trim(), fechaFactura: movGasto.fechaFactura || undefined });
    Object.assign(movGasto, { monto: '', descripcion: '', proveedor: '', factura: '', fechaFactura: fechaHoyISO() });
    formMov.value = '';
    avisar('Gasto anotado con su factura. No cambia el efectivo del cierre.');
  } catch (err) {
    errorMov.value = err instanceof Error ? err.message : 'No se pudo registrar el gasto.';
  } finally {
    guardandoMov.value = false;
  }
}
async function guardarDeposito() {
  errorMov.value = '';
  const monto = Number(movDeposito.monto);
  if (!(monto > 0)) return (errorMov.value = 'Escriba cuánto se lleva al banco.');
  if (!movDeposito.bancoId) return (errorMov.value = 'Escoja a qué cuenta bancaria va el depósito.');
  guardandoMov.value = true;
  try {
    const banco = pos.catalogo?.bancos?.find((b) => b.id === movDeposito.bancoId);
    await registrarMovimiento('deposito', { monto, cuentaBancariaId: movDeposito.bancoId, referencia: movDeposito.referencia.trim() || undefined, bancoNombre: banco?.nombre });
    Object.assign(movDeposito, { monto: '', referencia: '' });
    formMov.value = '';
    avisar('Depósito registrado.');
  } catch (err) {
    errorMov.value = err instanceof Error ? err.message : 'No se pudo registrar el depósito.';
  } finally {
    guardandoMov.value = false;
  }
}
const ventasTurno = computed(() => [...pos.ventas].filter((v) => pos.caja && v.cajaId === pos.caja.id).reverse());
// Ventas por día: lo que se vendió en la tienda ese día (código, pares y monto), funciona sin internet.
const diaVentas = ref(diaCR(Date.now()));
const busquedaVentas = ref('');
const mostrarNota = ref(false);
const notasLista = ref([]);
async function cargarNotasLista() {
  if (!pos.tienda || !navigator.onLine || !pos.enLinea) return;
  try {
    notasLista.value = await api.get(`/pos/notas-credito?ubicacionId=${pos.tienda.id}`);
  } catch {
    /* sin lista: quedan las notas que ya tiene la terminal */
  }
}
watch(mostrarNota, (v) => { if (v) void cargarNotasLista(); });
const quitarTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ventasTienda = computed(() => pos.ventas.filter((v) => (v.ubicacionId ?? pos.tienda?.id) === pos.tienda?.id && cuentaVenta(v)).sort((a, b) => b.numero - a.numero));
// Con texto en la búsqueda se miran todos los días guardados; sin texto, solo el día escogido.
const ventasFiltradas = computed(() => {
  const palabras = quitarTildes(busquedaVentas.value).split(/\s+/).filter(Boolean);
  if (!palabras.length) return ventasDelDia.value;
  return ventasTienda.value.filter((v) => {
    const texto = quitarTildes(`${numeroTexto(v)} ${v.numero} ${v.clienteNombre ?? ''} ${v.clienteCedula ?? ''} ${v.lineas.map((l) => `${l.codigo} ${l.color} ${l.nombre ?? ''}`).join(' ')}`);
    return palabras.every((w) => texto.includes(w));
  });
});
function abrirNotaDeTiquete(v) {
  mostrarNota.value = true;
  numeroTiqueteNota.value = numeroTexto(v);
  buscarNota();
}
const ventasDelDia = computed(() => pos.ventas
  .filter((v) => (v.ubicacionId ?? pos.tienda?.id) === pos.tienda?.id && cuentaVenta(v) && diaCR(v.fecha) === diaVentas.value)
  .sort((a, b) => a.numero - b.numero));
const resumenDia = computed(() => {
  const vigentes = ventasDelDia.value.filter((v) => !v.anulada);
  return {
    tiquetes: vigentes.length,
    anulados: ventasDelDia.value.length - vigentes.length,
    pares: vigentes.reduce((a, v) => a + v.lineas.reduce((x, l) => x + l.cantidad, 0), 0),
    monto: Math.round(vigentes.reduce((a, v) => a + v.total, 0) * 100) / 100,
  };
});
const productosDelDia = computed(() => {
  const mapa = new Map();
  for (const v of ventasDelDia.value.filter((x) => !x.anulada)) {
    for (const l of v.lineas) {
      const clave = `${l.codigo}|${l.color}`;
      const f = mapa.get(clave) ?? { codigo: l.codigo, nombre: l.nombre, color: l.color, unidad: unidadDe(l.varianteId), pares: 0, monto: 0 };
      f.pares += l.cantidad;
      f.monto = Math.round((f.monto + l.subtotal) * 100) / 100;
      mapa.set(clave, f);
    }
  }
  return [...mapa.values()].sort((a, b) => a.codigo.localeCompare(b.codigo) || a.color.localeCompare(b.color));
});
const ETIQUETA = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', sinpe: 'SINPE', transferencia: 'Transferencia' };

// ---- Avisos grandes: lo que la persona debe saber o hacer ahora (los más importantes primero)
const cajaDeOtroDia = computed(() => pos.caja && new Date(pos.caja.abiertaEn).toDateString() !== new Date().toDateString());
const avisos = computed(() => {
  const a = [];
  if (!pos.enLinea) a.push({ tipo: 'error', icono: CloudOff, titulo: 'No hay internet', texto: 'Puede seguir trabajando con toda normalidad: vender, recibir mercadería y hacer pedidos. Todo se guarda en esta computadora y se envía solo cuando vuelva el internet. No apague la computadora ni borre los datos del navegador.' });
  if (rechazadas.value.length) a.push({ tipo: 'error', icono: TriangleAlert, titulo: `${rechazadas.value.length} venta(s) no se pudieron enviar`, texto: 'Avise a la administración. Las ventas siguen guardadas en esta computadora.', accion: { texto: 'VER CUÁLES', fn: () => (panel.value = 'rechazadas') } });
  if (recepcionesRechazadas.value.length) a.push({ tipo: 'error', icono: TriangleAlert, titulo: `${recepcionesRechazadas.value.length} recepción(es) de mercadería no se pudieron enviar`, texto: `${recepcionesRechazadas.value[0].error} Avise a la administración.`, accion: { texto: 'REINTENTAR', fn: () => void reintentarRecepciones() } });
  if (faltaConfirmar.value) a.push({ tipo: 'aviso', icono: KeyRound, titulo: 'Confirme su contraseña', texto: 'Ya hay internet. Escriba su contraseña para enviar al sistema lo que se hizo sin conexión.', accion: { texto: 'ESCRIBIR CONTRASEÑA', fn: () => (mostrarReauth.value = true) } });
  if (!pos.enLinea && porEnviarTotal.value > 0 && desdeUltimoRespaldo() > 2 * 3_600_000) a.push({ tipo: 'aviso', icono: Download, titulo: 'Guarde un respaldo', texto: `Hay ${porEnviarTotal.value} registro(s) sin enviar guardados solo en esta computadora. Si borran los datos del navegador se perderían.`, accion: { texto: 'GUARDAR RESPALDO', fn: () => void guardarRespaldo() } });
  if (entradasRechazadas.value.length) a.push({ tipo: 'error', icono: TriangleAlert, titulo: 'Una factura de compra no se pudo enviar', texto: `${entradasRechazadas.value[0].error} Avise a la administración.`, accion: { texto: 'REINTENTAR', fn: () => void reintentarEntradas() } });
  if (ajustesRechazados.value.length) a.push({ tipo: 'error', icono: TriangleAlert, titulo: 'Un ajuste de inventario no se pudo enviar', texto: `${ajustesRechazados.value[0].error} Avise a la administración.`, accion: { texto: 'REINTENTAR', fn: () => void reintentarAjustes() } });
  if (ajustesPorEnviar.value.length) a.push({ tipo: 'info', icono: RefreshCw, titulo: `${ajustesPorEnviar.value.length} ajuste(s) de inventario por enviar`, texto: 'Ya cuentan en el inventario de la tienda. Se enviarán solos cuando haya internet.' });
  if (recepcionesPorEnviar.value.length) a.push({ tipo: 'info', icono: RefreshCw, titulo: `${recepcionesPorEnviar.value.length} recepción(es) de mercadería por enviar`, texto: 'La mercadería ya cuenta en el inventario de la tienda. Se enviará sola cuando haya internet.' });
  if (pos.tienda && !pos.caja) a.push({ tipo: 'aviso', icono: Wallet, titulo: 'La caja está cerrada', texto: 'Para poder vender, primero abra la caja: cuente el efectivo con que empieza y escríbalo.', accion: { texto: 'ABRIR CAJA', fn: () => (panel.value = 'caja') } });
  if (cajaDeOtroDia.value) a.push({ tipo: 'aviso', icono: Wallet, titulo: 'La caja se abrió otro día', texto: 'Cuente el efectivo y cierre la caja; después ábrala de nuevo para empezar el día ordenado.', accion: { texto: 'CERRAR CAJA', fn: () => (panel.value = 'caja') } });
  if (enCaminoTienda.value) a.push({ tipo: 'info', icono: Truck, titulo: 'Viene mercadería en camino', texto: 'Cuando llegue, cuente lo que trae y compárelo con la orden. Si todo está bien, toque ACEPTAR. Si falta algo, anótelo.', accion: { texto: 'VER ENVÍO', fn: () => (pidiendo.value = true) } });
  if (sugerenciasPedido.value.length) a.push({ tipo: 'aviso', icono: PackagePlus, titulo: 'Se está acabando la mercadería', texto: `Hay ${sugerenciasPedido.value.length} producto(s) agotados o por acabarse. Haga el pedido para que no se quede sin vender.`, accion: { texto: 'PEDIR MERCADERÍA', fn: () => (pidiendo.value = true) } });
  if (pos.enLinea && pendientes.value.length) a.push({ tipo: 'info', icono: RefreshCw, titulo: `${pendientes.value.length} venta(s) por enviar`, texto: 'Se están enviando solas. No cierre la sesión hasta que este aviso desaparezca.', accion: { texto: 'ENVIAR AHORA', fn: () => sincronizar() } });
  return a;
});
const ESTILO_AVISO = {
  error: 'border-red-800 bg-red-700 text-white',
  aviso: 'border-amber-600 bg-amber-500 text-slate-900',
  info: 'border-blue-800 bg-blue-700 text-white',
};
const ESTILO_BOTON_AVISO = { error: 'bg-white text-red-800 hover:bg-red-50', aviso: 'bg-slate-900 text-white hover:bg-black', info: 'bg-white text-blue-800 hover:bg-blue-50' };

// ---- Salir
function salir() {
  if (auth.esAdministracion) router.push({ name: 'admin-home' });
  else {
    auth.logout();
    router.push({ name: 'login' });
  }
}
async function elegir(t) {
  await elegirTienda(t);
}
async function cambiar() {
  try {
    if (!await confirmar('¿Cambiar la tienda de esta terminal?')) return;
    await cambiarTienda();
    cargarTiendas();
  } catch (err) {
    avisar(err instanceof Error ? err.message : 'No se pudo cambiar la tienda.');
  }
}

// ---- Teclado: F2 buscar, F12 cobrar, Esc cierra
// Impresión que no salió de los botones de la caja (Ctrl+P, un atajo del navegador o del lector de códigos): saldría la pantalla entera
// en el rollo. Se bloquea el atajo y, si de todos modos llega a imprimir, la hoja sale en blanco (index.css) y queda anotado en Actividad.
function antesDeImprimir() {
  if (document.body.classList.contains('imprimiendo-tiquete')) return;
  void registrarActividad('impresion_ajena', 'Se mandó a imprimir la pantalla de la caja sin usar un botón de imprimir (atajo del teclado o del navegador). Salió en blanco.');
}
function teclas(e) {
  if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'p') {
    e.preventDefault();
    return;
  }
  if (e.key === 'F2') {
    e.preventDefault();
    entrada.value?.focus();
  } else if (e.key === 'F12') {
    e.preventDefault();
    if (!cobrando.value) abrirCobro();
    else confirmarCobro();
  } else if (e.key === 'Escape') {
    if (cobrando.value) cobrando.value = false;
    else if (panel.value) panel.value = '';
    else if (pidiendo.value) pidiendo.value = false;
  }
}

onMounted(async () => {
  await iniciarPos();
  // El encargado de tienda entra directo a la caja de SU tienda (la que tiene asignada en Control de accesos).
  const asignada = auth.tiendaAsignada;
  if (auth.esEncargadoTienda) {
    if (!asignada) errorTienda.value = 'Su cuenta no tiene una tienda asignada. Pídale al administrador que se la asigne en Control de accesos.';
    else if (pos.tienda?.id !== asignada.id) await elegirTienda(asignada);
  } else if (!pos.tienda) cargarTiendas();
  window.addEventListener('keydown', teclas);
  window.addEventListener('beforeprint', antesDeImprimir);
  document.body.classList.add('pos-activo');
  entrada.value?.focus();
});
onBeforeUnmount(() => {
  detenerPos();
  window.removeEventListener('keydown', teclas);
  window.removeEventListener('beforeprint', antesDeImprimir);
  document.body.classList.remove('pos-activo');
});
watch(
  () => [pos.tienda, pos.caja],
  async () => {
    await nextTick();
    entrada.value?.focus();
  },
);
</script>
<template>
  <div class="fixed inset-0 z-40 flex flex-col bg-slate-50 text-slate-900">
    <!-- Barra superior: igual que el resto del sistema (logo, nombre, estado y salida) -->
    <header class="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-2 backdrop-blur">
      <img :src="logoMenu" alt="" class="size-11 shrink-0 object-contain" />
      <div class="leading-tight">
        <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Conejo Blanco · Punto de venta</p>
        <p class="text-2xl font-bold text-slate-900">{{ pos.tienda?.nombre ?? 'Caja' }}</p>
      </div>
      <div v-if="pos.tienda" class="ml-2 flex flex-wrap items-center gap-2">
        <span class="flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold" :class="pos.caja ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'"><Wallet class="size-4" /> {{ pos.caja ? 'CAJA ABIERTA' : 'CAJA CERRADA' }}</span>
        <span class="flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold" :class="pos.enLinea ? 'bg-green-100 text-green-800' : 'bg-red-600 text-white'"><component :is="pos.enLinea ? Cloud : CloudOff" class="size-4" /> {{ pos.enLinea ? 'Con internet' : 'SIN INTERNET' }}</span>
        <button v-if="auth.esSistema && pos.caja?.prueba" type="button" class="flex items-center gap-1.5 rounded-full border-2 border-amber-500 bg-amber-500 px-3 py-1 text-sm font-bold text-white transition disabled:opacity-60" :disabled="cambiandoPrueba" title="Termina la caja de prueba y borra todo lo que generó" @click="terminarPrueba"><FlaskConical class="size-4" /> CAJA DE PRUEBA · terminar y borrar</button>
        <button v-else-if="auth.esSistema && pos.catalogo?.modoPrueba" type="button" class="flex items-center gap-1.5 rounded-full border-2 border-amber-500 bg-amber-500 px-3 py-1 text-sm font-bold text-white transition disabled:opacity-60" :disabled="cambiandoPrueba || !pos.enLinea" title="El modo de prueba general está encendido: apagarlo borra la copia y todo lo que se hizo con ella" @click="alternarModoPrueba"><FlaskConical class="size-4" /> Modo de prueba general: ENCENDIDO · apagar</button>
      </div>
      <div class="ml-auto flex items-center gap-3">
        <CambiarVista />
        <CambiarTema />
        <div class="text-right leading-tight">
          <p class="text-sm font-semibold text-slate-900">{{ auth.usuario?.nombre }}</p>
          <p class="text-xs text-slate-500">{{ ETIQUETA_ROL[auth.usuario?.rol] ?? auth.usuario?.rol }}</p>
        </div>
        <router-link :to="{ name: 'cambiar-clave' }" class="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Cambiar contraseña" title="Cambiar contraseña"><KeyRound class="size-5" /></router-link>
        <button type="button" class="flex items-center gap-2 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-900" @click="salir"><LogOut class="size-4" /> {{ auth.esAdministracion ? 'Volver al panel' : 'Salir' }}</button>
      </div>
    </header>

    <!-- Acciones principales: botones grandes con ícono y nombre -->
    <nav v-if="pos.tienda" class="grid grid-cols-2 gap-2 border-b border-slate-200 bg-white px-4 py-2 sm:grid-cols-5">
      <button type="button" class="relative flex min-h-10 items-center justify-center gap-2 rounded-lg border-2 px-3 text-sm font-bold transition" :class="pos.caja ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100' : 'border-blue-600 bg-blue-600 text-white shadow-sm hover:bg-blue-700'" @click="panel = 'caja'"><Wallet class="size-5" /> {{ pos.caja ? 'Cerrar caja' : 'Abrir caja' }}</button>
      <button type="button" class="relative flex min-h-10 items-center justify-center gap-2 rounded-lg border-2 border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 transition hover:bg-slate-100" @click="pidiendo = true">
        <PackagePlus class="size-5" /> Pedir mercadería
        <span v-if="sugerenciasPedido.length" class="absolute -right-1.5 -top-1.5 flex min-w-6 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-bold text-white">{{ sugerenciasPedido.length }}</span>
        <span v-if="enCaminoTienda" class="absolute -left-1.5 -top-1.5 flex items-center gap-1 rounded-full bg-indigo-600 px-2 text-xs font-bold text-white"><Truck class="size-3" /> {{ enCaminoTienda }} en camino</span>
      </button>
      <button type="button" class="flex min-h-10 items-center justify-center gap-2 rounded-lg border-2 border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 transition hover:bg-slate-100" @click="panel = 'turno'"><Receipt class="size-5" /> Ventas</button>
      <button type="button" class="flex min-h-10 items-center justify-center gap-2 rounded-lg border-2 px-3 text-sm font-bold transition" :class="alertasLocales.length ? 'border-red-400 bg-red-50 text-red-700 hover:bg-red-100' : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'" @click="panel = 'alertas'"><TriangleAlert class="size-5" /> Se está acabando <span v-if="alertasLocales.length" class="rounded-full bg-red-600 px-2 text-sm text-white">{{ alertasLocales.length }}</span></button>
      <button type="button" class="flex min-h-10 items-center justify-center gap-2 rounded-lg border-2 border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 transition hover:bg-slate-100" @click="panel = 'inventario'"><Boxes class="size-5" /> Inventario <span class="rounded-full bg-slate-200 px-2 text-sm text-slate-700">{{ enTienda.length }}</span></button>
    </nav>

    <p v-if="pos.caja?.prueba" class="flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-center text-base font-extrabold text-white"><TriangleAlert class="size-5" /> CAJA DE PRUEBA: solo esta caja practica con una copia del inventario. Nada de lo que haga aquí es real y las demás cajas no se afectan. Al terminar se borra todo.</p>
    <p v-else-if="pos.catalogo?.modoPrueba" class="flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-center text-base font-extrabold text-white"><TriangleAlert class="size-5" /> MODO DE PRUEBA: esto es una copia del inventario para practicar. Nada de lo que haga aquí es real: no genera asientos ni toca el inventario. Al terminar se borra todo.</p>
    <p v-if="pos.avisoPrueba" class="bg-blue-100 px-4 py-2 text-center text-base font-semibold text-blue-900">{{ pos.avisoPrueba }} <button type="button" class="ml-2 underline" @click="pos.avisoPrueba = ''">Entendido</button></p>
    <p v-if="pos.error" class="bg-red-100 px-4 py-2 text-center text-base font-semibold text-red-800">{{ pos.error }}</p>
    <p v-if="pos.avisoSync" class="bg-amber-100 px-4 py-2 text-center text-base text-amber-900">{{ pos.avisoSync }}</p>

    <!-- Elegir la tienda (solo gerencia/sistema; el encargado entra directo a la suya) -->
    <main v-if="pos.listo && !pos.tienda && auth.esEncargadoTienda" class="flex flex-1 items-center justify-center p-4">
      <div class="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p class="text-2xl font-bold">Preparando su caja…</p>
        <p v-if="errorTienda" class="mt-3 text-lg font-semibold text-red-600">{{ errorTienda }}</p>
        <p v-else class="mt-3 text-lg text-slate-600">Espere unos segundos. Si es la primera vez en esta computadora, necesita internet.</p>
      </div>
    </main>
    <main v-else-if="pos.listo && !pos.tienda" class="flex flex-1 items-center justify-center p-4">
      <div class="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p class="text-xl font-bold">¿De qué tienda es esta terminal?</p>
        <p class="mb-3 text-base text-slate-600">Se elige una sola vez (hace falta internet). Después la terminal trabaja sola, también sin conexión.</p>
        <p v-if="errorTienda" class="mb-2 text-base font-medium text-red-600">{{ errorTienda }}</p>
        <button v-for="t in tiendas" :key="t.id" type="button" class="mb-2 w-full rounded-xl border-2 border-slate-300 px-4 py-4 text-left text-lg font-semibold hover:border-blue-500 hover:bg-blue-50" @click="elegir(t)">{{ t.nombre }} <span class="text-base font-normal text-slate-500">({{ t.codigo }})</span></button>
        <p v-if="!tiendas.length && !errorTienda" class="text-base text-slate-500">No hay tiendas activas. Cree una en Bodega → Ubicaciones.</p>
        <button type="button" class="mt-2 text-base text-slate-500 underline" @click="cargarTiendas">Actualizar lista</button>
      </div>
    </main>

    <!-- Pantalla de venta -->
    <main v-else-if="pos.listo" class="grid min-h-0 flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(24rem,42%)] xl:grid-cols-[minmax(0,1fr)_minmax(28rem,46%)]">
      <section class="flex min-h-0 flex-col gap-3">
        <!-- Avisos: lo que hay que hacer ahora -->
        <div v-if="avisos.length" class="flex max-h-[38%] flex-col gap-2 overflow-y-auto">
          <div v-for="(a, i) in avisos.slice(0, 3)" :key="i" class="flex flex-wrap items-center gap-3 rounded-2xl border-2 px-4 py-3" :class="ESTILO_AVISO[a.tipo]">
            <component :is="a.icono" class="size-8 shrink-0" />
            <div class="min-w-0 flex-1"><p class="text-lg font-extrabold leading-tight">{{ a.titulo }}</p><p class="text-base leading-snug">{{ a.texto }}</p></div>
            <button v-if="a.accion" type="button" class="rounded-xl px-5 py-3 text-base font-extrabold shadow-sm" :class="ESTILO_BOTON_AVISO[a.tipo]" @click="a.accion.fn()">{{ a.accion.texto }}</button>
          </div>
          <p v-if="avisos.length > 3" class="text-sm font-semibold text-slate-500">y {{ avisos.length - 3 }} aviso(s) más…</p>
        </div>

        <div class="relative">
          <ScanBarcode class="pointer-events-none absolute left-4 top-1/2 size-7 -translate-y-1/2 text-slate-500" />
          <input ref="entrada" v-model="texto" type="text" autocomplete="off" :disabled="!pos.caja" :placeholder="pos.caja ? 'Escanee el producto o escriba su nombre aquí' : 'Primero abra la caja'" class="w-full rounded-xl border-2 border-slate-300 bg-white py-2.5 pl-12 pr-4 text-base outline-none focus:border-blue-500 disabled:bg-slate-100" @keydown.enter.prevent="alEnter" />
        </div>
        <p v-if="aviso" class="rounded-xl bg-amber-100 px-4 py-3 text-base font-semibold text-amber-900">{{ aviso }}</p>
        <p v-if="!pos.catalogo" class="rounded-xl bg-slate-200 px-4 py-3 text-base text-slate-700">Descargando los productos de la tienda… (se necesita internet la primera vez)</p>
        <div v-else-if="!pos.catalogo.variantes.some(esVendible)" class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-100 px-4 py-3 text-base font-semibold text-amber-900">
          <span>{{ enTienda.length ? `Hay ${enTienda.length} producto(s) en la tienda, pero ninguno tiene precio de tienda todavía: no se pueden vender.` : 'Todavía no hay productos con precio de tienda.' }} Avise a la administración para que los configure.</span>
          <button v-if="auth.esAdministracion" type="button" class="rounded-xl bg-amber-600 px-4 py-2 text-base font-extrabold text-white hover:bg-amber-700" @click="irAPrecios">Poner precios</button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto">
          <ul v-if="resultados.length" class="grid grid-cols-1 gap-2 xl:grid-cols-2">
            <li v-for="v in resultados" :key="v.varianteId">
              <button type="button" class="flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white px-4 py-3 text-left shadow-sm hover:border-blue-500 hover:bg-blue-50" :class="esVendible(v) ? '' : 'opacity-70'" @click="agregar(v)">
                <span class="min-w-0"><span class="flex items-center gap-2 truncate text-lg font-bold">{{ v.codigo }} · {{ v.color }}<span v-if="v.prueba" class="rounded-full bg-amber-500 px-2 text-xs font-extrabold text-white">PRUEBA</span></span><span class="block truncate text-sm text-slate-500">{{ v.nombre }}</span></span>
                <span class="text-right"><span v-if="esVendible(v)" class="block text-xl font-extrabold">{{ formatearColones(v.precio) }}</span><span v-else class="block rounded-lg bg-slate-200 px-2 py-0.5 text-sm font-bold text-slate-700">SIN PRECIO DE TIENDA</span><span class="block text-sm" :class="stockDe(v.varianteId) <= 0 ? 'font-bold text-red-600' : stockDe(v.varianteId) <= v.minimo ? 'font-bold text-amber-600' : 'text-slate-500'">{{ stockDe(v.varianteId) <= 0 ? 'SIN EXISTENCIAS' : `${stockDe(v.varianteId)} en tienda` }}</span></span>
              </button>
            </li>
          </ul>

          <!-- Venta terminada: qué entregar -->
          <div v-else-if="ultimaVenta" class="rounded-3xl border-2 border-green-400 bg-green-50 p-6 text-center">
            <CircleCheck class="mx-auto size-14 text-green-600" />
            <p class="mt-1 text-3xl font-extrabold text-green-800">VENTA REGISTRADA</p>
            <p class="text-lg text-green-900">Tiquete {{ numeroTexto(ultimaVenta) }} · {{ formatearColones(ultimaVenta.total) }}<span v-if="ultimaVenta.esPrueba" class="ml-2 rounded-full bg-amber-500 px-2 text-sm font-extrabold text-white">DE PRUEBA</span></p>
            <div v-if="vueltoVenta(ultimaVenta) > 0" class="mx-auto mt-3 max-w-md rounded-2xl bg-white px-6 py-4 shadow-sm">
              <p class="text-lg font-bold text-slate-700">ENTREGUE EL VUELTO</p>
              <p class="text-5xl font-extrabold text-green-700">{{ formatearColones(vueltoVenta(ultimaVenta)) }}</p>
            </div>
            <p class="mt-3 text-lg font-semibold text-green-900">Entregue el tiquete al cliente.</p>
            <p class="text-sm text-green-800">{{ ultimaVenta.enviada ? 'Ya está guardada en el sistema.' : pos.enLinea ? 'Enviándola al sistema…' : 'Quedó guardada en esta computadora; se enviará cuando haya internet.' }}</p>
            <div class="mt-4 flex flex-wrap justify-center gap-3">
              <button type="button" class="rounded-2xl bg-green-600 px-8 py-4 text-xl font-extrabold text-white shadow-sm hover:bg-green-700" @click="siguienteVenta">SIGUIENTE VENTA</button>
              <button v-if="conTarjeta(ultimaVenta)" type="button" class="flex items-center gap-2 rounded-2xl border-2 border-blue-600 bg-blue-600 px-5 py-4 text-base font-extrabold text-white hover:bg-blue-700" @click="imprimirCopiaComercio(ultimaVenta)"><Printer class="size-5" /> Imprimir copia para el voucher</button>
              <button type="button" class="flex items-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-5 py-4 text-base font-bold text-slate-800 hover:bg-slate-100" @click="imprimir(ultimaVenta, true)"><Printer class="size-5" /> Reimprimir tiquete del cliente</button>
            </div>
          </div>

          <!-- Lo más vendido: tarjetas para tocar y agregar al tiquete -->
          <div v-else-if="pos.caja && masVendidos.length" class="flex flex-col gap-3">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <p class="text-lg font-extrabold text-slate-900">Lo más vendido en esta tienda</p>
              <p class="text-sm text-slate-500">Toque un producto para agregarlo al tiquete</p>
            </div>
            <ul class="grid grid-cols-2 gap-3 xl:grid-cols-3">
              <li v-for="v in masVendidos" :key="v.varianteId">
                <button type="button" class="flex h-full min-h-16 w-full flex-col justify-between gap-2 rounded-xl border-2 border-slate-200 bg-white p-3 text-left shadow-sm hover:border-blue-500 hover:bg-blue-50" @click="agregar(v)">
                  <span class="min-w-0">
                    <span class="block truncate text-base font-extrabold text-slate-900">{{ v.codigo }}</span>
                    <span class="block truncate text-sm text-slate-600">{{ v.color }} · {{ v.nombre }}</span>
                  </span>
                  <span class="flex items-end justify-between gap-2">
                    <span class="text-lg font-extrabold text-blue-700">{{ formatearColones(v.precio) }}</span>
                    <span class="text-right text-xs leading-tight text-slate-500">Vendidos: {{ textoCantidad(v.vendidos, v.unidad) }}<br />En tienda: {{ stockDe(v.varianteId) }}</span>
                  </span>
                </button>
              </li>
            </ul>
          </div>

          <!-- Cómo vender -->
          <div v-else-if="pos.caja && !carrito.length && pos.catalogo?.variantes.some(esVendible)" class="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <p class="text-2xl font-extrabold text-slate-900">Cómo hacer una venta</p>
            <ol class="mt-4 grid gap-3 sm:grid-cols-2">
              <li class="flex items-start gap-3 rounded-2xl bg-blue-50 p-4"><span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xl font-extrabold text-white">1</span><span class="text-lg"><b>Escanee</b> el código de barras del producto. Si no lee, escriba el nombre arriba y toque el producto.</span></li>
              <li class="flex items-start gap-3 rounded-2xl bg-blue-50 p-4"><span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xl font-extrabold text-white">2</span><span class="text-lg"><b>Revise</b> a la derecha que los productos y el total estén bien.</span></li>
              <li class="flex items-start gap-3 rounded-2xl bg-blue-50 p-4"><span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xl font-extrabold text-white">3</span><span class="text-lg">Toque el botón verde <b>COBRAR</b> y elija cómo paga el cliente.</span></li>
              <li class="flex items-start gap-3 rounded-2xl bg-blue-50 p-4"><span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xl font-extrabold text-white">4</span><span class="text-lg">Entregue el <b>vuelto</b> y el <b>tiquete</b>. ¡Listo!</span></li>
            </ol>
            <p class="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-base text-amber-900"><Info class="mr-1 inline size-5" /> Al terminar su turno <b>cierre la caja</b> (botón «Cerrar caja» arriba): cuente el dinero y escríbalo.</p>
          </div>
        </div>
      </section>

      <!-- Tiquete en curso -->
      <aside class="flex min-h-0 flex-col rounded-3xl border-2 border-slate-200 bg-white shadow-sm">
        <div class="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <p class="text-lg font-extrabold">Tiquete <span class="text-base font-semibold text-slate-500">({{ textoCarrito }})</span></p>
          <button v-if="carrito.length" type="button" class="rounded-lg px-3 py-1.5 text-base font-semibold text-red-600 hover:bg-red-50" @click="vaciar">Borrar todo</button>
        </div>
        <div class="border-b border-slate-200 px-4 py-3">
          <div v-if="cliente" class="flex items-center justify-between gap-2">
            <p class="min-w-0 truncate text-base font-bold">{{ cliente.nombre }} <span class="text-sm font-semibold text-slate-500">· {{ cliente.cedula }}</span>
              <span v-if="cliente.esMayorista" class="ml-1 rounded-full bg-violet-100 px-2 text-xs font-bold text-violet-800">Mayorista</span></p>
            <button type="button" class="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100" @click="quitarCliente">Quitar</button>
          </div>
          <div v-else>
            <input v-model="buscarCliente" type="text" placeholder="Cliente (opcional): escriba nombre o cédula" class="input !min-h-10" aria-label="Buscar cliente" />
            <ul v-if="clientesCoinciden.length" class="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
              <li v-for="c in clientesCoinciden" :key="c.id">
                <button type="button" class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50" @click="elegirCliente(c)">
                  <span class="min-w-0 truncate font-semibold">{{ c.nombre }} <span class="text-sm text-slate-500">· {{ c.cedula }}</span></span>
                  <span v-if="c.esMayorista" class="shrink-0 rounded-full bg-violet-100 px-2 text-xs font-bold text-violet-800">Mayorista</span>
                </button>
              </li>
            </ul>
            <p v-else-if="buscarCliente.trim() && !formCliente" class="mt-2 text-sm text-slate-500">No aparece ese cliente.</p>
            <p v-else-if="!formCliente" class="mt-1 text-xs text-slate-500">Sin cliente: venta general.</p>
            <button v-if="!formCliente" type="button" class="mt-2 min-h-9 w-full rounded-lg border border-dashed border-slate-400 px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50" @click="abrirFormCliente">+ Registrar cliente nuevo</button>
            <form v-if="formCliente" class="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 p-3 text-sm" @submit.prevent="guardarCliente">
              <p class="col-span-2 font-bold text-slate-800">Cliente nuevo</p>
              <label class="col-span-2 flex flex-col font-semibold text-slate-700">Nombre<input v-model="nuevoCliente.nombre" type="text" maxlength="160" class="input mt-1 !min-h-10 text-sm" /></label>
              <label class="flex flex-col font-semibold text-slate-700">Tipo de identificación
                <select v-model="nuevoCliente.tipoIdentificacion" class="input mt-1 !min-h-10 text-sm">
                  <option value="01">Cédula física</option>
                  <option value="02">Cédula jurídica</option>
                  <option value="03">DIMEX</option>
                  <option value="04">NITE</option>
                </select>
              </label>
              <label class="flex flex-col font-semibold text-slate-700">Cédula<input v-model="nuevoCliente.cedula" type="text" maxlength="40" class="input mt-1 !min-h-10 text-sm" /></label>
              <label class="flex flex-col font-semibold text-slate-700">Teléfono<input v-model="nuevoCliente.telefono" type="text" maxlength="40" class="input mt-1 !min-h-10 text-sm" /></label>
              <label class="flex flex-col font-semibold text-slate-700">Correo<input v-model="nuevoCliente.email" type="email" maxlength="160" class="input mt-1 !min-h-10 text-sm" /></label>
              <label class="col-span-2 flex items-center gap-2 font-semibold text-slate-700"><input v-model="nuevoCliente.esMayorista" type="checkbox" class="size-4" /> Cliente mayorista (precio 3 a cualquier cantidad)</label>
              <p v-if="errorCliente" class="col-span-2 rounded-lg bg-red-100 px-3 py-2 font-semibold text-red-700">{{ errorCliente }}</p>
              <button type="button" class="min-h-10 rounded-lg border-2 border-slate-300 px-3 font-bold text-slate-700 hover:bg-slate-100" @click="formCliente = false">Cancelar</button>
              <button type="submit" class="min-h-10 rounded-lg bg-slate-800 px-3 font-bold text-white hover:bg-slate-900 disabled:bg-slate-300" :disabled="guardandoCliente || !pos.enLinea">{{ guardandoCliente ? 'Guardando…' : 'Registrar y usar' }}</button>
              <p v-if="!pos.enLinea" class="col-span-2 text-xs text-amber-700">Sin internet no se pueden registrar clientes.</p>
            </form>
          </div>
        </div>
        <ul class="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
          <li v-for="l in carrito" :key="l.varianteId" class="px-3 py-3">
            <div class="flex items-start justify-between gap-2">
              <p class="min-w-0 text-base font-bold leading-tight">{{ l.codigo }} · {{ l.color }}<span v-if="l.prueba" class="ml-2 rounded-full bg-amber-500 px-2 text-xs font-extrabold text-white">PRUEBA</span></p>
              <p class="shrink-0 text-lg font-extrabold">{{ formatearColones(l.precio * l.cantidad) }}</p>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" class="rounded-lg border-2 border-slate-300 p-1.5 hover:bg-slate-100" aria-label="Menos" @click="cambiarCantidad(l, -1)"><Minus class="size-4" /></button>
              <span class="w-8 text-center text-lg font-extrabold">{{ l.cantidad }}</span>
              <button type="button" class="rounded-lg border-2 border-slate-300 p-1.5 hover:bg-slate-100" aria-label="Más" @click="cambiarCantidad(l, 1)"><Plus class="size-4" /></button>
              <label class="ml-1 flex items-center gap-1 text-sm font-bold text-slate-700" :class="l.rebajoMaxPct && l.lista === 'detalle' ? '' : 'opacity-50'">
                Rebaja
                <input type="number" min="0" :max="l.rebajoMaxPct" step="1" class="input !w-16 !min-h-9 px-2 text-right text-base" :value="l.rebaja" :disabled="!l.rebajoMaxPct || l.lista !== 'detalle'" :aria-label="`Rebaja de ${l.codigo} ${l.color} en por ciento`" @change="cambiarRebaja(l, $event.target.value); $event.target.value = l.rebaja" />%
              </label>
              <button v-if="puedeLista(l)" type="button" class="rounded-lg border-2 border-slate-300 px-2 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-100" @click="alternarNormal(l)">{{ l.normal ? 'Quitar precio normal' : 'Cobrar a precio normal' }}</button>
              <button type="button" class="ml-auto p-1.5 text-slate-500 hover:text-red-600" aria-label="Quitar" @click="quitar(l)"><Trash2 class="size-5" /></button>
            </div>
            <p class="mt-1 text-sm text-slate-500">{{ formatearColones(l.precio) }} cada {{ nombreUnidad(unidadDe(l.varianteId), 1) }}
              <span v-if="l.lista !== 'detalle'" class="ml-1 rounded-full bg-violet-100 px-2 text-xs font-bold text-violet-800">{{ NOMBRE_LISTA[l.lista] }}</span>
              <span v-else-if="l.rebaja > 0" class="ml-1 rounded-full bg-violet-100 px-2 text-xs font-bold text-violet-800">rebajado {{ l.rebaja }} %</span>
              <span v-else-if="l.normal" class="text-xs">· precio normal (a pedido)</span>
              <span v-else-if="faltanParaPromo(l)" class="text-xs">· promoción desde {{ l.promoMinimo > 0 ? l.promoMinimo : minimoPromo }} unidades del mismo código (faltan {{ faltanParaPromo(l) }})</span>
              <span v-else-if="!l.rebajoMaxPct" class="text-xs">· sin rebaja</span>
              <span v-else class="text-xs">· rebaja hasta {{ l.rebajoMaxPct }} %</span>
            </p>
          </li>
          <li v-if="!carrito.length" class="px-4 py-10 text-center text-lg text-slate-500">Aquí aparecen los productos que escanee.</li>
        </ul>
        <div class="border-t-2 border-slate-200 p-4">
          <p class="flex items-baseline justify-between"><span class="text-base font-bold text-slate-600">TOTAL</span><span class="text-3xl font-extrabold text-slate-900">{{ formatearColones(total) }}</span></p>
          <p v-if="redondeoCarrito !== 0" class="text-right text-sm font-medium text-slate-500">Incluye redondeo de {{ formatearColones(redondeoCarrito) }}</p>
          <button type="button" class="mt-3 w-full rounded-xl py-3.5 text-lg font-extrabold text-white shadow-sm transition disabled:cursor-not-allowed disabled:bg-slate-300" :class="pos.caja ? 'bg-green-600 hover:bg-green-700' : 'bg-blue-600 hover:bg-blue-700'" :disabled="!!pos.caja && !carrito.length" @click="abrirCobro">{{ !pos.caja ? 'ABRIR LA CAJA PRIMERO' : carrito.length ? `COBRAR ${formatearColones(total)}` : 'COBRAR' }}</button>
          <p class="mt-1 text-center text-xs text-slate-500">Atajos: F2 buscar · F12 cobrar</p>
        </div>
      </aside>
    </main>

    <!-- Cobro -->
    <div v-if="cobrando" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3">
      <div class="flex max-h-full w-full max-w-2xl flex-col rounded-3xl bg-white shadow-xl">
        <div class="min-h-0 flex-1 overflow-y-auto p-6 pb-3">
        <div class="flex items-start justify-between"><p class="text-xl font-bold text-slate-600">COBRAR</p><button type="button" class="rounded-lg p-1 hover:bg-slate-100" aria-label="Cerrar" @click="cobrando = false"><X class="size-6" /></button></div>
        <p class="text-6xl font-extrabold text-slate-900">{{ formatearColones(total) }}</p>
        <p v-if="redondeoCarrito !== 0" class="text-base font-semibold text-slate-500">Incluye redondeo de {{ formatearColones(redondeoCarrito) }}</p>
        <div v-if="!dividido && pagos[0].medio === 'efectivo' && pagos[0].recibido !== '' && Number(pagos[0].recibido) >= Number(pagos[0].monto)" class="mt-2 flex items-center justify-between rounded-2xl bg-green-100 px-5 py-3">
          <p class="text-xl font-extrabold text-green-900">DÉ DE VUELTO</p>
          <p class="text-5xl font-extrabold text-green-700">{{ formatearColones(Number(pagos[0].recibido) - Number(pagos[0].monto)) }}</p>
        </div>

        <template v-if="!dividido">
          <p class="mt-4 text-lg font-bold"><span class="mr-2 inline-flex size-7 items-center justify-center rounded-full bg-slate-800 text-base text-white">1</span>¿Cómo paga el cliente?</p>
          <div class="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button v-for="m in MEDIOS" :key="m[0]" type="button" class="flex flex-col items-center gap-1 rounded-2xl border-2 px-2 py-4 text-base font-extrabold transition" :class="pagos[0].medio === m[0] ? 'border-blue-600 bg-blue-600 text-white shadow-sm' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'" @click="elegirMedio(m[0])"><component :is="m[2]" class="size-8" /> {{ m[1] }}</button>
          </div>
          <div v-if="!pagos[0].medio" class="mt-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-900">
            <p class="text-lg font-extrabold">Toque arriba cómo paga el cliente</p>
            <p class="text-base">Antes de cobrar hay que elegir si paga en <b>efectivo</b> o con <b>tarjeta</b>. Así el dinero queda bien anotado.</p>
          </div>
          <div v-else class="mt-4 rounded-2xl bg-blue-600 p-4 text-white">
            <p class="text-lg font-extrabold"><span class="mr-2 inline-flex size-7 items-center justify-center rounded-full bg-white text-base text-blue-700">2</span>{{ INSTRUCCION[pagos[0].medio][0] }}</p>
            <ol class="mt-1 list-decimal space-y-0.5 pl-6 text-base"><li v-for="(paso, i) in INSTRUCCION[pagos[0].medio][1]" :key="i">{{ paso }}</li></ol>
          </div>
          <template v-if="!pagos[0].medio" />
          <template v-else-if="pagos[0].medio === 'efectivo'">
            <p class="mt-4 text-lg font-bold">¿Cuánto dinero le dieron?</p>
            <input v-model="pagos[0].recibido" type="number" min="0" step="1" placeholder="Escriba el monto" class="mt-1 w-full rounded-2xl border-2 border-slate-300 px-4 py-4 text-3xl font-extrabold outline-none focus:border-blue-500" aria-label="Efectivo recibido" />
            <div class="mt-2 flex flex-wrap gap-2">
              <button type="button" class="rounded-xl border-2 border-slate-300 px-4 py-2.5 text-base font-bold hover:bg-slate-100" @click="billete(pagos[0], pagos[0].monto)">Exacto</button>
              <button v-for="b in RAPIDOS" :key="b" type="button" class="rounded-xl border-2 border-slate-300 px-4 py-2.5 text-base font-bold hover:bg-slate-100" @click="billete(pagos[0], b)">{{ formatearColones(b).replace(',00', '') }}</button>
            </div>
            <p v-if="pagos[0].recibido !== '' && Number(pagos[0].recibido) < Number(pagos[0].monto)" class="mt-3 rounded-2xl bg-red-100 px-5 py-3 text-lg font-bold text-red-700">Lo que le dieron NO alcanza: faltan {{ formatearColones(Number(pagos[0].monto) - Number(pagos[0].recibido)) }}.</p>
          </template>
          <template v-else>
          <p v-if="pagos[0].medio === 'tarjeta'" class="mt-4 text-lg font-bold">Número del voucher (sale en el datáfono)</p>
          <p v-else-if="pagos[0].medio === 'sinpe'" class="mt-4 text-lg font-bold">Número de referencia del SINPE (sale en el comprobante, tiene que ser de hoy)</p>
          <input v-model="pagos[0].referencia" type="text" maxlength="60" :inputmode="pagos[0].medio === 'tarjeta' || pagos[0].medio === 'sinpe' ? 'numeric' : 'text'" :class="(pagos[0].medio === 'tarjeta' || pagos[0].medio === 'sinpe') && !pagos[0].referencia ? '!border-amber-400' : ''" :placeholder="pagos[0].medio === 'tarjeta' ? 'Escriba el número del voucher (obligatorio)' : pagos[0].medio === 'sinpe' ? 'Escriba la referencia del SINPE (obligatorio)' : pagos[0].medio === 'nota_credito' ? 'Código de la nota de crédito (NC-T01-000001)' : 'Número de comprobante (opcional)'" class="mt-4 w-full rounded-2xl border-2 border-slate-300 px-4 py-3 text-lg outline-none focus:border-blue-500" />
          </template>
          <button type="button" class="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-400 bg-blue-50 px-4 py-3 text-lg font-bold text-blue-700 transition hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-200" @click="dividido = true"><Wallet class="size-5" /> Pagar con dos formas (dividir el pago)</button>
        </template>

        <template v-else>
          <p class="mt-4 text-lg font-bold">Pago dividido: agregue cada forma de pago hasta cubrir el total.</p>
          <div v-for="(p, i) in pagos" :key="i" class="mt-3 rounded-2xl border-2 border-slate-200 p-3">
            <div class="flex items-center gap-2">
              <select v-model="p.medio" class="input !w-auto" :class="p.medio ? '' : '!border-amber-400'"><option value="" disabled>Elija…</option><option v-for="m in MEDIOS" :key="m[0]" :value="m[0]">{{ m[1] }}</option></select>
              <input v-model="p.monto" type="number" min="0" step="0.01" class="input" aria-label="Monto" />
              <button v-if="pagos.length > 1" type="button" class="p-1 text-slate-500 hover:text-red-600" aria-label="Quitar pago" @click="quitarPago(i)"><Trash2 class="size-5" /></button>
            </div>
            <input v-if="p.medio === 'efectivo'" v-model="p.recibido" type="number" min="0" step="1" placeholder="Efectivo que le dieron (obligatorio)" class="input mt-2" aria-label="Efectivo recibido" />
            <input v-else-if="p.medio" v-model="p.referencia" type="text" maxlength="60" :inputmode="p.medio === 'tarjeta' ? 'numeric' : 'text'" :placeholder="p.medio === 'nota_credito' ? 'Código de la nota de crédito (NC-T01-000001)' : p.medio === 'tarjeta' ? 'Número del voucher (obligatorio)' : p.medio === 'sinpe' ? 'Número de referencia del SINPE (obligatorio)' : 'Comprobante (opcional)'" class="input mt-2" />
            <p v-if="p.medio === 'efectivo' && p.recibido !== '' && Number(p.recibido) >= Number(p.monto)" class="mt-1 text-lg font-bold text-green-700">Vuelto: {{ formatearColones(Number(p.recibido) - Number(p.monto)) }}</p>
          </div>
          <div class="mt-2 flex flex-wrap items-center gap-2"><span class="text-base text-slate-500">Agregar:</span><button v-for="m in MEDIOS" :key="m[0]" type="button" class="rounded-xl border-2 border-slate-300 px-3 py-1.5 text-base font-semibold hover:bg-slate-100" @click="agregarPago(m[0])">+ {{ m[1] }}</button></div>
          <p class="mt-2 text-lg font-bold" :class="Math.abs(faltante) < 0.005 ? 'text-green-700' : 'text-amber-700'">{{ Math.abs(faltante) < 0.005 ? 'El pago cubre el total.' : faltante > 0 ? `Todavía faltan ${formatearColones(faltante)}` : `Se pasa por ${formatearColones(-faltante)}` }}</p>
          <button type="button" class="mt-1 text-base font-semibold text-slate-500 underline" @click="dividido = false; pagos = [{ medio: '', monto: total, referencia: '', recibido: '' }]">Volver a una sola forma de pago</button>
        </template>

        <label class="mt-3 flex items-center gap-2 text-base"><input type="checkbox" class="size-5" :checked="pos.imprimirAuto" @change="guardarImprimirAuto($event.target.checked)" /> Imprimir el tiquete al cobrar</label>
        </div>
        <div class="shrink-0 rounded-b-3xl border-t border-slate-200 bg-white px-6 pb-4 pt-3">
          <p v-if="errorCobro" class="mb-2 rounded-xl bg-red-100 px-4 py-3 text-lg font-bold text-red-700">{{ errorCobro }}</p>
          <button type="button" class="w-full rounded-2xl bg-green-600 py-5 text-2xl font-extrabold text-white shadow-sm hover:bg-green-700 disabled:bg-slate-300" :class="pagos.some((p) => !p.medio) ? '!bg-slate-400 hover:!bg-slate-500' : ''" :disabled="guardando" @click="confirmarCobro">{{ guardando ? 'Guardando…' : textoConfirmar }}</button>
          <button type="button" class="mt-1 w-full py-1.5 text-base font-semibold text-slate-500 hover:text-slate-800" @click="cobrando = false">Volver al tiquete</button>
        </div>
      </div>
    </div>

    <!-- Confirmar la contraseña con internet -->
    <div v-if="mostrarReauth" class="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-3" @click.self="mostrarReauth = false">
      <form class="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl" @submit.prevent="confirmarClave">
        <p class="text-2xl font-extrabold text-slate-900">Confirme su contraseña</p>
        <p class="mt-1 text-base text-slate-600">Entró sin internet. Escriba su contraseña de siempre para enviar al sistema lo que se hizo.</p>
        <CampoClave v-model="claveReauth" autocomplete="current-password" class="mt-3" input-class="!min-h-14 text-xl" placeholder="Contraseña" required />
        <p v-if="errorReauth" class="mt-2 rounded-xl bg-red-100 px-4 py-3 text-base font-bold text-red-700">{{ errorReauth }}</p>
        <button type="submit" class="mt-3 w-full rounded-2xl bg-blue-600 py-4 text-xl font-extrabold text-white hover:bg-blue-700 disabled:bg-slate-300" :disabled="reautenticando">{{ reautenticando ? 'Confirmando…' : 'CONFIRMAR' }}</button>
        <button type="button" class="mt-2 w-full py-2 text-base font-semibold text-slate-500 hover:text-slate-800" @click="mostrarReauth = false">Ahora no</button>
      </form>
    </div>

    <!-- Paneles -->
    <div v-if="panel" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3" @click.self="panel = ''; cierreHecho = null">
      <div class="max-h-full w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-xl">
        <div class="mb-4 flex items-start justify-between">
          <p class="text-2xl font-extrabold text-slate-900">{{ { caja: cierreHecho ? 'Caja cerrada' : pos.caja ? 'Cerrar la caja' : 'Abrir la caja', turno: 'Ventas', alertas: 'Se está acabando', inventario: 'Inventario de la tienda', rechazadas: 'Ventas que no se pudieron enviar' }[panel] }}</p>
          <button type="button" class="rounded-lg p-1 hover:bg-slate-100" aria-label="Cerrar" @click="panel = ''; cierreHecho = null"><X class="size-6" /></button>
        </div>

        <template v-if="panel === 'caja'">
          <template v-if="!pos.caja && !cierreHecho">
            <ol class="list-decimal space-y-0.5 rounded-xl bg-blue-600 p-3 pl-8 text-sm text-white"><li>Abra la gaveta y <b>cuente</b> el efectivo con que empieza el día.</li><li>Escriba ese monto aquí abajo.</li><li>Toque <b>ABRIR CAJA</b>.</li></ol>
            <p class="mt-3 text-base font-bold">¿Con cuánto efectivo empieza?</p>
            <input v-model="fondo" type="number" min="0" step="1" placeholder="₡ Escriba el monto (si empieza sin dinero, escriba 0)" class="mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-xl font-bold outline-none focus:border-blue-500" />
            <p v-if="errorCaja" class="mt-2 rounded-xl bg-red-100 px-4 py-3 text-lg font-bold text-red-700">{{ errorCaja }}</p>
            <button type="button" class="mt-3 w-full rounded-xl bg-blue-600 py-3 text-lg font-extrabold text-white shadow-sm hover:bg-blue-700" @click="hacerAbrirCaja">ABRIR CAJA</button>
            <div v-if="auth.esSistema" class="mt-4 rounded-xl border-2 border-amber-400 bg-amber-50 p-3">
              <p class="text-base font-extrabold text-amber-900">Caja de prueba (administrador del sistema)</p>
              <p class="text-sm text-amber-900">Solo esta caja practica con una copia del inventario. Las demás cajas siguen vendiendo lo real. Al terminar, todo lo que generó se borra.</p>
              <button type="button" class="mt-2 w-full rounded-xl border-2 border-amber-500 bg-white py-2.5 text-base font-extrabold text-amber-800 hover:bg-amber-100 disabled:opacity-60" :disabled="cambiandoPrueba || !pos.enLinea" @click="abrirPrueba">{{ cambiandoPrueba ? 'Preparando…' : 'ABRIR CAJA DE PRUEBA' }}</button>
            </div>
          </template>
          <template v-else-if="pos.caja?.prueba">
            <div class="rounded-xl border-2 border-amber-400 bg-amber-50 p-4">
              <p class="text-lg font-extrabold text-amber-900">Esta es una caja de prueba</p>
              <p class="mt-1 text-base text-amber-900">No se cuenta ni se cierra: al terminar se borra la caja y todo lo que se hizo en ella (ventas de práctica, facturas de compra y existencias de la copia). Lo real y las demás cajas no se tocan.</p>
              <p class="mt-2 text-sm text-amber-900"><b>{{ turno.ventas }}</b> venta(s) de práctica por <b>{{ formatearColones(turno.total) }}</b></p>
              <button type="button" class="mt-3 w-full rounded-xl bg-amber-500 py-3 text-lg font-extrabold text-white hover:bg-amber-600 disabled:opacity-60" :disabled="cambiandoPrueba || !pos.enLinea" @click="terminarPrueba">{{ cambiandoPrueba ? 'Borrando…' : 'TERMINAR PRUEBA Y BORRAR TODO' }}</button>
              <p v-if="!pos.enLinea" class="mt-2 text-sm font-semibold text-red-700">Necesita internet: la caja de prueba se borra en el servidor.</p>
            </div>
          </template>
          <template v-else-if="pos.caja">
            <div class="mb-3 rounded-xl bg-slate-100 p-3 text-sm">
              <p>Abierta desde <b>{{ formatearFechaHora(pos.caja.abiertaEn) }}</b> con {{ formatearColones(pos.caja.fondoInicial) }}</p>
              <p><b>{{ turno.ventas }}</b> venta(s) por <b>{{ formatearColones(turno.total) }}</b></p>
              <p v-for="(m, k) in turno.porMedio" :key="k" class="text-base text-slate-600">{{ ETIQUETA[k] ?? k }}: {{ formatearColones(m) }}</p>
            </div>
            <ol class="list-decimal space-y-0.5 rounded-xl bg-blue-600 p-3 pl-8 text-sm text-white"><li>Abra la gaveta y <b>cuente TODO el efectivo</b> que hay (incluya el que tenía al empezar).</li><li>Escriba cuántos billetes y monedas hay de cada uno.</li><li>Toque <b>CERRAR CAJA</b>. El sistema compara con lo que debe haber.</li></ol>
            <div class="mt-4 flex flex-wrap gap-2">
              <button type="button" class="min-h-10 rounded-lg border-2 border-slate-300 px-3 text-sm font-bold text-slate-800 hover:bg-slate-100" :class="formMov === 'gasto' ? '!border-blue-600 !text-blue-700' : ''" @click="abrirMov('gasto')">Registrar gasto</button>
              <button type="button" class="min-h-10 rounded-lg border-2 border-slate-300 px-3 text-sm font-bold text-slate-800 hover:bg-slate-100" :class="formMov === 'deposito' ? '!border-blue-600 !text-blue-700' : ''" @click="abrirMov('deposito')">Depósito al banco</button>
              <button type="button" class="min-h-10 rounded-lg border-2 border-slate-300 px-3 text-sm font-bold text-slate-800 hover:bg-slate-100" :class="formMov === 'proveedor' ? '!border-blue-600 !text-blue-700' : ''" @click="abrirMov('proveedor')">Proveedores</button>
            </div>
            <div v-if="formMov === 'proveedor'" class="mt-3 grid gap-2 rounded-xl border border-slate-200 p-3 text-sm">
              <p class="font-bold text-slate-700">Proveedores de esta tienda</p>
              <ul v-if="(pos.catalogo?.proveedores ?? []).length" class="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                <li v-for="p in pos.catalogo.proveedores" :key="p.id" class="flex justify-between gap-2 px-2 py-1.5">
                  <span class="font-semibold">{{ p.nombre }}</span>
                  <span class="text-xs text-slate-500">{{ p.cedula ?? '' }}<span v-if="p.condicionesPago"> · {{ p.condicionesPago }}</span></span>
                </li>
              </ul>
              <p v-else class="text-slate-500">Todavía no hay proveedores registrados para esta tienda.</p>
              <p class="mt-1 font-bold text-slate-700">Registrar proveedor nuevo</p>
              <label class="flex flex-col font-semibold text-slate-700">Nombre<input v-model="nuevoProveedor.nombre" type="text" maxlength="160" class="input mt-1 !min-h-10 text-sm" /></label>
              <div class="grid grid-cols-2 gap-2">
                <label class="flex flex-col font-semibold text-slate-700">Cédula (opcional)<input v-model="nuevoProveedor.cedula" type="text" maxlength="40" class="input mt-1 !min-h-10 text-sm" /></label>
                <label class="flex flex-col font-semibold text-slate-700">Teléfono (opcional)<input v-model="nuevoProveedor.telefono" type="text" maxlength="40" class="input mt-1 !min-h-10 text-sm" /></label>
              </div>
              <label class="flex flex-col font-semibold text-slate-700">Condiciones de pago
                <select v-model="nuevoProveedor.condicionesPago" class="input mt-1 !min-h-10 text-sm">
                  <option v-for="c in CONDICIONES_PROVEEDOR" :key="c" :value="c">{{ c }}</option>
                </select>
              </label>
              <p v-if="errorProveedor" class="rounded-lg bg-red-100 px-3 py-2 font-semibold text-red-700">{{ errorProveedor }}</p>
              <button type="button" class="min-h-10 rounded-lg bg-slate-800 px-3 font-bold text-white hover:bg-slate-900 disabled:bg-slate-300" :disabled="guardandoProveedor || !pos.enLinea" @click="guardarProveedor">{{ guardandoProveedor ? 'Guardando…' : 'Guardar proveedor' }}</button>
              <p v-if="!pos.enLinea" class="text-xs text-amber-700">Sin internet no se pueden registrar proveedores.</p>
            </div>
            <form v-if="formMov === 'gasto'" class="mt-3 grid gap-2 rounded-xl border border-slate-200 p-3 text-sm" @submit.prevent="guardarGasto">
              <label class="flex flex-col font-semibold text-slate-700">Tipo de gasto
                <select v-model="movGasto.categoria" class="input mt-1 !min-h-10 text-sm">
                  <option v-for="c in CATEGORIAS_GASTO" :key="c[0]" :value="c[0]">{{ c[1] }}</option>
                </select>
              </label>
              <label class="flex flex-col font-semibold text-slate-700">Monto
                <input v-model="movGasto.monto" type="number" min="0" step="1" class="input mt-1 !min-h-10 text-sm" placeholder="₡" />
              </label>
              <label class="flex flex-col font-semibold text-slate-700">Descripción
                <input v-model="movGasto.descripcion" type="text" maxlength="200" class="input mt-1 !min-h-10 text-sm" placeholder="Por ejemplo: agua del mes" />
              </label>
              <div class="grid grid-cols-2 gap-2">
                <label class="flex flex-col font-semibold text-slate-700">Proveedor
                  <select v-model="movGasto.proveedor" class="input mt-1 !min-h-10 text-sm">
                    <option value="">Escoja el proveedor</option>
                    <option v-for="p in pos.catalogo?.proveedores ?? []" :key="p.id" :value="p.nombre">{{ p.nombre }}</option>
                  </select>
                </label>
                <label class="flex flex-col font-semibold text-slate-700">Número de factura<input v-model="movGasto.factura" type="text" maxlength="60" class="input mt-1 !min-h-10 text-sm" /></label>
              </div>
              <label class="flex flex-col font-semibold text-slate-700">Fecha de la factura<input v-model="movGasto.fechaFactura" type="date" :max="fechaHoyISO()" class="input mt-1 !min-h-10 text-sm" /></label>
              <p class="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">Este gasto queda anotado como constancia para la oficina. <b>No cambia el efectivo esperado del cierre</b> ni va a los libros.</p>
              <button type="submit" class="min-h-10 rounded-lg bg-slate-800 px-3 text-sm font-bold text-white hover:bg-slate-900 disabled:bg-slate-300" :disabled="guardandoMov || !pos.enLinea">{{ guardandoMov ? 'Guardando…' : 'Guardar gasto' }}</button>
            </form>
            <form v-if="formMov === 'deposito'" class="mt-3 grid gap-2 rounded-xl border border-slate-200 p-3 text-sm" @submit.prevent="guardarDeposito">
              <label class="flex flex-col font-semibold text-slate-700">Monto que se lleva al banco
                <input v-model="movDeposito.monto" type="number" min="0" step="1" class="input mt-1 !min-h-10 text-sm" placeholder="₡" />
              </label>
              <label class="flex flex-col font-semibold text-slate-700">Cuenta bancaria
                <select v-model="movDeposito.bancoId" class="input mt-1 !min-h-10 text-sm">
                  <option v-for="b in pos.catalogo?.bancos ?? []" :key="b.id" :value="b.id">{{ b.nombre }}</option>
                </select>
              </label>
              <label class="flex flex-col font-semibold text-slate-700">Boleta o referencia (opcional)<input v-model="movDeposito.referencia" type="text" maxlength="80" class="input mt-1 !min-h-10 text-sm" /></label>
              <button type="submit" class="min-h-10 rounded-lg bg-slate-800 px-3 text-sm font-bold text-white hover:bg-slate-900 disabled:bg-slate-300" :disabled="guardandoMov || !pos.enLinea">{{ guardandoMov ? 'Guardando…' : 'Guardar depósito' }}</button>
            </form>
            <p v-if="errorMov" class="mt-2 rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">{{ errorMov }}</p>
            <p v-if="!pos.enLinea" class="mt-2 text-sm text-amber-700">Sin internet: los gastos y depósitos se registran cuando vuelva la conexión.</p>
            <div v-if="movimientosTurno.length" class="mt-3 rounded-xl border border-slate-200 p-3 text-sm">
              <p class="font-bold text-slate-700">Gastos y depósitos de este turno</p>
              <ul class="mt-1 divide-y divide-slate-100">
                <li v-for="m in movimientosTurno" :key="m.id ?? m.registrado" class="flex justify-between py-1">
                  <span>{{ m.tipo === 'gasto' ? 'Gasto' : 'Depósito a' }} {{ m.tipo === 'gasto' ? m.descripcion : (m.banco ?? 'banco') }}<span v-if="m.tipo === 'gasto' && m.estado === 'constancia'" class="ml-1 text-xs text-slate-500">(solo constancia, no afecta el cierre)</span><span v-else-if="m.tipo === 'gasto' && m.estado !== 'aprobado'" class="ml-1 text-xs text-slate-500">(pendiente)</span></span>
                  <span class="tabular-nums">{{ formatearColones(m.monto) }}</span>
                </li>
              </ul>
            </div>
            <div class="mt-3 rounded-xl border border-slate-300 bg-white p-3 text-sm">
              <p class="text-base font-bold text-slate-700">Debe haber en la gaveta</p>
              <p class="flex justify-between"><span>Fondo con que se abrió la caja</span><span class="tabular-nums">{{ formatearColones(pos.caja.fondoInicial) }}</span></p>
              <p class="flex justify-between"><span>+ Ventas cobradas en efectivo</span><span class="tabular-nums">{{ formatearColones(turno.porMedio.efectivo ?? 0) }}</span></p>
              <p v-if="turno.gastos" class="flex justify-between"><span>− Gastos pagados de la gaveta</span><span class="tabular-nums">{{ formatearColones(turno.gastos) }}</span></p>
              <p v-if="turno.depositos" class="flex justify-between"><span>− Depósitos al banco</span><span class="tabular-nums">{{ formatearColones(turno.depositos) }}</span></p>
              <p class="mt-1 flex justify-between border-t border-slate-200 pt-1 font-extrabold"><span>= Efectivo esperado</span><span class="tabular-nums">{{ formatearColones(efectivoEsperado()) }}</span></p>
              <p v-for="m in cierreVivo.medios" :key="m.medio" class="flex justify-between"><span>+ {{ ETIQUETA[m.medio] }} (sistema)</span><span class="tabular-nums">{{ formatearColones(m.sistema) }}</span></p>
              <p class="mt-1 flex justify-between border-t border-slate-200 pt-1 font-extrabold"><span>= Total esperado del día</span><span class="tabular-nums">{{ formatearColones(cierreVivo.totalEsperado) }}</span></p>
              <p class="mt-3 flex justify-between text-base text-slate-600"><span>Total contado hasta ahora</span><span class="tabular-nums">{{ formatearColones(cierreVivo.totalContado) }}</span></p>
              <p class="flex justify-between text-base font-extrabold" :class="!hayConteo ? 'text-slate-400' : cierreVivo.diferencia === 0 ? 'text-green-700' : cierreVivo.diferencia < 0 ? 'text-red-600' : 'text-amber-600'">
                <span>{{ !hayConteo ? 'Diferencia' : cierreVivo.diferencia === 0 ? 'Cuadra exacto' : cierreVivo.diferencia < 0 ? 'Faltan' : 'Sobran' }}</span>
                <span class="tabular-nums">{{ hayConteo ? formatearColones(Math.abs(cierreVivo.diferencia)) : '—' }}</span>
              </p>
            </div>
            <p class="mt-3 text-base font-bold">Cuente la gaveta (incluya el fondo de {{ formatearColones(pos.caja.fondoInicial) }}):</p>
            <div class="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="rounded-2xl border-2 border-slate-200 p-3">
                <p class="mb-1 text-sm font-extrabold text-slate-700">Billetes</p>
                <div v-for="v in BILLETES" :key="v" class="mb-2 flex items-center gap-2">
                  <span class="w-28 text-base font-bold text-slate-800">₡{{ v.toLocaleString('es-CR') }}</span>
                  <span class="text-slate-500">×</span>
                  <input v-model="denom[v]" type="number" min="0" step="1" inputmode="numeric" class="w-20 rounded-lg border-2 border-slate-300 px-2 py-1.5 text-right text-base font-bold outline-none focus:border-blue-500" :aria-label="`Cantidad de billetes de ₡${v}`" />
                  <span class="ml-auto tabular-nums text-base text-slate-600">{{ formatearColones(v * (Number(denom[v]) || 0)) }}</span>
                </div>
              </div>
              <div class="rounded-2xl border-2 border-slate-200 p-3">
                <p class="mb-1 text-sm font-extrabold text-slate-700">Monedas</p>
                <div v-for="v in MONEDAS" :key="v" class="mb-2 flex items-center gap-2">
                  <span class="w-28 text-base font-bold text-slate-800">₡{{ v.toLocaleString('es-CR') }}</span>
                  <span class="text-slate-500">×</span>
                  <input v-model="denom[v]" type="number" min="0" step="1" inputmode="numeric" class="w-20 rounded-lg border-2 border-slate-300 px-2 py-1.5 text-right text-base font-bold outline-none focus:border-blue-500" :aria-label="`Cantidad de monedas de ₡${v}`" />
                  <span class="ml-auto tabular-nums text-base text-slate-600">{{ formatearColones(v * (Number(denom[v]) || 0)) }}</span>
                </div>
              </div>
            </div>
            <div class="mt-4 rounded-2xl border-2 border-slate-300 bg-white p-4">
              <p class="text-base font-extrabold text-slate-700">Otros medios del día</p>
              <p class="mb-2 text-sm text-slate-500">Escriba lo que dice el voucher del datáfono y los SINPE / transferencias recibidos. No van en la gaveta.</p>
              <div v-for="m in OTROS_MEDIOS" :key="m" class="mb-2 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
                <span class="text-base font-bold text-slate-800">{{ ETIQUETA[m] }}</span>
                <input v-model="otrosMedios[m]" type="number" min="0" step="0.01" inputmode="decimal" class="w-28 rounded-lg border-2 border-slate-300 px-2 py-1.5 text-right text-base font-bold outline-none focus:border-blue-500" :aria-label="`Lo que suma ${ETIQUETA[m]}`" />
                <span class="col-span-2 text-sm text-slate-600">Sistema: {{ formatearColones(turno.porMedio[m] ?? 0) }}
                  <span v-if="otrosMedios[m] !== ''" class="ml-2 font-bold" :class="Number(otrosMedios[m]) === (turno.porMedio[m] ?? 0) ? 'text-green-700' : 'text-amber-700'">· {{ Number(otrosMedios[m]) === (turno.porMedio[m] ?? 0) ? 'cuadra' : `diferencia ${formatearColones(Math.abs(Number(otrosMedios[m]) - (turno.porMedio[m] ?? 0)))}` }}</span>
                </span>
              </div>
            </div>
            <div class="mt-2 rounded-xl bg-slate-900 px-4 py-3 text-white">
              <p class="flex justify-between text-base"><span>Efectivo (billetes y monedas)</span><span class="tabular-nums">{{ formatearColones(totalConteo) }}</span></p>
              <p v-for="m in cierreVivo.medios" :key="m.medio" class="flex justify-between text-base"><span>{{ ETIQUETA[m.medio] }}</span><span class="tabular-nums">{{ formatearColones(m.contado) }}</span></p>
              <p class="mt-1 flex items-baseline justify-between border-t border-slate-600 pt-1"><span class="text-xl font-bold">TOTAL CONTADO</span><span class="text-2xl font-extrabold tabular-nums">{{ formatearColones(cierreVivo.totalContado) }}</span></p>
            </div>
            <input v-model="notasCaja" type="text" maxlength="300" placeholder="Nota (si algo no cuadra, explíquelo aquí)" class="mt-2 w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-base outline-none focus:border-blue-500" />
            <p v-if="errorCaja" class="mt-2 rounded-xl bg-red-100 px-4 py-3 text-lg font-bold text-red-700">{{ errorCaja }}</p>
            <button type="button" class="mt-3 w-full rounded-xl bg-red-600 py-3 text-lg font-extrabold text-white shadow-sm hover:bg-red-700" @click="hacerCerrarCaja">CERRAR CAJA</button>
          </template>
          <template v-else-if="cierreHecho">
            <div class="rounded-2xl p-5 text-center" :class="cierreTotales.diferencia === 0 ? 'bg-green-100' : 'bg-amber-100'">
              <p class="text-2xl font-extrabold" :class="cierreTotales.diferencia === 0 ? 'text-green-800' : 'text-amber-800'">{{ textoDiferencia(cierreTotales.diferencia) }}</p>
              <p class="mt-1 text-lg text-slate-700">Debía haber {{ formatearColones(cierreTotales.totalEsperado) }} · contó {{ formatearColones(cierreTotales.totalContado) }}</p>
              <div class="mt-3 space-y-1 text-left text-base text-slate-800">
                <p><b>Efectivo:</b> debía {{ formatearColones(cierreTotales.efectivoEsperado) }} · contó {{ formatearColones(cierreTotales.efectivoContado) }} · {{ textoDiferencia(cierreTotales.diferenciaEfectivo) }}</p>
                <template v-if="!cierreTotales.sinMedios">
                  <p v-for="m in cierreTotales.medios" :key="m.medio"><b>{{ ETIQUETA[m.medio] }}:</b> sistema {{ formatearColones(m.sistema) }} · voucher/SINPE {{ formatearColones(m.contado) }} · {{ textoDiferencia(m.diferencia) }}</p>
                </template>
              </div>
              <p v-if="cierreTotales.diferencia !== 0" class="mt-2 text-base font-semibold text-amber-900">La administración verá esta diferencia. Si sabe por qué pasó, avísele.</p>
            </div>
            <button type="button" class="mt-3 w-full rounded-xl border-2 border-slate-800 py-3 text-base font-extrabold text-slate-800 hover:bg-slate-100" @click="imprimirCierre(cierreHecho)">IMPRIMIR CIERRE</button>
            <button type="button" class="mt-2 w-full rounded-xl bg-slate-800 py-3 text-base font-extrabold text-white hover:bg-slate-900" @click="panel = ''; cierreHecho = null">LISTO</button>
          </template>
        </template>

        <template v-else-if="panel === 'turno'">
          <details class="group mb-3 rounded-xl border border-slate-200 px-3 py-2">
            <summary class="flex cursor-pointer list-none items-center justify-between text-sm font-bold text-slate-900 [&::-webkit-details-marker]:hidden">Respaldo de seguridad<span class="ml-2 text-xs text-slate-500 transition group-open:rotate-180">▼</span></summary>
            <p class="mt-1 text-sm text-slate-500">Lo que todavía no se envió al sistema vive solo en esta computadora. <b>No borre los datos del navegador</b>: si lo hace, eso se pierde. Guarde un respaldo (queda en Descargas); si algún día se borran los datos, entre de nuevo con internet, elija la tienda y restaure el respaldo.</p>
            <p class="mt-1 text-sm font-semibold" :class="porEnviarTotal ? 'text-amber-600' : 'text-green-600'">{{ porEnviarTotal ? `Sin enviar al sistema: ${porEnviarTotal} registro(s).` : 'Todo lo hecho ya está en el sistema.' }}</p>
            <div class="mt-2 grid gap-2 sm:grid-cols-2">
              <button type="button" class="flex items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 py-3 text-lg font-bold hover:bg-slate-100" @click="guardarRespaldo"><Download class="size-5" /> Guardar respaldo</button>
              <label class="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 py-3 text-lg font-bold hover:bg-slate-100">Restaurar respaldo<input type="file" accept="application/json,.json" class="hidden" @change="alElegirRespaldo" /></label>
            </div>
            <p v-if="restauradoMsg" class="mt-2 text-sm font-semibold text-slate-700">{{ restauradoMsg }}</p>
          </details>
          <details class="group mb-3 rounded-xl border border-slate-200 px-3 py-2">
            <summary class="flex cursor-pointer list-none items-center justify-between text-sm font-bold text-slate-900 [&::-webkit-details-marker]:hidden">Márgenes del tiquete<span class="ml-2 text-xs text-slate-500 transition group-open:rotate-180">▼</span></summary>
            <p class="mt-1 text-sm text-slate-500">Si al imprimir se corta el nombre de arriba o las primeras letras de los lados, aumente el margen y pruebe de nuevo.</p>
            <div class="mt-2 grid grid-cols-2 gap-3">
              <label class="flex flex-col text-sm font-semibold text-slate-600">Margen de los lados<select v-model.number="margenLado" class="input mt-1"><option v-for="m in MARGENES_LADO" :key="m" :value="m">{{ m }} mm</option></select></label>
              <label class="flex flex-col text-sm font-semibold text-slate-600">Margen de arriba<select v-model.number="margenSup" class="input mt-1"><option v-for="m in MARGENES_SUP" :key="m" :value="m">{{ m }} mm</option></select></label>
            </div>
            <button type="button" class="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 py-3 text-lg font-bold hover:bg-slate-100" @click="imprimirPrueba"><Printer class="size-5" /> Imprimir tiquete de prueba</button>
          </details>
          <div class="mb-4 rounded-2xl border-2 border-slate-200 p-4">
            <p class="text-lg font-extrabold text-slate-900">Informe de ventas (CSV)</p>
            <p class="text-sm text-slate-500">Se arma con lo guardado en esta computadora: funciona sin internet y se abre en Excel.</p>
            <div class="mt-3 grid grid-cols-2 gap-3">
              <label class="flex flex-col text-base font-semibold text-slate-700">Desde<input v-model="informeDesde" type="date" class="input mt-1 !min-h-12" :max="informeHasta || undefined" /></label>
              <label class="flex flex-col text-base font-semibold text-slate-700">Hasta<input v-model="informeHasta" type="date" class="input mt-1 !min-h-12" :min="informeDesde || undefined" /></label>
            </div>
            <p v-if="rangoInvalido" class="mt-2 text-base font-semibold text-red-600">La fecha «Desde» es posterior a «Hasta».</p>
            <div class="mt-3 flex flex-wrap gap-2">
              <button v-for="p in PERIODOS" :key="p[0]" type="button" class="rounded-xl border-2 px-3 py-1.5 text-base font-bold" :class="periodoElegido === p[0] ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 hover:bg-slate-100'" @click="elegirPeriodo(p[0])">{{ p[1] }}</button>
            </div>
            <button type="button" class="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-800 py-3 text-lg font-extrabold text-white hover:bg-slate-900 disabled:bg-slate-300" :disabled="!ventasInforme.length" @click="exportarVentas"><Download class="size-5" /> Descargar informe de ventas ({{ ventasInforme.length }} tiquete(s))</button>
          </div>
          <div class="mb-3 flex flex-wrap items-end gap-2">
            <label class="flex flex-col text-base font-semibold text-slate-700">Día<input v-model="diaVentas" type="date" class="input mt-1 !min-h-12" :max="diaCR(Date.now())" /></label>
            <button type="button" class="min-h-12 rounded-xl border-2 border-slate-300 px-3 text-base font-bold hover:bg-slate-100" @click="diaVentas = diaCR(Date.now())">Hoy</button>
            <button type="button" class="min-h-12 rounded-xl border-2 border-slate-300 px-3 text-base font-bold hover:bg-slate-100" @click="diaVentas = diaCR(Date.now() - 86_400_000)">Ayer</button>
          </div>
          <div class="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <div class="rounded-xl bg-slate-100 p-2"><p class="text-xs font-semibold text-slate-500">Tiquetes</p><p class="text-lg font-extrabold">{{ resumenDia.tiquetes }}</p></div>
            <div class="rounded-xl bg-slate-100 p-2"><p class="text-xs font-semibold text-slate-500">Unidades</p><p class="text-lg font-extrabold">{{ resumenDia.pares }}</p></div>
            <div class="rounded-xl bg-slate-100 p-2"><p class="text-xs font-semibold text-slate-500">Vendido</p><p class="text-lg font-extrabold">{{ formatearColones(resumenDia.monto) }}</p></div>
            <div class="rounded-xl bg-slate-100 p-2"><p class="text-xs font-semibold text-slate-500">Anulados</p><p class="text-lg font-extrabold">{{ resumenDia.anulados }}</p></div>
          </div>
          <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p class="text-base font-extrabold text-slate-900">Lo que se vendió</p>
            <button type="button" class="flex items-center gap-2 rounded-xl border-2 border-slate-300 px-3 py-2 text-sm font-bold hover:bg-slate-100" :disabled="!productosDelDia.length" @click="imprimirListaDia"><Printer class="size-4" /> Imprimir lista del día</button>
          </div>
          <div class="mt-1 overflow-x-auto rounded-xl border border-slate-200">
            <table class="w-full text-base">
              <thead><tr class="border-b border-slate-200 bg-slate-50 text-left text-sm text-slate-600"><th class="px-2 py-1.5">Código</th><th class="px-2 py-1.5">Color</th><th class="px-2 py-1.5 text-right">Cantidad</th><th class="px-2 py-1.5 text-right">Monto</th></tr></thead>
              <tbody>
                <tr v-for="p in productosDelDia" :key="p.codigo + p.color" class="border-b border-slate-100">
                  <td class="px-2 py-1.5 font-semibold">{{ p.codigo }}<span class="block text-xs font-normal text-slate-500">{{ p.nombre }}</span></td>
                  <td class="px-2 py-1.5">{{ p.color }}</td>
                  <td class="px-2 py-1.5 text-right tabular-nums">{{ p.pares }}<span class="block text-xs font-normal text-slate-500">{{ nombreUnidad(p.unidad, p.pares) }}</span></td>
                  <td class="px-2 py-1.5 text-right font-semibold tabular-nums">{{ formatearColones(p.monto) }}</td>
                </tr>
                <tr v-if="!productosDelDia.length"><td colspan="4" class="px-2 py-3 text-slate-500">No hay ventas en este día.</td></tr>
              </tbody>
            </table>
          </div>
          <div class="mt-4 flex items-center justify-between gap-2">
            <p class="text-base font-extrabold text-slate-900">Facturas o recibos</p>
            <button type="button" class="min-h-10 rounded-lg border-2 border-slate-300 px-3 text-sm font-bold text-slate-800 hover:bg-slate-100" @click="mostrarNota = !mostrarNota">Nueva nota de crédito</button>
          </div>
              <div v-if="mostrarNota" class="mt-3 grid gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                <div class="flex items-center justify-between"><p class="font-bold text-slate-700">Nota de crédito (devolución de mercadería)</p><button type="button" class="text-sm font-semibold text-slate-500 underline" @click="mostrarNota = false">Cerrar</button></div>
                <div class="flex gap-2">
                  <input v-model="numeroTiqueteNota" type="text" maxlength="20" placeholder="Número del tiquete (T01-000123)" class="input !min-h-10 text-sm" @keydown.enter.prevent="buscarNota" />
                  <button type="button" class="min-h-10 shrink-0 rounded-lg border-2 border-slate-300 px-3 font-bold hover:bg-slate-100 disabled:opacity-50" :disabled="buscandoNota" @click="buscarNota">{{ buscandoNota ? 'Buscando…' : 'Buscar' }}</button>
                </div>
                <template v-if="tiqueteNota">
                  <p class="text-slate-600">Tiquete {{ tiqueteNota.numeroTexto }} · total {{ formatearColones(tiqueteNota.total) }}</p>
                  <table class="w-full text-sm">
                    <thead><tr class="border-b border-slate-200 text-left text-xs text-slate-500"><th class="py-1">Producto</th><th class="py-1 text-right">Disponible</th><th class="py-1 text-right">Devuelve</th></tr></thead>
                    <tbody>
                      <tr v-for="l in tiqueteNota.lineas" :key="l.varianteId" class="border-b border-slate-100">
                        <td class="py-1">{{ l.codigo }} · {{ l.color }} <span class="text-xs text-slate-500">{{ formatearColones(l.precioUnitario) }} c/u</span></td>
                        <td class="py-1 text-right tabular-nums">{{ l.disponible }}</td>
                        <td class="py-1 text-right"><input v-model.number="devolver[l.varianteId]" type="number" min="0" :max="l.disponible" :disabled="l.disponible <= 0" class="input !w-20 !min-h-9 text-right text-sm" :aria-label="`Cantidad a devolver de ${l.codigo} ${l.color}`" /></td>
                      </tr>
                    </tbody>
                  </table>
                  <p class="font-semibold text-slate-800">Saldo a favor del cliente: {{ formatearColones(totalDevuelto) }} ({{ textoDevueltos }})</p>
                  <input v-model="motivoNota" type="text" maxlength="200" placeholder="Motivo de la devolución (obligatorio)" class="input !min-h-10 text-sm" />
                  <button type="button" class="min-h-10 rounded-lg bg-slate-800 px-3 font-bold text-white hover:bg-slate-900 disabled:bg-slate-300" :disabled="creandoNota || !pos.enLinea || paresDevueltos === 0" @click="crearNota">{{ creandoNota ? 'Creando…' : 'Crear nota de crédito' }}</button>
                </template>
                <div v-if="notaCreada" class="flex flex-wrap items-center gap-2 rounded-lg bg-green-100 px-3 py-2 font-semibold text-green-800"><span>Nota {{ notaCreada.codigo }} por {{ formatearColones(notaCreada.total) }}. Entréguela al cliente: la aplica en su próxima compra.</span><button type="button" class="rounded-lg bg-green-700 px-3 py-1 text-sm font-bold text-white hover:bg-green-800" @click="imprimirNota(notaCreada)">Imprimir nota</button></div>
                <p v-if="errorNota" class="rounded-lg bg-red-100 px-3 py-2 font-semibold text-red-700">{{ errorNota }}</p>
                <p v-if="!pos.enLinea" class="text-xs text-amber-700">Sin internet no se crean notas de crédito.</p>
                <div v-if="notasLista.length || (pos.catalogo?.notasCredito ?? []).length" class="rounded-lg border border-slate-200 p-2">
                <p class="font-bold text-slate-700">Notas de crédito de la tienda</p>
                <ul class="mt-1 divide-y divide-slate-100">
                  <li v-for="n in (notasLista.length ? notasLista : pos.catalogo.notasCredito)" :key="n.codigo" class="flex items-center justify-between gap-2 py-1">
                    <span class="font-mono">{{ n.codigo }}<span v-if="n.numeroTiquete" class="ml-1 text-xs text-slate-500">de {{ n.numeroTiquete }}</span></span>
                    <span class="flex items-center gap-2 tabular-nums">Saldo {{ formatearColones(n.saldo) }}<button v-if="n.lineas" type="button" class="rounded-lg border-2 border-slate-300 px-2 py-0.5 text-xs font-semibold hover:bg-slate-100" @click="imprimirNota(n, true)">Imprimir</button></span>
                  </li>
                </ul>
              </div>
              </div>
          <input v-model="busquedaVentas" type="search" placeholder="Busque por número (T01-000123), código, color o cliente" class="input mt-2 !min-h-11 text-base" />
          <p class="mt-1 text-sm text-slate-500">{{ busquedaVentas.trim() ? `Resultados en todos los días guardados: ${ventasFiltradas.length}` : `Del día escogido: ${ventasFiltradas.length}` }}</p>
          <ul class="divide-y divide-slate-100">
            <li v-for="v in ventasFiltradas" :key="v.id" class="flex items-center justify-between gap-2 py-2.5 text-base">
              <span><span class="font-bold">{{ numeroTexto(v) }}</span> · {{ new Date(v.fecha).toLocaleTimeString('es-CR', { hour: '2-digit', minute: '2-digit', hour12: false }) }} · {{ textoTotales(v.lineas.map((l) => ({ unidad: unidadDe(l.varianteId), cantidad: l.cantidad }))) }}<span v-if="v.anulada" class="ml-2 rounded-full bg-red-100 px-2 text-sm font-semibold text-red-700">anulado</span><span v-if="!v.enviada" class="ml-2 rounded-full bg-amber-100 px-2 text-sm font-semibold text-amber-800">sin enviar</span></span>
              <span class="flex items-center gap-3"><b :class="v.anulada ? 'text-slate-400 line-through' : ''">{{ formatearColones(v.total) }}</b><button v-if="!v.anulada && pos.tienda" type="button" class="rounded-lg border-2 border-slate-300 px-2 py-1 text-sm font-semibold hover:bg-slate-100" @click="abrirNotaDeTiquete(v)">Nota de crédito</button><button type="button" class="flex items-center gap-1 rounded-lg border-2 border-slate-300 px-2 py-1 text-sm font-semibold hover:bg-slate-100" aria-label="Reimprimir" @click="imprimir(v, true)"><Printer class="size-4" /> Reimprimir</button></span>
            </li>
            <li v-if="!ventasFiltradas.length" class="py-3 text-base text-slate-500">{{ busquedaVentas.trim() ? 'Ningún tiquete coincide con la búsqueda.' : 'No hay tiquetes en este día.' }}</li>
          </ul>
        </template>

        <template v-else-if="panel === 'inventario'">
          <EntradaFacturaPanel v-if="!contando && puedeInventario" @imprimir="imprimirComprobanteEntrada" />
          <LibroDiarioPanel v-if="!contando" @imprimir="imprimirLibroDiario" />
          <p v-if="!contando" class="mb-3 rounded-2xl bg-blue-600 p-4 text-lg text-white">Esto es lo que el sistema dice que hay en <b>esta tienda</b>. Si algo no cuadra con lo que ve en el estante, avise a la administración.</p>
          <p v-else class="mb-3 rounded-2xl bg-blue-600 p-4 text-lg text-white"><b>Conteo:</b> cuente lo que hay en el estante y escríbalos. Si la cantidad es distinta a la del sistema, el inventario se <b>sube o se baja</b> y queda anotado con su motivo. Deje en blanco lo que no cuente.</p>
          <input v-model="invTexto" type="search" placeholder="Busque por código, nombre o color" class="input" />
          <label class="mt-2 flex items-center gap-2 text-base font-semibold text-slate-700"><input v-model="invTodo" type="checkbox" class="size-5" /> Mostrar también lo que no tiene existencias</label>
          <div v-if="puedeInventario && !contando" class="mt-2 flex flex-wrap items-end gap-2 rounded-xl border-2 border-slate-200 p-2">
            <label class="flex flex-col text-sm font-semibold text-slate-600">Unidad de venta de lo que se ve ({{ invFilas.length }})
              <select v-model="unidadMasiva" class="input !min-h-10 !w-auto"><option v-for="u in UNIDADES" :key="u.valor" :value="u.valor">{{ u.etiqueta }}</option></select>
            </label>
            <button type="button" class="min-h-10 rounded-xl border-2 border-slate-300 px-3 font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50" :disabled="cambiandoUnidad || !invFilas.length" @click="ponerUnidad(invFilas, unidadMasiva)">{{ cambiandoUnidad ? 'Cambiando…' : 'Poner esa unidad' }}</button>
          </div>
          <p class="mt-2 text-sm text-slate-500">{{ invFilas.length }} producto(s) · {{ invTotales }} en tienda</p>
          <ul class="mt-1 divide-y divide-slate-100">
            <li v-for="v in invFilas" :key="v.varianteId" class="flex items-center justify-between gap-3 py-2.5">
              <span class="min-w-0"><span class="flex items-center gap-2 truncate text-lg font-bold">{{ v.codigo }} · {{ v.color }}<span v-if="v.prueba" class="rounded-full bg-amber-500 px-2 text-xs font-extrabold text-white">PRUEBA</span></span><span class="block truncate text-sm text-slate-500">{{ v.nombre }} · <template v-if="esVendible(v)">{{ formatearColones(v.precio) }}</template><b v-else class="text-amber-600">sin precio de tienda</b></span></span>
              <span v-if="!contando" class="text-right"><span class="block text-2xl font-extrabold" :class="stockDe(v.varianteId) <= 0 ? 'text-red-600' : stockDe(v.varianteId) <= minimoDe(v.varianteId) ? 'text-amber-600' : 'text-slate-900'">{{ stockDe(v.varianteId) }}</span><select v-if="puedeInventario" :value="unidadDe(v.varianteId)" :disabled="cambiandoUnidad" class="mt-0.5 rounded-lg border border-slate-300 bg-white px-1 py-0.5 text-xs text-slate-600" :aria-label="`Unidad de ${v.codigo} ${v.color}`" @change="cambiarUnaUnidad(v, $event)"><option v-for="u in UNIDADES" :key="u.valor" :value="u.valor">{{ u.valor === unidadDe(v.varianteId) ? nombreUnidad(u.valor, stockDe(v.varianteId)) : u.etiqueta }}</option></select><span v-else class="block text-xs text-slate-500">{{ nombreUnidad(unidadDe(v.varianteId), stockDe(v.varianteId)) }}</span><span v-if="minimoDe(v.varianteId)" class="block text-xs text-slate-500">mínimo {{ minimoDe(v.varianteId) }}</span></span>
              <span v-else class="w-36 shrink-0 text-right">
                <span class="block text-sm text-slate-500">El sistema dice <b>{{ stockDe(v.varianteId) }}</b></span>
                <input v-model="conteo[v.varianteId]" type="number" min="0" step="1" inputmode="numeric" placeholder="¿Cuántos hay?" class="input mt-1 !min-h-11 text-right text-xl font-extrabold" :aria-label="`Cantidad de ${v.codigo} ${v.color}`" />
                <span v-if="conteo[v.varianteId] !== undefined && conteo[v.varianteId] !== ''" class="block text-sm font-bold" :class="diferenciaConteo(v) < 0 ? 'text-red-600' : diferenciaConteo(v) > 0 ? 'text-green-600' : 'text-slate-500'">{{ diferenciaConteo(v) < 0 ? `Se restan ${-diferenciaConteo(v)}` : diferenciaConteo(v) > 0 ? `Se suman ${diferenciaConteo(v)}` : 'Igual al sistema' }}</span>
              </span>
            </li>
            <li v-if="!invFilas.length" class="py-4 text-lg text-slate-600">No hay productos con esas condiciones.</li>
          </ul>
          <template v-if="!contando">
            <button v-if="puedeInventario" type="button" class="mt-4 w-full rounded-2xl bg-blue-600 py-4 text-xl font-extrabold text-white hover:bg-blue-700" @click="empezarConteo">CONTAR INVENTARIO</button>
            <button type="button" class="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-800 py-3 text-lg font-extrabold text-white hover:bg-slate-900 disabled:bg-slate-300" :disabled="!invFilas.length" @click="exportarInventario"><Download class="size-5" /> Descargar inventario (CSV)</button>
            <button type="button" class="mt-2 w-full rounded-2xl border-2 border-slate-300 py-3 text-lg font-bold hover:bg-slate-100" @click="descargarCatalogo(true)">Actualizar existencias</button>
            <p v-if="pos.avisoExistencias" class="mt-2 rounded-xl bg-slate-100 px-4 py-2 text-center text-base font-semibold text-slate-800">{{ pos.avisoExistencias }}</p>
          </template>
          <template v-else>
            <input v-model="notaConteo" type="text" maxlength="300" placeholder="Motivo del ajuste (obligatorio): conteo del estante, mercadería dañada…" class="input mt-4" />
            <p v-if="errorConteo" class="mt-2 rounded-xl bg-red-100 px-4 py-3 text-base font-bold text-red-700">{{ errorConteo }}</p>
            <button type="button" class="mt-3 w-full rounded-2xl bg-green-600 py-4 text-xl font-extrabold text-white hover:bg-green-700 disabled:bg-slate-300" :disabled="guardandoConteo || !conteoValido" @click="guardarElConteo">{{ guardandoConteo ? 'Guardando…' : `GUARDAR AJUSTE (${paresSuben ? `+${paresSuben}` : ''}${paresSuben && paresBajan ? ' ' : ''}${paresBajan ? `−${paresBajan}` : ''} pares)` }}</button>
            <button type="button" class="mt-2 w-full rounded-2xl border-2 border-slate-300 py-3 text-lg font-bold hover:bg-slate-100" @click="contando = false">Cancelar el conteo</button>
          </template>
        </template>

        <template v-else-if="panel === 'alertas'">
          <p class="mb-3 rounded-2xl bg-amber-50 p-4 text-lg text-amber-900">Estos productos ya llegaron al mínimo o se agotaron. Haga el pedido a la bodega para que no se queden sin vender.</p>
          <ul class="divide-y divide-slate-100">
            <li v-for="a in alertasLocales" :key="a.varianteId" class="flex items-center justify-between py-3 text-lg"><span class="font-semibold">{{ a.codigo }} · {{ a.color }}</span><span class="font-extrabold" :class="a.stock <= 0 ? 'text-red-600' : 'text-amber-600'">{{ a.stock <= 0 ? 'AGOTADO' : `Quedan ${a.stock}` }}</span></li>
            <li v-if="!alertasLocales.length" class="py-4 text-lg text-green-700">Todo en orden: ningún producto se está acabando.</li>
          </ul>
          <button v-if="alertasLocales.length" type="button" class="mt-4 w-full rounded-2xl bg-blue-600 py-4 text-xl font-extrabold text-white hover:bg-blue-700" @click="panel = ''; pidiendo = true">PEDIR MERCADERÍA</button>
          <button type="button" class="mt-2 w-full rounded-2xl border-2 border-slate-300 py-3 text-lg font-bold hover:bg-slate-100" @click="descargarCatalogo(true)">Actualizar existencias</button>
          <button v-if="!auth.esEncargadoTienda" type="button" class="mt-2 w-full text-sm text-slate-500 underline" @click="cambiar">Cambiar la tienda de esta terminal</button>
        </template>

        <template v-else-if="panel === 'rechazadas'">
          <p class="mb-3 rounded-2xl bg-red-50 p-4 text-lg text-red-900">El sistema no aceptó estas ventas (por ejemplo, porque un producto ya no existe). <b>Avise a la administración.</b> Las ventas siguen guardadas aquí.</p>
          <ul class="divide-y divide-slate-100">
            <li v-for="v in rechazadas" :key="v.id" class="py-3 text-lg"><span class="font-bold">{{ numeroTexto(v) }}</span> · {{ formatearColones(v.total) }}<p class="text-base text-red-600">{{ v.error }}</p></li>
          </ul>
          <button type="button" class="mt-4 w-full rounded-2xl bg-blue-600 py-4 text-xl font-extrabold text-white hover:bg-blue-700" @click="reintentarRechazadas">REINTENTAR ENVÍO</button>
        </template>
      </div>
    </div>

    <PedidoReposicion v-if="pidiendo" @cerrar="pidiendo = false" />

    <footer class="shrink-0 border-t border-slate-200 bg-white/80 px-4 py-2 text-center text-xs text-slate-500 print:hidden">
      Desarrollado por <span class="font-semibold text-slate-700">German Garcia Siles</span> · Versión {{ versionApp }} · {{ compiladoApp }}
    </footer>

    <!-- Tiquete para imprimir: vive fuera de la pantalla y solo se ve al imprimir -->
    <Teleport to="body">
      <div id="ticket-print">
        <template v-if="ventaImpresion">
          <TiquetePos :venta="ventaImpresion" :reimpresion="esReimpresion" :etiqueta="etiquetaImpresion || (dosCopias ? 'COPIA DEL CLIENTE' : '')" />
          <div v-if="dosCopias" class="salto-tiquete"></div>
          <TiquetePos v-if="dosCopias" :venta="ventaImpresion" :reimpresion="esReimpresion" etiqueta="COPIA DEL COMERCIO · adjuntar al voucher del datáfono" />
        </template>
        <NotaCreditoPos v-else-if="notaImpresion" :nota="notaImpresion" :reimpresion="esReimpresion" />
        <CierrePos v-else-if="cierreImpresion" :cierre="cierreImpresion" />
        <ListaDiaPos v-else-if="listaDiaImpresion" :lista="listaDiaImpresion" />
        <LibroDiarioPos v-else-if="libroImpresion" :libro="libroImpresion" />
        <ComprobanteEntradaPos v-else-if="comprobanteImpresion" :datos="comprobanteImpresion" />
      </div>
    </Teleport>
  </div>
</template>
