import { computed, reactive, watch } from 'vue';
import { api, API_URL, ApiError, getToken } from './api.js';
import { CADA_MS as CADA_SONDEO_MS, TIEMPO_MAXIMO_MS, crearMonitorRed } from './monitorRed.js';
import { dbAll, dbDelete, dbGet, dbPut } from './posDb.js';
import { descargarRespaldo, hacerCuantoDesdeRespaldo, restaurarRespaldo } from './respaldo.js';
import { actividadPorEnviar, quitarActividad, registrarActividad } from './actividad.js';
import { formatearColones } from './format.js';
import { unidadValida } from './unidades.js';

// Lógica del punto de venta. Todo lo que el cajero hace se guarda primero en esta computadora (IndexedDB) y se
// envía al servidor cuando hay internet; reenviar nunca duplica porque cada venta lleva su propio id.

export const pos = reactive({
  listo: false,
  error: '',
  tienda: null, // { id, nombre, codigo }
  avisoExistencias: '', // resultado del último «Actualizar existencias» (se ve en la caja)
  catalogo: null, // { variantes, encabezado, generadoEn }
  stockServidor: {}, // varianteId -> { stock, minimo } según el último dato del servidor
  ultimoNumero: 0,
  caja: null, // turno abierto
  ventas: [], // ventas de esta terminal (pendientes y ya enviadas recientes)
  cajas: [],
  ordenes: [], // pedidos de reposición hechos en esta terminal
  ordenesRecientes: [], // pedidos de la tienda según el servidor (con su estado)
  recepciones: [], // mercadería aceptada en la tienda que aún no se envió al servidor
  ajustes: [], // ajustes de inventario (suben o bajan) que aún no se enviaron
  entradas: [], // facturas de compra (entradas de mercadería) que aún no se enviaron o cuya foto falta subir
  borradorEntrada: null, // factura de compra que se está cargando (se guarda sola para poder salir y volver)
  ultimoNumeroOrden: 0,
  enLinea: typeof navigator === 'undefined' ? true : navigator.onLine,
  sincronizando: false,
  ultimoSync: null,
  avisoSync: '',
  trabajoEnCurso: '', // lo que la persona tiene a medias en pantalla (la pantalla de la caja lo actualiza); impide recargar sin perderlo
  avisoPrueba: '', // aviso cuando una caja de prueba termina sola (se apagó el modo de prueba)
  imprimirAuto: true,
  movimientosCaja: [], // gastos (constancia) y depósitos registrados desde esta terminal; solo los depósitos y los gastos anteriores a la 1.49.0 descuentan del efectivo esperado
  dosCopiasTarjeta: true,
});

const DIAS_GUARDAR = 45; // lo ya enviado se conserva para poder sacar el informe de ventas sin internet
const CADA_CATALOGO_MS = 10 * 60_000;
const CADA_SYNC_MS = 30_000;
let temporizadores = [];
let iniciado = false;

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const pad6 = (n) => String(n).padStart(6, '0');
export const numeroTexto = (venta) => `${venta.tiendaCodigo ?? pos.tienda?.codigo ?? 'T'}-${pad6(venta.numero)}`;
const redondear = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

// El total del tiquete se redondea al múltiplo de colones que fija la configuración (1, 5 o 10; por defecto 1): los precios pueden traer
// céntimos (ej. 833,33) y el efectivo no. Se usa lo que la terminal tiene guardado, así funciona sin internet.
export const redondearTotal = (v) => {
  const paso = Number(pos.catalogo?.redondeo) || 1;
  return redondear(Math.round((Number(v) + Number.EPSILON) / paso) * paso);
};

// ---------------------------------------------------------------- Existencias y búsqueda

export const pendientes = computed(() => pos.ventas.filter((v) => !v.enviada && !v.rechazada));
export const rechazadas = computed(() => pos.ventas.filter((v) => v.rechazada));

// Lo que se vendió sin enviar todavía se resta de las existencias del servidor.
const vendidoPendiente = computed(() => {
  const m = {};
  for (const v of pos.ventas) {
    if (v.enviada || v.anulada) continue;
    for (const l of v.lineas) m[l.varianteId] = (m[l.varianteId] ?? 0) + l.cantidad;
  }
  return m;
});

// La mercadería aceptada sin internet ya cuenta en la existencia de la tienda aunque el servidor todavía no lo sepa.
const recibidoPendiente = computed(() => {
  const m = {};
  for (const r of pos.recepciones) {
    if (r.rechazada) continue;
    for (const l of r.lineas) m[l.varianteId] = (m[l.varianteId] ?? 0) + l.cantidadRecibida;
  }
  // Los ajustes de inventario y las facturas de compra hechos en la tienda también cuentan desde que se guardan.
  for (const a of pos.ajustes) {
    if (a.rechazada) continue;
    for (const l of a.lineas) m[l.varianteId] = (m[l.varianteId] ?? 0) + l.cantidad;
  }
  for (const e of pos.entradas) {
    if (e.rechazada || e.enviada) continue;
    for (const l of e.lineas) m[l.varianteId] = (m[l.varianteId] ?? 0) + l.cantidad;
  }
  return m;
});

export const stockDe = (varianteId) => (pos.stockServidor[varianteId]?.stock ?? 0) - (vendidoPendiente.value[varianteId] ?? 0) + (recibidoPendiente.value[varianteId] ?? 0);
export const minimoDe = (varianteId) => pos.stockServidor[varianteId]?.minimo ?? 0;

// Unidad en que se vende cada producto (par, pieza, juego…); sin dato, par.
const unidadesIndice = computed(() => new Map((pos.catalogo?.variantes ?? []).map((v) => [v.varianteId, unidadValida(v.unidad)])));
export const unidadDe = (varianteId) => unidadesIndice.value.get(varianteId) ?? 'par';

// Se vende solo lo que tiene precio de tienda; el resto del catálogo solo se puede pedir a la bodega.
export const esVendible = (v) => v.precio !== null && v.precio !== undefined;
const construirIndice = (variantes) =>
  variantes.map((v) => ({ v, texto: sinTildes(`${v.codigo} ${v.nombre} ${v.color} ${v.codigoBarras ?? ''}`), barras: sinTildes(v.codigoBarras ?? ''), codigo: sinTildes(v.codigo) }));
const indice = computed(() => construirIndice((pos.catalogo?.variantes ?? []).filter(esVendible)));
const indicePedido = computed(() => construirIndice(pos.catalogo?.variantes ?? []));

// paraPedido: busca en todo el catálogo (también lo que la tienda aún no vende); si no, solo en lo vendible.
export function buscar(texto, limite = 24, paraPedido = false) {
  const t = sinTildes(texto).trim();
  if (!t) return [];
  const palabras = t.split(/\s+/);
  return (paraPedido ? indicePedido : indice).value.filter((x) => palabras.every((p) => x.texto.includes(p))).slice(0, limite).map((x) => x.v);
}

// Lo que lee el lector de código de barras: coincidencia exacta con el código de barras (o con "CÓDIGO color" único).
export function buscarExacto(texto) {
  const t = sinTildes(texto).trim();
  if (!t) return null;
  return indice.value.find((x) => x.barras && x.barras === t)?.v ?? null;
}

export const alertasLocales = computed(() =>
  (pos.catalogo?.variantes ?? [])
    .map((v) => ({ ...v, stock: stockDe(v.varianteId), minimo: minimoDe(v.varianteId) }))
    .filter((v) => v.minimo > 0 && v.stock <= v.minimo)
    .sort((a, b) => a.stock - b.stock),
);

// ---------------------------------------------------------------- Inicio

async function cargarLocal() {
  const [tienda, catalogo, stock, ultimo, imprimir, dosCopias, ventas, cajas, ordenes, recientes, ultimaOrden, movimientos] = await Promise.all([
    dbGet('kv', 'tienda'),
    dbGet('kv', 'catalogo'),
    dbGet('kv', 'stockServidor'),
    dbGet('kv', 'ultimoNumero'),
    dbGet('kv', 'imprimirAuto'),
    dbGet('kv', 'dosCopiasTarjeta'),
    dbAll('ventas'),
    dbAll('cajas'),
    dbAll('ordenes'),
    dbGet('kv', 'ordenesRecientes'),
    dbGet('kv', 'ultimoNumeroOrden'),
    dbGet('kv', 'movimientosCaja'),
  ]);
  pos.tienda = tienda ?? null;
  pos.catalogo = catalogo ?? null;
  pos.stockServidor = stock ?? {};
  pos.ultimoNumero = ultimo ?? 0;
  pos.imprimirAuto = imprimir ?? true;
  pos.dosCopiasTarjeta = dosCopias ?? true;
  pos.ventas = ventas.sort((a, b) => a.numero - b.numero);
  pos.cajas = cajas;
  pos.ordenes = ordenes.sort((a, b) => a.numero - b.numero);
  pos.ordenesRecientes = recientes ?? [];
  pos.ultimoNumeroOrden = ultimaOrden ?? 0;
  pos.movimientosCaja = movimientos ?? [];
  pos.recepciones = (await dbGet('kv', 'recepciones')) ?? [];
  pos.ajustes = (await dbGet('kv', 'ajustes')) ?? [];
  pos.entradas = (await dbGet('kv', 'entradas')) ?? [];
  pos.borradorEntrada = (await dbGet('kv', 'borradorEntrada')) ?? null;
  pos.caja = cajaAbiertaDe(pos.tienda?.id);
}

// Cada venta y cada caja recuerdan de qué tienda son (una terminal puede haber trabajado antes con otra).
const tiendaDe = (x) => x.ubicacionId ?? pos.tienda?.id;
function cajaAbiertaDe(ubicacionId) {
  return pos.cajas.find((c) => !c.cerradaEn && tiendaDe(c) === ubicacionId) ?? null;
}

export async function iniciarPos() {
  if (iniciado) return;
  iniciado = true;
  try {
    await cargarLocal();
  } catch (err) {
    pos.error = err instanceof Error ? err.message : 'No se pudo abrir el almacenamiento local.';
  }
  pos.listo = true;
  pos.enLinea = typeof navigator === 'undefined' ? true : navigator.onLine;
  // Pide al navegador que no borre por su cuenta los datos de la caja cuando falte espacio (no impide que alguien los borre a mano).
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* no todos los navegadores lo permiten */
  }
  window.addEventListener('online', alVolverInternet);
  window.addEventListener('offline', alPerderInternet);
  window.addEventListener('pagehide', alCerrarPagina);
  temporizadores = [
    setInterval(() => void sincronizar(), CADA_SYNC_MS),
    setInterval(() => void descargarCatalogo(), CADA_CATALOGO_MS),
    setInterval(() => void bajarVentasDelDia(), 2 * 60_000),
    setInterval(() => void monitorRed.tick(), CADA_SONDEO_MS),
  ];
  monitorRed.arrancar();
  void monitorRed.tick();
  if (pos.tienda) {
    void descargarCatalogo();
    void sincronizar();
    void bajarVentasDelDia();
  }
}

// ---------------------------------------------------------------- Respaldo de seguridad

export const respaldar = async () => {
  const r = await descargarRespaldo(pos.tienda);
  void registrarActividad('respaldo_guardado', `Respaldo guardado: ${r.ventas} venta(s), ${r.cajas} caja(s), ${r.ordenes} pedido(s)`);
  return r;
};
export const desdeUltimoRespaldo = hacerCuantoDesdeRespaldo;

// Vuelve a meter lo guardado en un respaldo (por ejemplo, después de que se borraron los datos del navegador) y lo envía.
export async function restaurar(texto) {
  const nuevos = await restaurarRespaldo(texto);
  const tiendaActual = pos.tienda;
  void registrarActividad('respaldo_restaurado', `Respaldo restaurado: ${nuevos} registro(s) nuevo(s)`);
  await cargarLocal();
  if (!pos.tienda && tiendaActual) pos.tienda = tiendaActual;
  if (pos.tienda) {
    pos.ultimoNumero = Math.max(pos.ultimoNumero, 0, ...pos.ventas.filter((v) => tiendaDe(v) === pos.tienda.id).map((v) => v.numero));
    pos.ultimoNumeroOrden = Math.max(pos.ultimoNumeroOrden, 0, ...pos.ordenes.filter((o) => tiendaDe(o) === pos.tienda.id).map((o) => o.numero));
    pos.caja = cajaAbiertaDe(pos.tienda.id);
  }
  void sincronizar();
  return nuevos;
}

export function detenerPos() {
  monitorRed.detener();
  window.removeEventListener('online', alVolverInternet);
  window.removeEventListener('offline', alPerderInternet);
  window.removeEventListener('pagehide', alCerrarPagina);
  temporizadores.forEach(clearInterval);
  temporizadores = [];
  iniciado = false;
  pos.listo = false;
}

// ---- Vigilancia de la conexión: sondea al servidor cada pocos segundos y anota las caídas, los cuelgues y un resumen por hora (ver monitorRed.js).
async function sondeoConTiempo(url, opciones = {}) {
  const ctl = new AbortController();
  const inicio = performance.now();
  const corte = setTimeout(() => ctl.abort(), TIEMPO_MAXIMO_MS);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ctl.signal, ...opciones });
    return { ok: r.ok, ms: Math.round(performance.now() - inicio) };
  } catch {
    return { ok: false, ms: Math.round(performance.now() - inicio) };
  } finally {
    clearTimeout(corte);
  }
}
const monitorRed = crearMonitorRed({
  sondear: (n) => sondeoConTiempo(`${API_URL}/latido?n=${n}`),
  // Segunda dirección: las pantallas de la propia caja (otro servidor). Si responde y /latido no, el culpable es nuestro servidor, no el internet.
  comprobarInternet: async () => (await sondeoConTiempo(`${import.meta.env.BASE_URL}index.html?r=${Date.now()}`, { method: 'HEAD' })).ok,
  registrar: (tipo, detalle) => void registrarActividad(tipo, detalle),
  fijarEnLinea: (v) => {
    const eraSin = !pos.enLinea;
    pos.enLinea = v;
    if (v && eraSin) void sincronizar().then(() => descargarCatalogo());
  },
  leerLatido: () => {
    try {
      return Number(localStorage.getItem('cb-latido')) || null;
    } catch {
      return null;
    }
  },
  guardarLatido: (t) => {
    try {
      if (t === null) localStorage.removeItem('cb-latido');
      else localStorage.setItem('cb-latido', String(t));
    } catch {
      /* sin almacenamiento no se guarda el latido */
    }
  },
  estaOculta: () => typeof document !== 'undefined' && document.hidden,
});

function alVolverInternet() {
  pos.enLinea = true;
  void sincronizar().then(() => descargarCatalogo());
}
// Al cerrar o recargar la página se guarda el resumen de la hora en curso (lo que alcance a guardarse).
function alCerrarPagina() {
  monitorRed.cerrarHora();
}
function alPerderInternet() {
  pos.enLinea = false;
}

export async function elegirTienda(tienda) {
  pos.tienda = { id: tienda.id, nombre: tienda.nombre, codigo: tienda.codigo };
  pos.catalogo = null;
  pos.stockServidor = {};
  pos.caja = cajaAbiertaDe(tienda.id);
  pos.ultimoNumero = Math.max(0, ...pos.ventas.filter((v) => v.ubicacionId === tienda.id).map((v) => v.numero));
  pos.ultimoNumeroOrden = Math.max(0, ...pos.ordenes.filter((o) => o.ubicacionId === tienda.id).map((o) => o.numero));
  pos.ordenesRecientes = [];
  await dbPut('kv', JSON.parse(JSON.stringify(pos.tienda)), 'tienda');
  await dbDelete('kv', 'catalogo');
  void registrarActividad('tienda_elegida', `Esta computadora quedó asignada a ${tienda.nombre}`);
  await descargarCatalogo();
}

export async function cambiarTienda() {
  if (ajustesPorEnviar.value.length) throw new Error('Hay un conteo de inventario sin enviar. Conéctese a internet y espere a que se envíe antes de cambiar la tienda.');
  if (recepcionesPorEnviar.value.length) throw new Error('Hay mercadería aceptada sin enviar. Conéctese a internet y espere a que se envíe antes de cambiar la tienda.');
  if (pendientes.value.length) throw new Error('Hay ventas sin enviar. Conéctese a internet y espere a que se envíen antes de cambiar la tienda.');
  await registrarActividad('tienda_cambiada', `Se quitó la asignación de ${pos.tienda?.nombre ?? 'la tienda'} en esta computadora`);
  pos.tienda = null;
  pos.catalogo = null;
  pos.stockServidor = {};
  await dbDelete('kv', 'tienda');
  await dbDelete('kv', 'catalogo');
}

export async function descargarCatalogo(manual = false) {
  // Si lo pidió la persona (botón), se le dice qué pasó: en las demás actualizaciones automáticas no se muestra nada.
  const avisar = (texto) => { if (manual) pos.avisoExistencias = texto; };
  if (!pos.tienda) return avisar('Esta terminal no tiene tienda asignada.');
  if (!navigator.onLine) return avisar('Sin internet: las existencias no se pueden actualizar ahora.');
  if (!getToken()) return avisar('Esta terminal necesita iniciar sesión con internet para actualizar las existencias.');
  try {
    // Una caja de prueba (la abrió el administrador del sistema) pide la copia de prueba; las demás cajas piden siempre lo real.
    const c = await api.get(`/pos/catalogo/${pos.tienda.id}${pos.caja?.prueba ? '?prueba=1' : ''}`);
    // Si la caja abierta era de prueba y el modo de prueba ya se apagó, esa caja y lo que se hizo en ella se borraron en el servidor.
    if (pos.caja?.prueba && !c.modoPrueba) {
      await descartarPruebasLocales(pos.catalogo);
      pos.avisoPrueba = 'El modo de prueba terminó: la caja de prueba y todo lo que se hizo en ella se borraron. Abra una caja nueva para vender.';
    }
    pos.catalogo = c;
    const stock = {};
    for (const v of c.variantes) stock[v.varianteId] = { stock: v.stock, minimo: v.minimo };
    pos.stockServidor = stock;
    pos.ultimoNumero = Math.max(pos.ultimoNumero, c.ultimoNumero);
    pos.ultimoNumeroOrden = Math.max(pos.ultimoNumeroOrden, c.ultimoNumeroOrden ?? 0);
    pos.ordenesRecientes = c.ordenesRecientes ?? [];
    pos.enLinea = true;
    avisar(`Existencias actualizadas a las ${new Date().toLocaleTimeString('es-CR', { timeZone: 'America/Costa_Rica', hour: '2-digit', minute: '2-digit', hour12: false })}.`);
    await Promise.all([dbPut('kv', JSON.parse(JSON.stringify(c)), 'catalogo'), dbPut('kv', JSON.parse(JSON.stringify(stock)), 'stockServidor'), dbPut('kv', pos.ultimoNumero, 'ultimoNumero'), dbPut('kv', pos.ultimoNumeroOrden, 'ultimoNumeroOrden'), dbPut('kv', JSON.parse(JSON.stringify(pos.ordenesRecientes)), 'ordenesRecientes')]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 0) pos.enLinea = false;
    else pos.avisoSync = err instanceof ApiError ? err.message : 'No se pudo actualizar el catálogo.';
    avisar(err instanceof ApiError && err.status === 0 ? 'Sin conexión con el servidor: no se pudieron actualizar las existencias.' : `No se pudieron actualizar las existencias: ${err instanceof Error ? err.message : 'error desconocido'}`);
  }
}

// ¿El servidor tiene otro medio de pago (o referencia) que la copia local? Se compara pago por pago, en orden.
const cambioFormaPago = (locales, servidor) =>
  Array.isArray(locales) && Array.isArray(servidor) && locales.length === servidor.length && locales.some((p, i) => p.medio !== servidor[i].medio || (p.referencia ?? '') !== (servidor[i].referencia ?? ''));

// Trae las ventas de hoy de la tienda que se hicieron en otra caja o en otra computadora, para que la lista del día las incluya.
// Solo agrega las que no están aquí; si el servidor ya la anuló y aquí no, la marca como anulada. Nunca borra nada local.
export async function bajarVentasDelDia() {
  if (!pos.tienda || !navigator.onLine || !pos.enLinea || !getToken()) return;
  try {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' });
    const delServidor = await api.get(`/pos/tienda/ventas-dia/${pos.tienda.id}?fecha=${hoy}`);
    const porId = new Map(pos.ventas.map((v) => [v.id, v]));
    for (const sv of delServidor) {
      const local = porId.get(sv.id);
      if (!local) {
        const nueva = { ...sv, enviada: true };
        pos.ventas.push(nueva);
        await dbPut('ventas', JSON.parse(JSON.stringify(nueva)));
      } else if (sv.anulada && !local.anulada) {
        local.anulada = true;
        await dbPut('ventas', JSON.parse(JSON.stringify(local)));
      } else if (local.enviada && cambioFormaPago(local.pagos, sv.pagos)) {
        // La administración corrigió la forma de pago (p. ej. efectivo → tarjeta): el efectivo esperado de esta caja tiene que enterarse.
        local.pagos = sv.pagos.map((p) => ({ ...p }));
        await dbPut('ventas', JSON.parse(JSON.stringify(local)));
      }
    }
    pos.ventas.sort((a, b) => a.numero - b.numero);
  } catch (err) {
    if (err instanceof ApiError && err.status === 0) pos.enLinea = false;
  }
}

// ---- Entradas por factura de compra. Solo suben el inventario de la tienda: no hay asientos, pagos ni cambios al cierre de caja.
export const entradasPorEnviar = computed(() => pos.entradas.filter((e) => !e.enviada && !e.rechazada));
export const entradasRechazadas = computed(() => pos.entradas.filter((e) => e.rechazada));
export const fotosPorSubir = computed(() => pos.entradas.filter((e) => e.enviada && e.foto && !e.fotoSubida));
export const listarEntradas = () => api.get(`/pos/entradas-factura?ubicacionId=${pos.tienda.id}`);
export const fotoDeEntrada = (id) => api.get(`/pos/entradas-factura/${id}/foto`);

// Reduce la foto de la factura (lado mayor 1280 px, JPEG) para que pese unos cientos de KB y se guarde y envíe rápido.
export async function reducirFoto(archivo) {
  const url = await new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result);
    lector.onerror = () => reject(new Error('No se pudo leer la foto.'));
    lector.readAsDataURL(archivo);
  });
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('La foto no es una imagen válida.'));
    i.src = url;
  });
  let lado = 1280;
  for (let intento = 0; intento < 4; intento++) {
    const escala = Math.min(1, lado / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * escala));
    canvas.height = Math.max(1, Math.round(img.height * escala));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    const salida = canvas.toDataURL('image/jpeg', intento < 2 ? 0.65 : 0.5);
    if (salida.length <= 700_000) return salida;
    lado = Math.round(lado * 0.75);
  }
  throw new Error('La foto es demasiado grande: tómela de nuevo más cerca o con menos detalle.');
}

const guardarEntradasLocal = () => dbPut('kv', JSON.parse(JSON.stringify(pos.entradas)), 'entradas');

// lineas: [{ varianteId, cantidad }]. Proveedor, número de factura y monto son obligatorios; la foto es opcional (imagen ya reducida).
// Los precios nuevos se ven en esta caja de una vez (sin esperar a bajar el catálogo); el servidor los guarda para todas.
async function aplicarPreciosLocales(lineas) {
  if (!pos.catalogo || !lineas.some((l) => l.precio1 || l.precio2 || l.precio3)) return;
  for (const l of lineas) {
    const v = pos.catalogo.variantes.find((x) => x.varianteId === l.varianteId);
    if (!v) continue;
    if (l.precio1) v.precio = l.precio1;
    if (l.precio2) v.precio2 = l.precio2;
    if (l.precio3) v.precio3 = l.precio3;
  }
  await dbPut('kv', JSON.parse(JSON.stringify(pos.catalogo)), 'catalogo');
}

// ---- Borrador de la factura de compra: lo que la persona va anotando se guarda solo en esta computadora (también sin internet)
// y se recupera al volver a la pantalla, aunque haya salido a cobrar, recargado o cerrado la sesión. Dura 7 días.
const DIAS_BORRADOR = 7;
const hoyCR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' });
const borradorEntradaVacio = (tiendaId) => ({ tiendaId, abierto: false, form: { proveedor: '', numeroFactura: '', monto: '', fecha: hoyCR(), nota: '', precios: '', iva: 13, totalModo: 'sin' }, lineas: [], foto: '', guardadoEn: Date.now() });
export const hayBorradorEntrada = (b) => !!b && (b.lineas.length > 0 || !!b.foto || ['proveedor', 'numeroFactura', 'monto', 'nota'].some((k) => String(b.form?.[k] ?? '').trim() !== ''));
// El borrador de esta tienda (si no hay, o es de otra tienda o está vencido, uno vacío). Siempre es el mismo objeto reactivo.
export function borradorDeEntrada() {
  const b = pos.borradorEntrada;
  if (!b || b.tiendaId !== pos.tienda?.id || Date.now() - (b.guardadoEn ?? 0) > DIAS_BORRADOR * 86_400_000) pos.borradorEntrada = borradorEntradaVacio(pos.tienda?.id);
  return pos.borradorEntrada;
}
let temporizadorBorrador = null;
watch(
  () => pos.borradorEntrada,
  (b) => {
    clearTimeout(temporizadorBorrador);
    temporizadorBorrador = setTimeout(() => {
      // Sin tocar el borrador mismo (si no, este vigilante se dispararía solo): la hora de guardado va en la copia.
      const guardar = hayBorradorEntrada(b) ? dbPut('kv', { ...JSON.parse(JSON.stringify(b)), guardadoEn: Date.now() }, 'borradorEntrada') : dbDelete('kv', 'borradorEntrada');
      void Promise.resolve(guardar).catch(() => {});
    }, 500);
  },
  { deep: true },
);

// Cuánto puede diferir la suma de (pares × costo) del total de la factura: ₡1, o medio céntimo por par si son muchos (igual que en el servidor).
export const toleranciaTotalFactura = (pares) => Math.max(1, Math.round(Math.max(pares, 0) * 0.005 * 100) / 100);
export const totalFacturaCuadra = (suma, total, pares) => Math.abs(Math.round(suma * 100) / 100 - Math.round(total * 100) / 100) <= toleranciaTotalFactura(pares) + 1e-9;

export async function guardarEntradaFactura({ proveedor, numeroFactura, monto, fecha, nota, lineas, foto }) {
  if (!pos.tienda) throw new Error('Esta terminal no tiene tienda asignada.');
  const prov = String(proveedor ?? '').trim().replace(/\s+/g, ' ');
  const numero = String(numeroFactura ?? '').trim();
  const total = Math.round(Number(monto) * 100) / 100;
  const utiles = (lineas ?? []).filter((l) => Number(l.cantidad) > 0);
  if (prov.length < 2) throw new Error('Escriba el nombre del proveedor.');
  if (!numero) throw new Error('Escriba el número de factura.');
  if (!(total > 0)) throw new Error('Escriba el total de la factura sin IVA.');
  if (!utiles.length) throw new Error('Agregue al menos un producto con sus pares.');
  const clave = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const repetida = pos.entradas.find((e) => !e.rechazada && clave(e.proveedor) === clave(prov) && clave(e.numeroFactura) === clave(numero) && e.ubicacionId === pos.tienda.id);
  if (repetida) throw new Error(`La factura ${numero} de ${prov} ya está registrada.`);
  const porVariante = new Map();
  // Costo por par de la factura, sin IVA: obligatorio en cada producto. Si el producto viene en varias líneas se pondera por pares.
  for (const l of utiles) {
    const costo = Math.round(Number(l.costo) * 100) / 100;
    if (!(costo > 0)) throw new Error('Falta el costo por par de un producto: anótelo sin IVA, como dice la factura.');
    const a = porVariante.get(l.varianteId) ?? { cantidad: 0, valor: 0, conCosto: 0 };
    // Precios nuevos 1, 2 y 3 (solo con el permiso de precios): un vacío significa «no cambiar».
    for (const k of ['precio1', 'precio2', 'precio3']) {
      if (l[k] === '' || l[k] == null) continue;
      const p = Math.round(Number(l[k]) * 100) / 100;
      if (!(p >= 1)) throw new Error('Los precios deben ser mayores que cero (o déjelos como están).');
      a[k] = p;
    }
    const c = Math.round(Number(l.cantidad));
    a.cantidad += c;
    if (costo > 0) {
      a.valor += costo * c;
      a.conCosto += c;
    }
    porVariante.set(l.varianteId, a);
  }
  // La suma de los productos tiene que dar el total de la factura sin IVA (nada más: no se toca la caja ni el dinero).
  const suma = [...porVariante.values()].reduce((t, x) => t + x.valor, 0);
  const paresTotal = [...porVariante.values()].reduce((t, x) => t + x.cantidad, 0);
  if (!totalFacturaCuadra(suma, total, paresTotal)) throw new Error(`La suma de los productos (${formatearColones(suma)}) no coincide con el total de la factura sin IVA (${formatearColones(total)}). Revise los costos o el total.`);
  const e = {
    id: crypto.randomUUID(),
    ubicacionId: pos.tienda.id,
    proveedor: prov,
    numeroFactura: numero,
    monto: total,
    fecha: fecha || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' }),
    nota: String(nota ?? '').trim(),
    lineas: [...porVariante].map(([varianteId, x]) => ({
      varianteId,
      cantidad: x.cantidad,
      ...(x.conCosto > 0 ? { costo: Math.round((x.valor / x.conCosto) * 100) / 100 } : {}),
      ...(x.precio1 ? { precio1: x.precio1 } : {}),
      ...(x.precio2 ? { precio2: x.precio2 } : {}),
      ...(x.precio3 ? { precio3: x.precio3 } : {}),
    })),
    foto: foto || '',
    fotoSubida: false,
    enviada: false,
    rechazada: false,
    error: '',
  };
  pos.entradas = [...pos.entradas, e];
  await aplicarPreciosLocales(e.lineas);
  void registrarActividad('entrada_factura', `Factura ${numero} de ${prov}: +${e.lineas.reduce((s, l) => s + l.cantidad, 0)} pares`);
  await guardarEntradasLocal();
  await sincronizar();
  const rechazada = pos.entradas.find((x) => x.id === e.id && x.rechazada);
  if (rechazada) {
    pos.entradas = pos.entradas.filter((x) => x !== rechazada);
    await guardarEntradasLocal();
    // Si traía precios nuevos, esta caja los mostraba: se vuelve a bajar el catálogo para que quede lo que dice el servidor.
    if (e.lineas.some((l) => l.precio1 || l.precio2 || l.precio3)) await descargarCatalogo();
    throw new Error(rechazada.error);
  }
}

export async function reintentarEntradas() {
  for (const e of pos.entradas) e.rechazada = false;
  await guardarEntradasLocal();
  await sincronizar();
}

// Sube las fotos de las entradas que el servidor ya aceptó. Si falla, se reintenta en el siguiente envío.
async function subirFotosPendientes() {
  for (const e of fotosPorSubir.value) {
    try {
      await api.post(`/pos/entradas-factura/${e.id}/foto`, { foto: e.foto });
      e.fotoSubida = true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) return;
      if (err instanceof ApiError && (err.status === 400 || err.status === 403)) e.fotoSubida = true; // no se va a aceptar nunca: no se reintenta
    }
  }
  pos.entradas = pos.entradas.filter((e) => !(e.enviada && (!e.foto || e.fotoSubida)));
  await guardarEntradasLocal();
}
export const libroDiarioTienda = () => api.get(`/pos/tienda/libro-diario/${pos.tienda.id}`);

export async function guardarImprimirAuto(valor) {
  pos.imprimirAuto = valor;
  await dbPut('kv', valor, 'imprimirAuto');
}

// Con tarjeta se imprimen dos copias de una vez: una para el cliente y otra para adjuntar al voucher del datáfono.
export async function guardarDosCopiasTarjeta(valor) {
  pos.dosCopiasTarjeta = valor;
  await dbPut('kv', valor, 'dosCopiasTarjeta');
}

// ---------------------------------------------------------------- Caja (turno)

// prueba: caja de prueba (solo el administrador del sistema). Esa caja practica con la copia del inventario; las demás siguen en real.
// Con el modo de prueba general encendido, toda caja que se abra queda marcada de prueba (se borra al apagarlo).
export async function abrirCaja(fondoInicial, cajero, prueba = false) {
  if (pos.caja) throw new Error('Ya hay una caja abierta.');
  if (prueba && (!navigator.onLine || !getToken())) throw new Error('La caja de prueba necesita internet para empezar: baja la copia del inventario.');
  const caja = { id: crypto.randomUUID(), ubicacionId: pos.tienda.id, cajeroId: cajero.id, cajero: cajero.nombre, abiertaEn: new Date().toISOString(), fondoInicial: redondear(fondoInicial), aperturaEnviada: false, cierreEnviado: false, prueba: prueba || Boolean(pos.catalogo?.modoPrueba) };
  await dbPut('cajas', caja);
  pos.cajas.push(caja);
  pos.caja = caja;
  if (prueba) {
    // Se sube la apertura primero (así el servidor sabe que es de prueba) y se baja la copia de prueba de la tienda.
    await sincronizar();
    await descargarCatalogo();
    if (!pos.catalogo?.modoPrueba) {
      await descartarPruebasLocales(pos.catalogo);
      throw new Error('No se pudo preparar la caja de prueba. Intente de nuevo.');
    }
    return;
  }
  void registrarActividad('caja_abierta', `Caja abierta con fondo inicial de ${caja.fondoInicial}`);
  void sincronizar();
}

// Quita de esta computadora lo que pertenece a una prueba: la caja de prueba abierta, sus ventas y lo que se hizo con productos de la copia.
async function descartarPruebasLocales(catalogoAnterior) {
  const prueba = new Set((catalogoAnterior?.variantes ?? []).filter((v) => v.prueba).map((v) => v.varianteId));
  const cajasPrueba = new Set(pos.cajas.filter((c) => c.prueba).map((c) => c.id));
  const conPrueba = (x) => (x.lineas ?? []).some((l) => prueba.has(l.varianteId));
  for (const v of pos.ventas.filter((x) => cajasPrueba.has(x.cajaId) || x.esPrueba)) await dbDelete('ventas', v.id);
  for (const c of pos.cajas.filter((x) => cajasPrueba.has(x.id))) await dbDelete('cajas', c.id);
  for (const o of pos.ordenes.filter(conPrueba)) await dbDelete('ordenes', o.id);
  pos.ventas = pos.ventas.filter((x) => !cajasPrueba.has(x.cajaId) && !x.esPrueba);
  pos.cajas = pos.cajas.filter((x) => !cajasPrueba.has(x.id));
  pos.ordenes = pos.ordenes.filter((o) => !conPrueba(o));
  pos.ajustes = pos.ajustes.filter((a) => !conPrueba(a));
  pos.entradas = pos.entradas.filter((e) => !conPrueba(e));
  pos.recepciones = pos.recepciones.filter((r) => !conPrueba(r));
  await Promise.all([dbPut('kv', JSON.parse(JSON.stringify(pos.ajustes)), 'ajustes'), dbPut('kv', JSON.parse(JSON.stringify(pos.entradas)), 'entradas'), dbPut('kv', JSON.parse(JSON.stringify(pos.recepciones)), 'recepciones')]);
  if (pos.caja?.prueba) pos.caja = null;
}

// Termina la caja de prueba de esta terminal: se borra en el servidor con todo lo que generó y aquí también. Necesita internet.
export async function terminarCajaPrueba() {
  const caja = pos.caja;
  if (!caja?.prueba) throw new Error('Esta caja no es de prueba.');
  if (!navigator.onLine || !getToken()) throw new Error('Terminar la caja de prueba necesita internet: se borra en el servidor.');
  await sincronizar();
  await api.post(`/pos/caja-prueba/${caja.id}/terminar`, {});
  const anterior = pos.catalogo;
  await descartarPruebasLocales(anterior);
  pos.caja = null;
  pos.avisoPrueba = '';
  await descargarCatalogo(); // vuelve a lo real
}

// Con el modo de prueba encendido, las ventas de prueba cuentan en cierres e informes (se ven todas). Apagado, no cuentan.
export const cuentaVenta = (v) => !v.esPrueba || Boolean(pos.catalogo?.modoPrueba);

// Efectivo que debería haber en la gaveta: fondo + efectivo de las ventas vigentes del turno − gastos − depósitos del turno.
export function efectivoEsperado(caja = pos.caja) {
  if (!caja) return 0;
  const efectivo = pos.ventas
    .filter((v) => v.cajaId === caja.id && !v.anulada && cuentaVenta(v))
    .reduce((a, v) => a + v.pagos.filter((p) => p.medio === 'efectivo').reduce((s, p) => s + p.monto, 0), 0);
  const { gastos, depositos } = movimientosDeCaja(caja.id);
  return redondear(caja.fondoInicial + efectivo - gastos - depositos);
}

// Totales del cierre: el efectivo se cuenta en la gaveta; tarjeta, SINPE y transferencia se suman del voucher y los SINPE.
// La diferencia total es lo contado menos lo que debía haber, sumando todos los medios.
// Un cierre viejo sin medios contados queda solo con el efectivo.
export function totalesDeCierre({ efectivoEsperado: esperadoEf = 0, efectivoContado: contadoEf = 0, mediosEsperados = {}, mediosContados = null }) {
  const sinMedios = mediosContados === null || mediosContados === undefined;
  const medios = OTROS_MEDIOS.map((medio) => {
    const sistema = redondear(Number(mediosEsperados?.[medio] ?? 0));
    const contado = sinMedios ? sistema : redondear(Number(mediosContados?.[medio] ?? 0));
    return { medio, sistema, contado, diferencia: redondear(contado - sistema) };
  });
  const diferenciaEfectivo = redondear(Number(contadoEf) - Number(esperadoEf));
  const totalEsperado = redondear(Number(esperadoEf) + medios.reduce((a, m) => a + m.sistema, 0));
  const totalContado = redondear(Number(contadoEf) + medios.reduce((a, m) => a + m.contado, 0));
  return { medios, sinMedios, efectivoEsperado: redondear(esperadoEf), efectivoContado: redondear(contadoEf), diferenciaEfectivo, totalEsperado, totalContado, diferencia: redondear(totalContado - totalEsperado) };
}

// Gastos y depósitos registrados en la caja. Los gastos con constancia (1.49.0 en adelante, estado 'constancia') solo se anotan:
// no descuentan del efectivo esperado (decisión de la empresa, 30-nov-2026; revisar en auditoría). Los anteriores (pendiente/aprobado) sí.
export function movimientosDeCaja(cajaId) {
  const del = pos.movimientosCaja.filter((m) => m.cajaId === cajaId);
  return {
    gastos: redondear(del.filter((m) => m.tipo === 'gasto' && m.estado !== 'constancia' && m.estado !== 'rechazado').reduce((a, m) => a + m.monto, 0)),
    depositos: redondear(del.filter((m) => m.tipo === 'deposito').reduce((a, m) => a + m.monto, 0)),
    lista: del,
  };
}

// Notas de crédito desde la caja (necesitan internet para crearlas; las notas con saldo bajan con el catálogo).
export async function buscarTiqueteNota(numero) {
  if (!pos.tienda) throw new Error('Esta terminal no tiene tienda asignada.');
  if (!navigator.onLine || !pos.enLinea) throw new Error('Las notas de crédito se hacen con internet.');
  return api.get(`/pos/notas-credito/tiquete?ubicacionId=${pos.tienda.id}&numero=${encodeURIComponent(numero)}`);
}

export async function crearNotaCredito(tiquete, motivo, lineas) {
  if (!navigator.onLine || !pos.enLinea) throw new Error('Las notas de crédito se hacen con internet.');
  const r = await api.post('/pos/notas-credito', { ubicacionId: pos.tienda.id, numeroTiquete: tiquete.numeroTexto, motivo, lineas });
  if (pos.catalogo) {
    pos.catalogo.notasCredito = [...(pos.catalogo.notasCredito ?? []), { codigo: r.codigo, saldo: r.saldo }];
    await dbPut('kv', JSON.parse(JSON.stringify(pos.catalogo)), 'catalogo');
  }
  void registrarActividad('nota_credito_creada', `Nota de crédito ${r.codigo} por ${formatearColones(r.total)} sobre ${tiquete.numeroTexto}: ${motivo}`);
  return r;
}

// Cambia la unidad de venta (par, pieza, juego…) de productos desde la caja. Necesita internet y el permiso de inventario; vale para todas las
// tiendas. La caja la muestra al instante (sin esperar a bajar el catálogo).
export async function cambiarUnidades(varianteIds, unidad) {
  if (!pos.tienda) throw new Error('Esta terminal no tiene tienda asignada.');
  if (!navigator.onLine || !pos.enLinea) throw new Error('Para cambiar la unidad necesita internet. Espere a que vuelva la conexión.');
  const r = await api.post('/pos/unidades-venta', { ubicacionId: pos.tienda.id, unidad, varianteIds });
  const ids = new Set(varianteIds);
  for (const v of pos.catalogo?.variantes ?? []) if (ids.has(v.varianteId)) v.unidad = unidad;
  if (pos.catalogo) await dbPut('kv', JSON.parse(JSON.stringify(pos.catalogo)), 'catalogo');
  return r;
}

// Crea un producto nuevo desde la caja (al registrar una factura de mercadería que aún no está en el sistema). Necesita internet.
// Queda exclusivo de esta tienda, con su unidad y su precio de venta; las existencias y el costo entran con la misma entrada por factura.
// Se agrega al catálogo de la terminal al instante (con existencia 0) para poder usarlo en la factura; el catálogo completo se refresca solo.
export async function crearProductoCaja(datos) {
  if (!pos.tienda) throw new Error('Esta terminal no tiene tienda asignada.');
  if (!navigator.onLine || !pos.enLinea) throw new Error('Para crear un producto necesita internet. Espere a que vuelva la conexión.');
  const r = await api.post('/pos/productos-nuevos', { ubicacionId: pos.tienda.id, ...datos });
  const nuevo = {
    varianteId: r.varianteId, productoId: r.productoId, codigo: r.codigo, nombre: datos.nombre.trim().replace(/\s+/g, ' '), color: r.color,
    precio: Number(datos.precio), precio2: datos.precio2 ? Number(datos.precio2) : null, precio3: datos.precio3 ? Number(datos.precio3) : null, aplicaPromo: Boolean(datos.precio2), aplicaMayorista: Boolean(datos.precio3), promoMinimo: r.promoMinimo ?? 3, unidad: datos.unidad, codigoBarras: r.codigo,
    descripcion: null, foto: null, prueba: false, exclusivo: true, rebajoMaxPct: 0, piso: 0, stock: 0, minimo: 0, bodega: 0,
  };
  if (pos.catalogo) {
    pos.catalogo.variantes = [...(pos.catalogo.variantes ?? []).filter((v) => v.varianteId !== nuevo.varianteId), nuevo].sort((a, b) => a.codigo.localeCompare(b.codigo) || a.color.localeCompare(b.color));
    pos.stockServidor = { ...pos.stockServidor, [nuevo.varianteId]: { stock: 0, minimo: 0 } };
    await dbPut('kv', JSON.parse(JSON.stringify(pos.catalogo)), 'catalogo');
  }
  return nuevo;
}

// Registra un cliente desde la caja (necesita internet) y lo deja en la lista de la terminal al instante.
export async function registrarClienteCaja(datos) {
  if (!navigator.onLine || !pos.enLinea) throw new Error('Para registrar un cliente necesita internet. Espere a que vuelva la conexión.');
  const c = await api.post('/pos/clientes', datos);
  if (pos.catalogo) {
    pos.catalogo.clientes = [...(pos.catalogo.clientes ?? []), { id: c.id, nombre: c.nombre, cedula: c.cedula, esMayorista: c.esMayorista }].sort((a, b) => a.nombre.localeCompare(b.nombre));
    await dbPut('kv', JSON.parse(JSON.stringify(pos.catalogo)), 'catalogo');
  }
  return c;
}

// Registra un proveedor desde la caja (solo de esta tienda). Necesita internet.
export async function registrarProveedorCaja(datos) {
  if (!navigator.onLine || !pos.enLinea) throw new Error('Para registrar un proveedor necesita internet. Espere a que vuelva la conexión.');
  const p = await api.post('/pos/proveedores', { ubicacionId: pos.tienda.id, ...datos });
  if (pos.catalogo) {
    pos.catalogo.proveedores = [...(pos.catalogo.proveedores ?? []), { id: p.id, nombre: p.nombre, cedula: p.cedula, condicionesPago: p.condicionesPago }].sort((a, b) => a.nombre.localeCompare(b.nombre));
    await dbPut('kv', JSON.parse(JSON.stringify(pos.catalogo)), 'catalogo');
  }
  return p;
}

// Registra un gasto o un depósito en el servidor (necesita internet) y lo recuerda en la terminal para el cierre.
export async function registrarMovimiento(tipo, datos) {
  if (!pos.caja) throw new Error('Abra la caja antes de registrar un gasto o un depósito.');
  if (!navigator.onLine || !pos.enLinea) throw new Error('Gastos y depósitos se registran con internet. Espere a que vuelva la conexión.');
  const ruta = tipo === 'gasto' ? '/pos/tienda/gastos' : '/pos/tienda/depositos';
  // Solo viaja lo que pide el servidor; los datos que solo sirven en la terminal (nombre del banco) se quedan aquí.
  const { bancoNombre, ...envio } = datos;
  const r = await api.post(ruta, { ubicacionId: pos.tienda.id, ...envio });
  const movimiento = { id: r.id, tipo, cajaId: pos.caja.id, monto: Number(r.monto), descripcion: datos.descripcion ?? '', categoria: r.categoria ?? null, banco: bancoNombre ?? null, referencia: datos.referencia ?? null, estado: r.estado ?? 'aprobado', proveedor: r.proveedor ?? null, numeroFactura: r.numeroFactura ?? null, registrado: r.creadoEn ?? new Date().toISOString() };
  pos.movimientosCaja = [...pos.movimientosCaja, movimiento];
  await dbPut('kv', JSON.parse(JSON.stringify(pos.movimientosCaja)), 'movimientosCaja');
  const detalleGasto = movimiento.proveedor ? ` · ${movimiento.proveedor} · factura ${movimiento.numeroFactura ?? '—'}` : '';
  void registrarActividad(`${tipo}_registrado`, `${tipo === 'gasto' ? 'Gasto' : 'Depósito'} de ${formatearColones(movimiento.monto)}${movimiento.descripcion ? `: ${movimiento.descripcion}` : ''}${tipo === 'gasto' ? `${detalleGasto} (solo constancia, no afecta el cierre)` : ''}`);
  return movimiento;
}

// Billetes y monedas de colones, en el orden en que se cuentan.
export const BILLETES = [50000, 20000, 10000, 5000, 2000, 1000];
export const MONEDAS = [500, 100, 50, 25, 10, 5];

// Medios que no son efectivo: se cuentan del voucher del datáfono y de los SINPE/transferencias recibidos.
export const OTROS_MEDIOS = ['tarjeta', 'sinpe', 'transferencia'];

// desglose: { valor: cantidad } de billetes y monedas. El efectivo contado es la suma del conteo.
// otros: { tarjeta, sinpe, transferencia } lo que dicen el voucher y los SINPE (lo que se cuente de cada medio).
export async function cerrarCaja(desglose, notas, otros = {}) {
  if (!pos.caja) throw new Error('No hay una caja abierta.');
  const limpio = Object.fromEntries(Object.entries(desglose).map(([v, n]) => [v, Math.max(0, Math.round(Number(n) || 0))]).filter(([, n]) => n > 0));
  const efectivoContado = redondear(Object.entries(limpio).reduce((a, [v, n]) => a + Number(v) * n, 0));
  const mediosContados = Object.fromEntries(OTROS_MEDIOS.filter((m) => otros[m] !== undefined && otros[m] !== '').map((m) => [m, redondear(Number(otros[m]) || 0)]));
  const mediosEsperados = Object.fromEntries(OTROS_MEDIOS.map((m) => [m, resumenTurno(pos.caja).porMedio[m] ?? 0]));
  const caja = { ...pos.caja, cerradaEn: new Date().toISOString(), efectivoContado, desgloseContado: limpio, mediosContados, mediosEsperados, efectivoEsperado: efectivoEsperado(), notas: notas?.trim() || undefined, cierreEnviado: false };
  caja.diferencia = redondear(caja.efectivoContado - caja.efectivoEsperado);
  await dbPut('cajas', caja);
  pos.cajas = pos.cajas.map((c) => (c.id === caja.id ? caja : c));
  pos.caja = null;
  void registrarActividad('caja_cerrada', `Caja cerrada: esperado ${caja.efectivoEsperado}, contado ${caja.efectivoContado}, diferencia ${caja.diferencia}${caja.notas ? ` — ${caja.notas}` : ''}`);
  void sincronizar();
  return caja;
}

export function resumenTurno(caja = pos.caja) {
  const ventas = pos.ventas.filter((v) => caja && v.cajaId === caja.id && !v.anulada && cuentaVenta(v));
  const porMedio = {};
  for (const v of ventas) for (const p of v.pagos) porMedio[p.medio] = redondear((porMedio[p.medio] ?? 0) + p.monto);
  const mov = caja ? movimientosDeCaja(caja.id) : { gastos: 0, depositos: 0 };
  return { ventas: ventas.length, total: redondear(ventas.reduce((a, v) => a + v.total, 0)), porMedio, gastos: mov.gastos, depositos: mov.depositos };
}

// ---------------------------------------------------------------- Cobrar

// carrito: [{ varianteId, codigo, nombre, color, precio, cantidad }]; pagos: [{ medio, monto, referencia?, recibido? }]
export async function cobrar(carrito, pagos, cajero, cliente = null) {
  if (!pos.tienda) throw new Error('Esta terminal no tiene tienda asignada.');
  if (!pos.caja) throw new Error('Abra la caja antes de vender.');
  if (!carrito.length) throw new Error('El tiquete está vacío.');
  const notasUsadas = pagos.filter((p) => p.medio === 'nota_credito');
  for (const p of notasUsadas) {
    const codigo = String(p.referencia ?? '').trim().toUpperCase();
    if (!codigo) throw new Error('Escriba el código de la nota de crédito (por ejemplo NC-T01-000001).');
    const nota = (pos.catalogo?.notasCredito ?? []).find((n) => n.codigo === codigo);
    if (nota && Number(nota.saldo) + 0.001 < Number(p.monto)) throw new Error(`La nota ${codigo} tiene saldo de ${formatearColones(nota.saldo)}: no alcanza para ${formatearColones(p.monto)}.`);
  }
  const esPrueba = carrito.every((l) => l.prueba);
  if (!esPrueba && carrito.some((l) => l.prueba)) throw new Error('No se pueden mezclar productos de prueba con productos reales en el mismo tiquete.');
  const lineas = carrito.map((l) => ({ varianteId: l.varianteId, codigo: l.codigo, nombre: l.nombre, color: l.color, cantidad: l.cantidad, precioUnitario: l.precio, descuento: 0, subtotal: redondear(l.precio * l.cantidad), lista: l.lista ?? 'detalle' }));
  const subtotal = redondear(lineas.reduce((a, l) => a + l.subtotal, 0));
  const total = redondearTotal(subtotal);
  const pagado = redondear(pagos.reduce((a, p) => a + p.monto, 0));
  if (Math.abs(pagado - total) > 0.001) throw new Error('Los pagos no suman el total.');
  const numero = pos.ultimoNumero + 1;
  const venta = {
    id: crypto.randomUUID(),
    numero,
    ubicacionId: pos.tienda.id,
    tiendaCodigo: pos.tienda.codigo,
    fecha: new Date().toISOString(),
    cajaId: pos.caja.id,
    cajeroId: cajero.id,
    cajero: cajero.nombre,
    clienteId: cliente?.id ?? null,
    clienteNombre: cliente?.nombre ?? null,
    clienteCedula: cliente?.cedula ?? null,
    sinConexion: !navigator.onLine || !pos.enLinea,
    esPrueba,
    lineas,
    pagos: pagos.map((p) => ({ medio: p.medio, monto: redondear(p.monto), referencia: p.referencia?.trim() || undefined, recibido: p.medio === 'efectivo' && p.recibido !== undefined ? redondear(p.recibido) : undefined })),
    subtotal,
    redondeo: redondear(total - subtotal),
    total,
    enviada: false,
  };
  pos.ultimoNumero = numero;
  for (const p of notasUsadas) {
    const codigo = String(p.referencia ?? '').trim().toUpperCase();
    const nota = (pos.catalogo?.notasCredito ?? []).find((n) => n.codigo === codigo);
    if (nota) nota.saldo = redondear(Math.max(0, Number(nota.saldo) - Number(p.monto)));
  }
  if (notasUsadas.length && pos.catalogo) await dbPut('kv', JSON.parse(JSON.stringify(pos.catalogo)), 'catalogo');
  await Promise.all([dbPut('ventas', JSON.parse(JSON.stringify(venta))), dbPut('kv', numero, 'ultimoNumero')]);
  pos.ventas.push(venta);
  void sincronizar();
  return venta;
}

// ---------------------------------------------------------------- Pedidos de reposición

// Cuántos pares conviene pedir: llegar al doble del mínimo (o a una docena si no hay mínimo), en docenas completas.
export function sugeridaPara(stock, minimo) {
  const objetivo = Math.max(minimo * 2, 12);
  const falta = Math.max(objetivo - Math.max(stock, 0), 1);
  return Math.ceil(falta / 12) * 12;
}

// Productos agotados o en su mínimo (existencia actual de la tienda, ya descontando lo vendido sin enviar).
export const sugerenciasPedido = computed(() =>
  (pos.catalogo?.variantes ?? [])
    .filter(esVendible)
    .map((v) => {
      const stock = stockDe(v.varianteId);
      const minimo = minimoDe(v.varianteId);
      return { ...v, stock, minimo, sugerida: sugeridaPara(stock, minimo), agotado: stock <= 0 };
    })
    .filter((v) => v.stock <= 0 || (v.minimo > 0 && v.stock <= v.minimo))
    .sort((a, b) => Number(b.agotado) - Number(a.agotado) || a.stock - b.stock || a.codigo.localeCompare(b.codigo)),
);

// lineas: [{ varianteId, codigo, nombre, color, cantidad, stockTienda, minimo, sugerida }]
export async function crearOrden(lineas, { urgente, notas }, usuario) {
  if (!pos.tienda) throw new Error('Esta terminal no tiene tienda asignada.');
  if (!lineas.length) throw new Error('Agregue al menos un producto al pedido.');
  const numero = pos.ultimoNumeroOrden + 1;
  const orden = {
    id: crypto.randomUUID(),
    numero,
    ubicacionId: pos.tienda.id,
    tiendaCodigo: pos.tienda.codigo,
    fecha: new Date().toISOString(),
    solicitanteId: usuario.id,
    solicitante: usuario.nombre,
    urgente: Boolean(urgente),
    notas: notas?.trim() || undefined,
    sinConexion: !navigator.onLine || !pos.enLinea,
    lineas: lineas.map((l) => ({ varianteId: l.varianteId, codigo: l.codigo, nombre: l.nombre, color: l.color, cantidad: l.cantidad, stockTienda: l.stockTienda, minimo: l.minimo, sugerida: l.sugerida })),
    enviada: false,
  };
  pos.ultimoNumeroOrden = numero;
  await Promise.all([dbPut('ordenes', JSON.parse(JSON.stringify(orden))), dbPut('kv', numero, 'ultimoNumeroOrden')]);
  pos.ordenes.push(orden);
  void registrarActividad('pedido_enviado', `Pedido de mercadería OR-${pos.tienda.codigo}-${String(numero).padStart(4, '0')}: ${orden.lineas.reduce((a, l) => a + l.cantidad, 0)} pares en ${orden.lineas.length} producto(s)${orden.urgente ? ' (urgente)' : ''}`);
  void sincronizar();
  return orden;
}

// La tienda verifica lo que llegó contra lo que dice la orden y lo acepta. Se guarda en esta computadora y la existencia sube
// de una vez; el servidor mueve el inventario y la contabilidad cuando hay internet.
export const recepcionPendiente = (ordenId) => pos.recepciones.find((r) => r.ordenId === ordenId && !r.rechazada);
export const recepcionesPorEnviar = computed(() => pos.recepciones.filter((r) => !r.rechazada));
export const recepcionesRechazadas = computed(() => pos.recepciones.filter((r) => r.rechazada));

export async function recibirOrdenTienda(ordenId, lineas, nota) {
  if (!pos.tienda) throw new Error('Esta terminal no tiene tienda asignada.');
  if (recepcionPendiente(ordenId)) throw new Error('Esa mercadería ya se aceptó y está por enviarse.');
  const r = { ordenId, ubicacionId: pos.tienda.id, fecha: new Date().toISOString(), lineas: lineas.map((l) => ({ varianteId: l.varianteId, cantidadRecibida: l.cantidadRecibida })), nota: nota?.trim() || undefined, rechazada: false, error: '' };
  pos.recepciones = [...pos.recepciones.filter((x) => x.ordenId !== ordenId), r];
  const pedida = pos.ordenesRecientes.find((o) => o.id === ordenId);
  const dif = pedida ? pedida.lineas.filter((l) => (l.aprobada ?? 0) > 0 && (r.lineas.find((x) => x.varianteId === l.varianteId)?.cantidadRecibida ?? 0) !== l.aprobada) : [];
  void registrarActividad('recepcion_aceptada', `Mercadería aceptada${pedida ? ` del pedido OR-${pos.tienda.codigo}-${String(pedida.numero).padStart(4, '0')}` : ''}: ${r.lineas.reduce((a, l) => a + l.cantidadRecibida, 0)} pares${dif.length ? ` (con diferencias en ${dif.length} producto(s))` : ''}${r.nota ? ` — ${r.nota}` : ''}`);
  await dbPut('kv', JSON.parse(JSON.stringify(pos.recepciones)), 'recepciones');
  await sincronizar();
  // Con internet el servidor responde enseguida: si no la aceptó, se le dice a la persona por qué y no queda atascada.
  const rechazada = pos.recepciones.find((x) => x.ordenId === ordenId && x.rechazada);
  if (rechazada) {
    pos.recepciones = pos.recepciones.filter((x) => x !== rechazada);
    await dbPut('kv', JSON.parse(JSON.stringify(pos.recepciones)), 'recepciones');
    throw new Error(rechazada.error);
  }
}

// Ajuste de inventario (conteo): sube o baja la existencia, siempre con motivo. Solo lo puede hacer quien tiene el permiso de inventario.
// lineas: [{ varianteId, cantidad }] con cantidad = pares que se suman (positivo) o se restan (negativo). Se guarda aquí, la existencia
// cambia de una vez y se envía cuando hay internet.
export const ajustesPorEnviar = computed(() => pos.ajustes.filter((a) => !a.rechazada));
export const ajustesRechazados = computed(() => pos.ajustes.filter((a) => a.rechazada));

export async function guardarConteo(lineas, nota) {
  if (!pos.tienda) throw new Error('Esta terminal no tiene tienda asignada.');
  const utiles = lineas.filter((l) => Math.round(Number(l.cantidad)) !== 0);
  if (!utiles.length) throw new Error('No hay nada que cambiar: escriba una cantidad distinta a la que dice el sistema.');
  if (String(nota ?? '').trim().length < 3) throw new Error('Anote el motivo del ajuste (por ejemplo: «conteo del estante» o «mercadería dañada»).');
  const a = { id: crypto.randomUUID(), ubicacionId: pos.tienda.id, fecha: new Date().toISOString(), lineas: utiles.map((l) => ({ varianteId: l.varianteId, cantidad: Math.round(Number(l.cantidad)) })), nota: String(nota).trim(), rechazada: false, error: '' };
  pos.ajustes = [...pos.ajustes, a];
  const suma = a.lineas.filter((l) => l.cantidad > 0).reduce((s, l) => s + l.cantidad, 0);
  const resta = a.lineas.filter((l) => l.cantidad < 0).reduce((s, l) => s - l.cantidad, 0);
  void registrarActividad('conteo_inventario', `Ajuste de inventario: ${suma ? `+${suma}` : ''}${suma && resta ? ' ' : ''}${resta ? `−${resta}` : ''} pares en ${a.lineas.length} producto(s) — ${a.nota}`);
  await dbPut('kv', JSON.parse(JSON.stringify(pos.ajustes)), 'ajustes');
  await sincronizar();
  const rechazado = pos.ajustes.find((x) => x.id === a.id && x.rechazada);
  if (rechazado) {
    pos.ajustes = pos.ajustes.filter((x) => x !== rechazado);
    await dbPut('kv', JSON.parse(JSON.stringify(pos.ajustes)), 'ajustes');
    throw new Error(rechazado.error);
  }
}

export async function reintentarAjustes() {
  for (const a of pos.ajustes) a.rechazada = false;
  await dbPut('kv', JSON.parse(JSON.stringify(pos.ajustes)), 'ajustes');
  await sincronizar();
}

export async function reintentarRecepciones() {
  for (const r of pos.recepciones) r.rechazada = false;
  await dbPut('kv', JSON.parse(JSON.stringify(pos.recepciones)), 'recepciones');
  await sincronizar();
}

export const ordenesPendientes = computed(() => pos.ordenes.filter((o) => !o.enviada && !o.rechazada));
export const numeroOrdenTexto = (o) => `OR-${o.tiendaCodigo ?? pos.tienda?.codigo ?? 'T'}-${String(o.numero).padStart(4, '0')}`;

// ---------------------------------------------------------------- Sincronizar

function ventaParaServidor(v) {
  return {
    id: v.id,
    numero: v.numero,
    fecha: v.fecha,
    cajaId: v.cajaId,
    cajeroId: v.cajeroId,
    sinConexion: v.sinConexion,
    clienteId: v.clienteId ?? undefined,
    lineas: v.lineas.map((l) => ({ varianteId: l.varianteId, cantidad: l.cantidad, precioUnitario: l.precioUnitario, descuento: l.descuento || undefined, lista: l.lista ?? 'detalle' })),
    pagos: v.pagos.map((p) => ({ medio: p.medio, monto: p.monto, referencia: p.referencia, recibido: p.recibido })),
  };
}

function cajaParaServidor(c) {
  return { id: c.id, cajeroId: c.cajeroId, abiertaEn: c.abiertaEn, fondoInicial: c.fondoInicial, cerradaEn: c.cerradaEn, efectivoContado: c.efectivoContado, desgloseContado: c.desgloseContado, mediosContados: c.mediosContados, notas: c.notas, prueba: c.prueba || undefined };
}

export async function reintentarRechazadas() {
  for (const v of pos.ventas.filter((x) => x.rechazada)) {
    v.rechazada = false;
    v.error = '';
    await dbPut('ventas', JSON.parse(JSON.stringify(v)));
  }
  await sincronizar();
}

export async function sincronizar() {
  if (!pos.tienda || pos.sincronizando || !navigator.onLine || !getToken()) return;
  const ventas = pos.ventas.filter((v) => !v.enviada && !v.rechazada);
  const cajas = pos.cajas.filter((c) => !c.aperturaEnviada || (c.cerradaEn && !c.cierreEnviado));
  const ordenes = pos.ordenes.filter((o) => !o.enviada && !o.rechazada);
  const recepciones = pos.recepciones.filter((r) => !r.rechazada);
  const ajustes = pos.ajustes.filter((a) => !a.rechazada);
  const entradas = entradasPorEnviar.value;
  const actividad = await actividadPorEnviar();
  if (!ventas.length && !cajas.length && !ordenes.length && !recepciones.length && !ajustes.length && !entradas.length && !fotosPorSubir.value.length && !actividad.length) return;
  pos.sincronizando = true;
  try {
    // Se envía por tienda: lo pendiente de otra tienda (si la terminal cambió de tienda) viaja a la suya.
    const tiendas = new Set([...ventas, ...cajas, ...ordenes, ...recepciones, ...ajustes, ...entradas, ...actividad].map(tiendaDe));
    for (const ubicacionId of tiendas) {
      const r = await api.post('/pos/sincronizar', {
        ubicacionId,
        ventas: ventas.filter((v) => tiendaDe(v) === ubicacionId).map(ventaParaServidor),
        cajas: cajas.filter((c) => tiendaDe(c) === ubicacionId).map(cajaParaServidor),
        ordenes: ordenes.filter((o) => tiendaDe(o) === ubicacionId).map(ordenParaServidor),
        recepciones: recepciones.filter((x) => tiendaDe(x) === ubicacionId).map((x) => ({ ordenId: x.ordenId, lineas: x.lineas, nota: x.nota })),
        ajustes: ajustes.filter((x) => tiendaDe(x) === ubicacionId).map((x) => ({ id: x.id, documento: x.documento || undefined, nota: x.nota, lineas: x.lineas })),
        entradas: entradas.filter((x) => tiendaDe(x) === ubicacionId).map((x) => ({ id: x.id, proveedor: x.proveedor, numeroFactura: x.numeroFactura, fecha: x.fecha, monto: x.monto, nota: x.nota || undefined, lineas: x.lineas })),
        actividad: actividad.filter((x) => tiendaDe(x) === ubicacionId).map(({ ubicacionId: _u, ...e }) => e),
      });
      await quitarActividad(actividad.filter((x) => tiendaDe(x) === ubicacionId).map((x) => x.id));
      await aplicarResultado(r, ubicacionId, cajas.filter((c) => tiendaDe(c) === ubicacionId));
    }
    await subirFotosPendientes();
    pos.avisoSync = '';
    pos.enLinea = true;
    await depurar();
  } catch (err) {
    if (err instanceof ApiError && err.status === 0) pos.enLinea = false;
    else pos.avisoSync = err instanceof ApiError ? err.message : 'No se pudieron enviar las ventas.';
  } finally {
    pos.sincronizando = false;
  }
}

function ordenParaServidor(o) {
  return { id: o.id, numero: o.numero, fecha: o.fecha, urgente: o.urgente, notas: o.notas, sinConexion: o.sinConexion, lineas: o.lineas.map((l) => ({ varianteId: l.varianteId, cantidad: l.cantidad, stockTienda: l.stockTienda, minimo: l.minimo, sugerida: l.sugerida })) };
}

async function aplicarResultado(r, ubicacionId, cajasEnviadas) {
  for (const res of r.recepciones ?? []) {
    const x = pos.recepciones.find((q) => q.ordenId === res.ordenId);
    if (!x) continue;
    if (res.estado === 'error') {
      x.rechazada = true;
      x.error = res.mensaje ?? 'El servidor no aceptó la recepción.';
    } else {
      pos.recepciones = pos.recepciones.filter((q) => q !== x);
    }
  }
  if (r.recepciones?.length) await dbPut('kv', JSON.parse(JSON.stringify(pos.recepciones)), 'recepciones');
  for (const res of r.ajustes ?? []) {
    const x = pos.ajustes.find((q) => q.id === res.id);
    if (!x) continue;
    if (res.estado === 'error') {
      x.rechazada = true;
      x.error = res.mensaje ?? 'El servidor no aceptó el conteo.';
    } else {
      pos.ajustes = pos.ajustes.filter((q) => q !== x);
    }
  }
  if (r.ajustes?.length) await dbPut('kv', JSON.parse(JSON.stringify(pos.ajustes)), 'ajustes');
  for (const res of r.entradas ?? []) {
    const x = pos.entradas.find((q) => q.id === res.id);
    if (!x) continue;
    if (res.estado === 'error') {
      x.rechazada = true;
      x.error = res.mensaje ?? 'El servidor no aceptó la factura.';
    } else {
      x.enviada = true;
    }
  }
  if (r.entradas?.length) await guardarEntradasLocal();
  for (const res of r.ordenes ?? []) {
    const o = pos.ordenes.find((x) => x.id === res.id);
    if (!o) continue;
    if (res.estado === 'error') {
      o.rechazada = true;
      o.error = res.mensaje ?? 'El servidor rechazó el pedido.';
    } else {
      o.enviada = true;
      o.rechazada = false;
      o.error = '';
      if (res.numero) o.numero = res.numero;
    }
    await dbPut('ordenes', JSON.parse(JSON.stringify(o)));
  }
  for (const res of r.ventas) {
    const v = pos.ventas.find((x) => x.id === res.id);
    if (!v) continue;
    if (res.estado === 'error') {
      v.rechazada = true;
      v.error = res.mensaje ?? 'El servidor rechazó la venta.';
    } else {
      v.enviada = true;
      v.rechazada = false;
      v.error = '';
      if (res.numero) v.numero = res.numero;
    }
    await dbPut('ventas', JSON.parse(JSON.stringify(v)));
  }
  for (const c of cajasEnviadas) {
    if (r.cajas.some((x) => x.id === c.id && x.estado === 'error')) continue;
    const local = pos.cajas.find((x) => x.id === c.id);
    if (!local) continue;
    local.aperturaEnviada = true;
    if (local.cerradaEn && r.cajas.some((x) => x.id === c.id && x.estado === 'ok')) local.cierreEnviado = true;
    await dbPut('cajas', JSON.parse(JSON.stringify(local)));
  }
  pos.ultimoSync = r.sincronizadoEn;
  if (ubicacionId === pos.tienda?.id) {
    const stock = {};
    for (const s of r.stock) stock[s.varianteId] = { stock: s.stock, minimo: s.minimo };
    pos.stockServidor = { ...pos.stockServidor, ...stock };
    pos.ultimoNumero = Math.max(pos.ultimoNumero, r.ultimoNumero);
    pos.ultimoNumeroOrden = Math.max(pos.ultimoNumeroOrden, r.ultimoNumeroOrden ?? 0);
    pos.ordenesRecientes = r.ordenesRecientes ?? pos.ordenesRecientes;
    await Promise.all([dbPut('kv', JSON.parse(JSON.stringify(pos.stockServidor)), 'stockServidor'), dbPut('kv', pos.ultimoNumero, 'ultimoNumero'), dbPut('kv', pos.ultimoNumeroOrden, 'ultimoNumeroOrden'), dbPut('kv', JSON.parse(JSON.stringify(pos.ordenesRecientes)), 'ordenesRecientes')]);
  }
}

// Lo ya enviado se guarda unos días (para reimprimir y para el cierre de caja) y luego se borra del equipo.
async function depurar() {
  const limite = Date.now() - DIAS_GUARDAR * 86_400_000;
  const abierta = pos.caja?.id;
  for (const v of [...pos.ventas]) {
    if (v.enviada && v.cajaId !== abierta && new Date(v.fecha).getTime() < limite) {
      await dbDelete('ventas', v.id);
      pos.ventas = pos.ventas.filter((x) => x.id !== v.id);
    }
  }
  for (const o of [...pos.ordenes]) {
    if (o.enviada && new Date(o.fecha).getTime() < limite) {
      await dbDelete('ordenes', o.id);
      pos.ordenes = pos.ordenes.filter((x) => x.id !== o.id);
    }
  }
  for (const c of [...pos.cajas]) {
    if (c.cerradaEn && c.cierreEnviado && new Date(c.cerradaEn).getTime() < limite) {
      await dbDelete('cajas', c.id);
      pos.cajas = pos.cajas.filter((x) => x.id !== c.id);
    }
  }
}

// Todo lo que esta terminal todavía no ha enviado al servidor (queda guardado en la computadora hasta que se envíe).
export const cantidadPorEnviar = () =>
  pendientes.value.length +
  pos.cajas.filter((c) => !c.aperturaEnviada || (c.cerradaEn && !c.cierreEnviado)).length +
  pos.ordenes.filter((o) => !o.enviada && !o.rechazada).length +
  recepcionesPorEnviar.value.length +
  ajustesPorEnviar.value.length +
  entradasPorEnviar.value.length +
  fotosPorSubir.value.length;

// Antes de recargar la página para tomar una versión nueva: que no haya nada a medias en pantalla, que haya internet para volver a
// cargar el sistema y que todo lo pendiente (ventas, cierres, inventario) ya esté en el servidor. Devuelve { ok, motivo }.
export async function prepararActualizacion() {
  if (pos.trabajoEnCurso) return { ok: false, motivo: `Primero termine ${pos.trabajoEnCurso}: si actualiza ahora se borraría.` };
  if (!navigator.onLine) return { ok: false, motivo: 'No hay internet. Sin conexión el sistema no puede cargar la versión nueva; espere a que regrese. Lo que ya cobró está guardado.' };
  for (let i = 0; i < 30 && pos.sincronizando; i += 1) await new Promise((r) => setTimeout(r, 500));
  try {
    await sincronizar();
  } catch {
    /* si falla, abajo se ve que todavía queda algo por enviar */
  }
  const faltan = cantidadPorEnviar();
  if (faltan > 0) return { ok: false, motivo: `Todavía se están enviando ${faltan} registro${faltan === 1 ? '' : 's'} (ventas, cierres o inventario). Espere un momento y vuelva a tocar «Actualizar». No se pierde nada.` };
  return { ok: true, motivo: '' };
}
