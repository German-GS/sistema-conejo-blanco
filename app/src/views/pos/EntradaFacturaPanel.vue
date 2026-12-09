<script setup>
import { computed, onMounted, ref, toRef, watch } from 'vue';
import { crearProductoCaja, unidadDe, borradorDeEntrada, buscar, hayBorradorEntrada, totalFacturaCuadra, entradasPorEnviar, entradasRechazadas, fotoDeEntrada, fotosPorSubir, guardarEntradaFactura, listarEntradas, pos, reducirFoto, reintentarEntradas, stockDe } from '../../lib/pos.js';
import { formatearColones } from '../../lib/format.js';
import { confirmar } from '../../lib/confirmar.js';
import { nombreUnidad, textoCantidad, textoTotales, UNIDADES } from '../../lib/unidades.js';
import { TASAS_IVA, conIva, docenasAUnidades, redondear2, sinIva, totalParece } from '../../lib/iva.js';
import { useAuthStore } from '../../stores/auth.js';

// Entrada de mercadería por factura de compra. Solo sube el inventario de la tienda: no genera asientos, pagos ni cambios al cierre de caja.
// Proveedor, número de factura y monto son obligatorios; la foto de la factura es opcional.
// Lo que se va anotando queda guardado solo (borrador): se puede salir a cobrar, recargar o cerrar sesión y al volver sigue donde quedó.
// El costo por par de cada producto es opcional: si se indica, actualiza el costo promedio de la tienda (precio de venta no se toca).
const hoyCR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' });
const auth = useAuthStore();
// Quien tiene el permiso de precios puede fijar los precios 1, 2 y 3 (valen para todas las tiendas); los demás solo los ven.
const puedePrecios = computed(() => auth.tienePermiso('pos.precios'));
const emit = defineEmits(['imprimir']);
// El borrador vive en la lógica de la caja (se guarda en esta computadora), no en esta pantalla.
const borrador = borradorDeEntrada();
const abierto = toRef(borrador, 'abierto');
const historial = ref([]);
const error = ref('');
const ok = ref('');
const enviando = ref(false);
const foto = toRef(borrador, 'foto');
const procesandoFoto = ref(false);
const verFoto = ref(null);
const form = borrador.form;
// Campos nuevos del formulario (un borrador guardado antes no los trae).
if (form.precios === undefined) form.precios = ''; // 'con' | 'sin': cómo trae los precios el papel (hay que elegir)
if (form.iva === undefined) form.iva = 13;
if (form.totalModo === undefined) form.totalModo = 'sin'; // qué total se copió del papel: 'sin' IVA o 'con' IVA
const ayuda = ref(false);
// La guía con fotos vive en los archivos públicos de la app y se abre en otra pestaña (se puede imprimir).
const urlGuia = `${import.meta.env.BASE_URL}guias/registrar-factura-de-compra.html`;
const texto = ref('');
const lineas = toRef(borrador, 'lineas');
const recuperada = ref(false);

const resultados = computed(() => (texto.value.trim().length >= 2 ? buscar(texto.value, 8, true) : []));
const pares = computed(() => lineas.value.reduce((a, l) => a + (Math.round(Number(l.cantidad)) || 0), 0));
const textoCantidades = computed(() => textoTotales(lineas.value.map((l) => ({ unidad: l.unidad, cantidad: Math.round(Number(l.cantidad)) || 0 }))));
const textoDeFactura = (e) => textoTotales((e.lineas ?? []).map((l) => ({ unidad: l.unidad ?? unidadDe(l.varianteId), cantidad: l.pares })));
// Costo promedio estimado después de la entrada (el servidor lo calcula de nuevo con la existencia real).
function costoNuevo(l) {
  const c = Number(l.costo);
  if (!(c > 0)) return null;
  const antes = Math.max(stockDe(l.varianteId), 0);
  const cant = Math.max(Math.round(Number(l.cantidad)) || 0, 0);
  if (!cant) return null;
  if (!antes || !l.costoActual) return Math.ceil(c);
  return Math.ceil((antes * l.costoActual + cant * c) / (antes + cant));
}
// Precios (1, 2 y 3) que quedarían por debajo del costo con la entrada: la caja no vende por debajo del costo.
function preciosBajoCosto(l) {
  const ref = costoNuevo(l) ?? l.costoActual;
  if (!ref) return [];
  return [['precio 1 (detalle)', l.precio1], ['precio 2 (promoción)', l.precio2], ['precio 3 (mayorista)', l.precio3]].filter(([, p]) => Number(p) > 0 && Number(p) < ref).map(([n]) => n);
}
// Solo se mandan los precios que la persona cambió.
const preciosDe = (l) => (puedePrecios.value ? Object.fromEntries(['precio1', 'precio2', 'precio3'].map((k, i) => [k, String(l[k]) !== String(l.orig[i]) ? l[k] : '']).filter(([, v]) => v !== '')) : {});
const sinCosto = computed(() => lineas.value.filter((l) => !(Number(l.costo) > 0)).length);

// ---- Las cuentas de la factura. La persona copia lo que dice el papel; la caja hace las cuentas (el IVA se quita DIVIDIENDO entre 1,13).
const tasaDe = (l) => (l.iva === null || l.iva === undefined || l.iva === '' ? Number(form.iva) : Number(l.iva)) || 0;
const paresDe = (l) => Math.round(Number(l.cantidad)) || 0;
// Qué número copia la persona de cada línea del papel: el TOTAL de la línea (lo normal) o el PRECIO de UNA unidad. Los dos vienen con o sin IVA,
// según lo que se eligió arriba para todo el papel. El costo de una unidad sin IVA lo calcula la caja.
const modoDe = (l) => (l.modoCosto === 'unitario' ? 'unitario' : 'total');
// Cómo cuenta la persona la cantidad de esta línea: en unidades (pares, piezas…) o en docenas.
const contarDe = (l) => l.contar ?? (String(l.docenas ?? '') !== '' ? 'docena' : 'unidad');
// Cajas o paquetes con varias unidades dentro (el papel dice «12 cajas» y cada caja trae 3 unidades): la cantidad es cajas × unidades por caja.
function alCajas(l) {
  const c = Math.round(Number(l.cajas));
  const u = Math.round(Number(l.porCaja));
  l.cantidad = c > 0 && u > 0 ? c * u : 0;
}
const puedeDocenas = (l) => l.unidad !== 'docena';
const sinDeLinea = (l) => {
  if (modoDe(l) === 'total') return Number(l.totalLinea) > 0 ? (form.precios === 'con' ? sinIva(Number(l.totalLinea), tasaDe(l)) : Number(l.totalLinea)) : 0;
  return Number(l.precioPapel) > 0 ? paresDe(l) * (form.precios === 'con' ? sinIva(Number(l.precioPapel), tasaDe(l)) : Number(l.precioPapel)) : 0;
};
const conDeLinea = (l) => (modoDe(l) === 'total' && Number(l.totalLinea) > 0 && form.precios === 'con' ? Number(l.totalLinea) : conIva(sinDeLinea(l), tasaDe(l)));
// El costo de una unidad sale solo de lo que se copió del papel.
function aplicarCosto(l) {
  const pares = paresDe(l);
  const sin = sinDeLinea(l);
  l.costo = form.precios && pares > 0 && sin > 0 ? redondear2(sin / pares) : '';
}
// Un borrador viejo (de antes de esta pantalla) puede traer el costo escrito a mano: se pasa a «precio de una unidad».
function migrarLinea(l) {
  if (l.modoCosto === 'directo' || (l.modoCosto === undefined && String(l.costo ?? '') !== '' && String(l.totalLinea ?? '') === '')) {
    l.modoCosto = 'unitario';
    l.precioPapel = Number(l.costo) > 0 ? String(form.precios === 'con' ? redondear2(conIva(Number(l.costo), tasaDe(l))) : l.costo) : '';
  }
  if (l.precioPapel === undefined) l.precioPapel = '';
  if (l.contar === undefined) l.contar = contarDe(l);
}
lineas.value.forEach(migrarLinea);
watch([lineas, () => form.precios, () => form.iva], () => lineas.value.forEach(aplicarCosto), { deep: true, immediate: true });
function alDocenas(l, ev) {
  l.docenas = ev.target.value;
  l.cantidad = docenasAUnidades(ev.target.value);
}
function contarEn(l, modo) {
  if (contarDe(l) === modo) return;
  l.contar = modo;
  if (modo === 'caja') {
    l.docenas = '';
    l.cajas = '';
    l.porCaja = '';
    l.cantidad = 0;
    return;
  }
  if (modo === 'docena') {
    const n = paresDe(l);
    l.docenas = n > 0 && n % 6 === 0 ? String(n / 12) : '';
    if (l.docenas === '') l.cantidad = 0;
  } else {
    l.docenas = '';
  }
}
function copiarEn(l, modo) { l.modoCosto = modo; }
function elegirPrecios(modo) {
  const primera = !form.precios;
  form.precios = modo;
  if (primera) form.totalModo = modo === 'con' ? 'con' : 'sin';
}

// Lo que valida el servidor: suma de (cantidad × costo por par) contra el total sin IVA.
const sumaProductos = computed(() => redondear2(lineas.value.reduce((t, l) => t + paresDe(l) * (Number(l.costo) || 0), 0)));
const sumaSin = computed(() => redondear2(lineas.value.reduce((t, l) => t + sinDeLinea(l), 0)));
const sumaCon = computed(() => redondear2(lineas.value.reduce((t, l) => t + conDeLinea(l), 0)));
const totalTipeado = computed(() => redondear2(Number(form.monto) || 0));
// El total SIN IVA que se guarda: lo anotado si es sin IVA; si se anotó el total con IVA, se le quita el IVA (con la proporción de las líneas).
const totalSinIva = computed(() => (form.totalModo === 'con' ? (sumaCon.value > 0 ? redondear2((totalTipeado.value * sumaSin.value) / sumaCon.value) : redondear2(sinIva(totalTipeado.value, Number(form.iva)))) : totalTipeado.value));
const totalFactura = totalSinIva;
// Lo que dice el papel contra lo que suma el sistema, en la misma forma (con IVA o sin IVA) en que se copió el total.
const sistemaSuma = computed(() => (form.totalModo === 'con' ? sumaCon.value : sumaSin.value));
const diferencia = computed(() => redondear2(totalTipeado.value - sistemaSuma.value));
const cuadra = computed(() => !!form.precios && totalTipeado.value > 0 && lineas.value.length > 0 && sinCosto.value === 0 && totalFacturaCuadra(sumaProductos.value, totalSinIva.value, pares.value));
const equivale = computed(() => {
  if (!(totalTipeado.value > 0)) return null;
  const factor = sumaSin.value > 0 && sumaCon.value > 0 ? sumaCon.value / sumaSin.value : 1 + (Number(form.iva) || 0) / 100;
  const sin = totalSinIva.value;
  const con = form.totalModo === 'con' ? totalTipeado.value : redondear2(totalTipeado.value * factor);
  return { sin, iva: redondear2(con - sin), con };
});
// ¿Anotó un total que en realidad es la otra forma del total? («Total a pagar» en la casilla sin IVA, o al revés).
const parece = computed(() => {
  const p = totalParece(totalTipeado.value, sumaSin.value, sumaCon.value);
  return p && p !== form.totalModo ? p : null;
});
const sinCostoNombres = computed(() => lineas.value.filter((l) => !(Number(l.costo) > 0)).map((l) => etiqueta(l)));
// Mensajes de ayuda del paso 3: qué falta o qué parece estar mal, con lo que hay que hacer.
const avisos = computed(() => {
  const a = [];
  if (!form.precios) a.push('Arriba, en la Pregunta 1, diga si los precios de los productos ya traen el IVA o no.');
  if (sinCosto.value) a.push(`Falta el total de la línea de: ${sinCostoNombres.value.join(', ')}.`);
  if (!(totalTipeado.value > 0)) a.push('Anote arriba el total de toda la factura (Pregunta 2).');
  else if (!sinCosto.value && form.precios && !cuadra.value) {
    const d = Math.abs(diferencia.value);
    const base = form.totalModo === 'con' ? 'con IVA' : 'sin IVA';
    if (parece.value) a.push(parece.value === 'con' ? 'El número del total parece ser el «Total a pagar» (CON IVA). Marque «el total INCLUYE el IVA» arriba y la caja le quita el IVA sola.' : 'El número del total parece ser el Subtotal (SIN IVA). Marque «el total NO incluye el IVA» arriba.');
    else if (diferencia.value > 0) a.push(`Faltan ${formatearColones(d)} (${base}) para llegar al total del papel: ¿se le quedó algún producto sin anotar, o alguna cantidad está corta?`);
    else a.push(`Los productos suman ${formatearColones(d)} (${base}) de más: revise las cantidades (una docena son 12 pares) y los totales de las líneas.`);
    if (d <= totalTipeado.value * 0.03 && !parece.value) a.push('La diferencia es pequeña: revise cada línea contra el papel. Si escribió costos a mano, recuerde que el IVA se quita DIVIDIENDO entre 1,13 (no restando el 13 %).');
  }
  return a;
});
// Verde: cuadra. Ámbar: todavía falta algo (productos, costos o datos). Rojo: los productos suman de más que el papel.
const semaforo = computed(() => (cuadra.value ? 'verde' : sinCosto.value || !form.precios || !(totalTipeado.value > 0) || diferencia.value > 0 ? 'ambar' : 'rojo'));
// ---- Validaciones antes de registrar: unidad, costo raro y conteo físico.
// Costo que se aleja mucho del que ya tiene la tienda: casi siempre es una cantidad o una unidad mal anotada.
function desvioDeCosto(l) {
  const c = Number(l.costo);
  const a = Number(l.costoActual);
  if (!(c > 0) || !(a > 0)) return null;
  const r = c / a;
  return r < 0.7 || r > 1.4 ? Math.round((r - 1) * 100) : null;
}
const lineasConDesvio = computed(() => lineas.value.filter((l) => desvioDeCosto(l) !== null));
// Prendas que se venden de una en una: si el producto está en «pares», conviene revisar la unidad.
const PRENDAS = /\b(boxers?|calzoncillos?|camisetas?|camisillas?|brasieres?|panti(es)?|pantaletas?|shorts?|fajas?|blusas?)\b/i;
const unidadDudosa = (l) => (l.unidad ?? 'par') === 'par' && PRENDAS.test(l.nombre ?? '');
const confirmoConteo = ref(false);
const confirmoDesvio = ref(false);
watch(lineas, () => { confirmoConteo.value = false; confirmoDesvio.value = false; }, { deep: true });
const puedeRegistrar = computed(() => cuadra.value && confirmoConteo.value && (!lineasConDesvio.value.length || confirmoDesvio.value));
const subtotalDe = (l) => Math.round((Math.round(Number(l.cantidad)) || 0) * (Number(l.costo) || 0) * 100) / 100;
const etiqueta = (v) => `${v.codigo}${v.color && v.color !== 'Único' ? ` ${v.color}` : ''}`;

// Producto nuevo: la mercadería de la factura que todavía no está en el sistema se crea aquí mismo (exclusivo de esta tienda).
const nuevo = ref(null); // { codigo, nombre, color, unidad, precio, guardando, error }
function abrirNuevo() {
  nuevo.value = { codigo: texto.value.trim().slice(0, 30), nombre: '', color: 'Único', unidad: 'par', precio: '', precio2: '', precio3: '', promoDesde: 3, guardando: false, error: '' };
}
// Los códigos que empiezan con letras de la fábrica no se pueden crear aquí (son de la fábrica y de sus precios).
const prefijoReservado = computed(() => {
  const letras = (/^[A-Za-z]+/.exec(nuevo.value?.codigo?.trim() ?? '')?.[0] ?? '').toUpperCase();
  return letras && (pos.catalogo?.prefijosFabrica ?? []).includes(letras) ? letras : '';
});
async function crearNuevo() {
  const n = nuevo.value;
  n.error = '';
  if (!n.codigo.trim()) return (n.error = 'Escriba el código del producto.');
  if (n.nombre.trim().length < 3) return (n.error = 'Escriba el nombre del producto (al menos 3 letras).');
  if (prefijoReservado.value) return (n.error = `El código empieza con las letras ${prefijoReservado.value}, que usa la fábrica. Use otras letras o solo números.`);
  if (!(Number(n.precio) > 0)) return (n.error = 'Escriba el precio de venta al detalle (precio 1).');
  if (n.precio2 && Number(n.precio2) > Number(n.precio)) return (n.error = 'El precio 2 (promoción) no puede ser mayor que el precio 1.');
  if (n.precio3 && Number(n.precio3) > Number(n.precio)) return (n.error = 'El precio 3 (mayorista) no puede ser mayor que el precio 1.');
  if (n.precio2 && !(Math.trunc(Number(n.promoDesde)) >= 2)) return (n.error = 'Indique desde cuántas unidades rige la promoción (2 o más).');
  n.guardando = true;
  try {
    const referencia = [form.proveedor.trim(), form.numeroFactura.trim()].filter(Boolean).join(' · factura ');
    const v = await crearProductoCaja({ codigo: n.codigo.trim(), nombre: n.nombre.trim(), color: n.color.trim() || 'Único', unidad: n.unidad, precio: Number(n.precio), ...(n.precio2 ? { precio2: Number(n.precio2), promoDesde: Math.trunc(Number(n.promoDesde)) } : {}), ...(n.precio3 ? { precio3: Number(n.precio3) } : {}), referencia: referencia || undefined });
    nuevo.value = null;
    agregar(v);
  } catch (err) {
    n.error = err instanceof Error ? err.message : 'No se pudo crear el producto.';
  } finally {
    if (nuevo.value) nuevo.value.guardando = false;
  }
}

function agregar(v) {
  const ya = lineas.value.find((l) => l.varianteId === v.varianteId);
  if (ya) ya.cantidad = Number(ya.cantidad || 0) + 1;
  else lineas.value.push({ varianteId: v.varianteId, codigo: v.codigo, color: v.color, nombre: v.nombre, cantidad: 1, contar: 'unidad', docenas: '', modoCosto: 'total', totalLinea: '', precioPapel: '', iva: '', otroIva: false, unidad: unidadDe(v.varianteId), costo: '', precio1: v.precio ?? '', precio2: v.precio2 ?? '', precio3: v.precio3 ?? '', orig: [v.precio ?? '', v.precio2 ?? '', v.precio3 ?? ''], aplicaPromo: !!v.aplicaPromo, aplicaMayorista: !!v.aplicaMayorista, costoActual: Number(v.piso) > 0 ? Number(v.piso) : null });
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
// Comprobante de lo que se está registrando (para imprimir apenas se acepta): proveedor, factura, productos, pares y precios cambiados.
const ultimoComprobante = ref(null);
function armarComprobante() {
  return {
    tienda: pos.tienda?.nombre ?? '',
    proveedor: form.proveedor.trim().replace(/\s+/g, ' '),
    numeroFactura: form.numeroFactura.trim(),
    fechaFactura: form.fecha || hoyCR(),
    monto: totalSinIva.value,
    nota: form.nota.trim(),
    registradaEn: new Date().toISOString(),
    usuario: auth.usuario?.nombre ?? '',
    lineas: lineas.value.map((l) => {
      const nuevos = preciosDe(l);
      return {
        codigo: l.codigo,
        color: l.color,
        nombre: l.nombre,
        unidad: l.unidad,
        pares: Math.round(Number(l.cantidad)) || 0,
        costo: Number(l.costo) > 0 ? Number(l.costo) : null,
        precios: ['precio1', 'precio2', 'precio3'].map((k, i) => (nuevos[k] ? { n: i + 1, antes: l.orig[i] === '' ? null : Number(l.orig[i]), despues: Number(nuevos[k]) } : null)).filter(Boolean),
      };
    }),
  };
}
// Reimprimir una factura ya registrada, con lo que guardó el servidor.
function comprobanteDe(e) {
  return {
    tienda: pos.tienda?.nombre ?? '',
    proveedor: e.proveedor,
    numeroFactura: e.numeroFactura,
    fechaFactura: e.fecha,
    monto: e.monto,
    nota: e.nota ?? '',
    registradaEn: e.creadoEn,
    usuario: e.usuario ?? '',
    lineas: (e.lineas ?? []).map((l) => ({
      codigo: l.codigo,
      color: l.color,
      nombre: l.nombre,
      unidad: l.unidad ?? unidadDe(l.varianteId),
      pares: l.pares,
      costo: l.costo,
      precios: [1, 2, 3].map((n) => (l[`precio${n}`] ? { n, antes: l[`precio${n}Antes`] ?? null, despues: l[`precio${n}`] } : null)).filter(Boolean),
    })),
  };
}
// La nota que se guarda: la que escribió la persona más cómo se sacaron los números (queda para quien revise la factura).
function notaFinal() {
  const divisor = (1 + (Number(form.iva) || 0) / 100).toFixed(2).replace('.', ',');
  return [
    form.nota.trim(),
    form.precios === 'con' ? `Costos sacados de precios con IVA incluido (÷ ${divisor}).` : '',
    form.totalModo === 'con' ? `Total con IVA del papel: ${formatearColones(totalTipeado.value)}.` : '',
  ].filter(Boolean).join(' ').slice(0, 300);
}
async function guardar() {
  error.value = '';
  ok.value = '';
  enviando.value = true;
  try {
    const comprobante = armarComprobante();
    await guardarEntradaFactura({
      proveedor: form.proveedor,
      numeroFactura: form.numeroFactura,
      monto: totalSinIva.value,
      fecha: form.fecha,
      nota: notaFinal(),
      lineas: lineas.value.map((l) => ({ varianteId: l.varianteId, cantidad: l.cantidad, costo: l.costo, ...preciosDe(l) })),
      foto: foto.value,
    });
    ultimoComprobante.value = comprobante;
    recuperada.value = false;
    ok.value = `Factura ${form.numeroFactura.trim()} registrada: se sumaron ${textoCantidades.value} al inventario.`;
    lineas.value = [];
    foto.value = '';
    form.proveedor = '';
    form.numeroFactura = '';
    form.monto = '';
    form.nota = '';
    form.fecha = hoyCR();
    Object.assign(form, { precios: '', iva: 13, totalModo: 'sin' });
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
// Al volver: si había una factura a medias se abre sola, con los productos al día (nombre, costo y precios que hoy tiene el catálogo).
function recuperar() {
  const catalogo = new Map((pos.catalogo?.variantes ?? []).map((v) => [v.varianteId, v]));
  const vigentes = [];
  for (const l of lineas.value) {
    const v = catalogo.get(l.varianteId);
    if (!v) continue; // el producto ya no está en el catálogo
    const nuevos = [v.precio ?? '', v.precio2 ?? '', v.precio3 ?? ''];
    ['precio1', 'precio2', 'precio3'].forEach((k, i) => {
      if (String(l[k]) === String(l.orig?.[i] ?? '')) l[k] = nuevos[i]; // el precio que no se tocó se actualiza al de hoy
    });
    l.orig = nuevos;
    Object.assign(l, { unidad: unidadDe(l.varianteId), codigo: v.codigo, color: v.color, nombre: v.nombre, aplicaPromo: !!v.aplicaPromo, aplicaMayorista: !!v.aplicaMayorista, costoActual: Number(v.piso) > 0 ? Number(v.piso) : null });
    vigentes.push(l);
  }
  if (vigentes.length !== lineas.value.length) lineas.value = vigentes;
  if (hayBorradorEntrada(borrador)) {
    abierto.value = true;
    recuperada.value = true;
  }
}
async function descartar() {
  if (!(await confirmar('¿Borrar la factura que tiene a medias? Se pierde lo que ya anotó y no se puede recuperar.', { aceptar: 'Sí, empezar de nuevo', peligro: true }))) return;
  lineas.value = [];
  foto.value = '';
  Object.assign(form, { proveedor: '', numeroFactura: '', monto: '', nota: '', fecha: hoyCR(), precios: '', iva: 13, totalModo: 'sin' });
  recuperada.value = false;
}
onMounted(() => {
  recuperar();
  void cargar();
});
</script>

<template>
  <section class="mb-4 rounded-2xl border-2 border-slate-200 bg-white p-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-lg font-extrabold text-slate-900">Entrada de mercadería por factura</p>
      <a :href="urlGuia" target="_blank" rel="noopener" class="inline-flex min-h-10 items-center gap-2 rounded-xl border-2 border-blue-600 bg-blue-50 px-3 text-sm font-extrabold text-blue-800 hover:bg-blue-100">
        <span class="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-sm text-white">?</span> Ayuda: guía paso a paso con fotos
      </a>
    </div>
    <p class="mb-3 text-sm text-slate-600">Registre la factura de compra y lo que llegó: sube el inventario de esta tienda. <b>Usted copia lo que dice el papel y la caja hace las cuentas del IVA.</b> Con eso se actualiza el costo de la tienda.{{ puedePrecios ? ' También puede ajustar los precios 1, 2 y 3: valen para todas las tiendas.' : '' }} No toca el dinero ni el cierre de caja.
      <button type="button" class="ml-1 font-bold text-blue-700 underline" @click="ayuda = !ayuda">{{ ayuda ? 'Ocultar ayuda' : '¿Cómo se hace?' }}</button></p>
    <div v-if="ayuda" class="mb-3 rounded-xl border-2 border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
      <p class="font-extrabold">Paso a paso</p>
      <ol class="mt-1 list-decimal space-y-1 pl-5">
        <li><b>Pregunta 1, los productos:</b> mire el precio de un renglón. ¿Ya trae el IVA sumado (recibos y tiquetes) o el IVA sale aparte (facturas electrónicas)?</li>
        <li><b>Pregunta 2, el total de toda la factura:</b> copie el número del final del papel y marque si lo incluye: «Total a pagar» incluye el IVA; «Subtotal» o «Total gravado» no lo incluye.</li>
        <li><b>En cada producto</b> elija en qué cuenta el papel la cantidad (pares, piezas o docenas) y copie <b>el total de la línea</b> o <b>el precio de 1 unidad</b>, lo que traiga el papel. La etiqueta CON IVA / SIN IVA le recuerda cómo viene.</li>
        <li><b>La caja saca sola</b> el costo por par sin IVA (el IVA se quita <b>dividiendo</b> entre 1,13, no restando el 13 %).</li>
        <li><b>Mire el cuadro de abajo:</b> si dice «Cuadra», registre. Si no, le dice qué revisar.</li>
      </ol>
      <p class="mt-2"><a :href="urlGuia" target="_blank" rel="noopener" class="font-extrabold text-blue-700 underline">Abrir la guía completa con fotos (se puede imprimir)</a></p>
    </div>
    <p v-if="entradasPorEnviar.length" class="mb-2 rounded-xl bg-blue-100 px-3 py-2 text-sm font-semibold text-blue-900">{{ entradasPorEnviar.length }} factura(s) por enviar. Ya cuentan en el inventario y se enviarán solas cuando haya internet.</p>
    <p v-if="fotosPorSubir.length" class="mb-2 rounded-xl bg-blue-100 px-3 py-2 text-sm font-semibold text-blue-900">{{ fotosPorSubir.length }} foto(s) de factura por subir.</p>
    <p v-if="entradasRechazadas.length" class="mb-2 rounded-xl bg-red-100 px-3 py-2 text-sm font-bold text-red-700">
      El servidor no aceptó una factura: {{ entradasRechazadas[0].error }}
      <button type="button" class="ml-2 underline" @click="reintentarEntradas">Reintentar</button>
    </p>

    <button v-if="!abierto" type="button" class="w-full rounded-xl bg-slate-800 px-4 py-3 text-base font-bold text-white hover:bg-slate-900" @click="abierto = true">Registrar factura de compra</button>

    <div v-else class="space-y-3">
      <p v-if="recuperada" class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-100 px-3 py-2 text-sm font-semibold text-blue-800">
        <span>Esta es la factura que tenía a medias: siga donde quedó.</span>
        <button type="button" class="font-bold underline" @click="descartar">Empezar de nuevo</button>
      </p>
      <div class="space-y-2 rounded-xl border-2 border-slate-200 p-3">
        <p class="flex items-center gap-2 font-extrabold text-slate-800"><span class="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-sm text-white">1</span> La factura</p>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input v-model="form.proveedor" type="text" maxlength="120" placeholder="Nombre del proveedor (obligatorio)" class="input sm:col-span-2" />
          <input v-model="form.fecha" type="date" :max="hoyCR()" class="input" aria-label="Fecha de la factura" />
          <input v-model="form.numeroFactura" type="text" maxlength="60" placeholder="Número de factura (obligatorio)" class="input sm:col-span-3" />
        </div>

        <!-- Pregunta 1: los renglones (precio de cada producto). Pregunta 2: el total de toda la factura. Son dos cosas distintas y a veces el papel las trae de forma diferente. -->
        <div class="space-y-2 rounded-xl bg-slate-50 p-2">
          <p class="text-sm font-extrabold text-slate-800"><span class="mr-1 rounded bg-slate-800 px-1.5 py-0.5 text-xs text-white">Pregunta 1</span> Los precios de los PRODUCTOS (cada renglón del papel)</p>
          <p class="text-xs text-slate-600">Mire el precio de una unidad o el total de un renglón: ¿ese número ya trae el IVA sumado?</p>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" class="rounded-xl border-2 px-3 py-2 text-left" :class="form.precios === 'con' ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-white'" @click="elegirPrecios('con')">
              <b class="block text-base">{{ form.precios === 'con' ? '✔ ' : '' }}Los productos YA TRAEN el IVA</b>
              <span class="block text-xs text-slate-600">Recibos y tiquetes: el precio de cada producto incluye el IVA. La caja se lo quita dividiendo.</span>
            </button>
            <button type="button" class="rounded-xl border-2 px-3 py-2 text-left" :class="form.precios === 'sin' ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-white'" @click="elegirPrecios('sin')">
              <b class="block text-base">{{ form.precios === 'sin' ? '✔ ' : '' }}Los productos NO traen IVA</b>
              <span class="block text-xs text-slate-600">Facturas electrónicas: el IVA sale aparte, al final. Se usa el precio tal cual.</span>
            </button>
          </div>
          <label v-if="form.precios" class="flex items-center gap-2 text-sm font-semibold text-slate-700">IVA que lleva la mayoría
            <select v-model.number="form.iva" class="input !min-h-9 !w-24"><option v-for="t in TASAS_IVA" :key="t" :value="t">{{ t }} %</option></select>
            <span class="text-xs font-normal text-slate-500">(si un producto lleva otro IVA se cambia en su línea)</span>
          </label>
        </div>

        <div class="space-y-2 rounded-xl bg-slate-50 p-2">
          <p class="text-sm font-extrabold text-slate-800"><span class="mr-1 rounded bg-slate-800 px-1.5 py-0.5 text-xs text-white">Pregunta 2</span> El TOTAL de toda la factura (el número del final del papel)</p>
          <input v-model="form.monto" type="number" min="0" step="0.01" inputmode="decimal" placeholder="₡ total del final del papel" class="input" aria-label="Total de toda la factura que dice el papel" />
          <p class="text-xs text-slate-600">¿Ese total final incluye el IVA o no?</p>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" class="rounded-xl border-2 px-3 py-2 text-left text-sm" :class="form.totalModo === 'con' ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-white'" @click="form.totalModo = 'con'">
              <b>{{ form.totalModo === 'con' ? '✔ ' : '' }}El total de la factura INCLUYE el IVA</b><span class="block text-xs text-slate-600">«Total a pagar», «Total neto con IVA»</span>
            </button>
            <button type="button" class="rounded-xl border-2 px-3 py-2 text-left text-sm" :class="form.totalModo === 'sin' ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-white'" @click="form.totalModo = 'sin'">
              <b>{{ form.totalModo === 'sin' ? '✔ ' : '' }}El total de la factura NO incluye el IVA</b><span class="block text-xs text-slate-600">«Subtotal», «Total gravado»</span>
            </button>
          </div>
        </div>
        <p v-if="equivale" class="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">Ese total equivale a: <b>sin IVA {{ formatearColones(equivale.sin) }}</b> · IVA {{ formatearColones(equivale.iva) }} · con IVA {{ formatearColones(equivale.con) }}</p>
      </div>

      <p class="flex items-center gap-2 font-extrabold text-slate-800"><span class="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-sm text-white">2</span> Los productos</p>
      <div>
        <input v-model="texto" type="text" placeholder="Buscar producto: código, color o nombre" class="input" />
        <div v-if="resultados.length" class="mt-1 rounded-xl border border-slate-200">
          <button v-for="v in resultados" :key="v.varianteId" type="button" class="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left last:border-0 hover:bg-slate-50" @click="agregar(v)">
            <span class="font-bold">{{ etiqueta(v) }}</span>
            <span class="ml-2 truncate text-sm text-slate-500">{{ v.nombre }}</span>
          </button>
        </div>
        <button v-if="texto.trim().length >= 2 && !nuevo" type="button" class="mt-2 w-full rounded-xl border-2 border-dashed border-blue-400 px-3 py-2 text-left text-sm font-bold text-blue-700 hover:bg-blue-50" @click="abrirNuevo">
          {{ resultados.length ? '¿No es ninguno de esos?' : 'No hay productos con ese texto.' }} Crear «{{ texto.trim() }}» como producto nuevo
        </button>
        <div v-if="nuevo" class="mt-2 space-y-2 rounded-xl border-2 border-blue-300 bg-blue-50 p-3">
          <p class="font-bold text-blue-900">Producto nuevo</p>
          <p class="text-xs text-blue-900">Se crea solo para esta tienda. El costo y la cantidad los anota abajo, como en cualquier producto de la factura.</p>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label class="flex flex-col text-xs font-semibold text-slate-600">Código
              <input v-model="nuevo.codigo" type="text" maxlength="30" class="input !min-h-10" :class="prefijoReservado ? '!border-red-500' : ''" />
              <span v-if="prefijoReservado" class="mt-1 font-bold text-red-700">Las letras {{ prefijoReservado }} son de la fábrica: use otras letras o solo números.</span>
              <span v-else class="mt-1 font-normal text-slate-500">No puede empezar con letras de la fábrica (KW, NK, JJ, KS…).</span>
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-600">Color (si no tiene, deje «Único»)
              <input v-model="nuevo.color" type="text" maxlength="60" class="input !min-h-10" />
            </label>
          </div>
          <label class="flex flex-col text-xs font-semibold text-slate-600">Nombre del producto
            <input v-model="nuevo.nombre" type="text" maxlength="160" placeholder="Por ejemplo: pijama de niño" class="input !min-h-10" />
          </label>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label class="flex flex-col text-xs font-semibold text-slate-600">Se vende por
              <select v-model="nuevo.unidad" class="input !min-h-10"><option v-for="u in UNIDADES" :key="u.valor" :value="u.valor">{{ u.etiqueta }}</option></select>
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-600">Precio 1 · al detalle ₡
              <input v-model="nuevo.precio" type="number" min="1" step="1" inputmode="decimal" class="input !min-h-10" />
            </label>
          </div>
          <!-- Las tres etiquetas miden lo mismo (una sola línea) para que los campos queden alineados; las opciones de la lista son cortas para que no se corten. -->
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-end">
            <label class="flex flex-col text-xs font-semibold text-slate-600">Precio 2 · promoción ₡
              <input v-model="nuevo.precio2" type="number" min="1" step="1" inputmode="decimal" class="input !min-h-10 w-full" />
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-600">Promoción desde
              <select v-model="nuevo.promoDesde" class="input !min-h-10 w-full" :disabled="!nuevo.precio2" aria-label="La promoción rige desde cuántas unidades"><option v-for="n in [2, 3, 4, 5, 6, 9, 12]" :key="n" :value="n">{{ n }} o más</option></select>
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-600">Precio 3 · mayorista ₡
              <input v-model="nuevo.precio3" type="number" min="1" step="1" inputmode="decimal" class="input !min-h-10 w-full" />
            </label>
          </div>
          <p class="text-xs text-slate-600">El precio 2 y el precio 3 son opcionales. Sin ellos el producto se vende siempre al precio 1.</p>
          <p v-if="nuevo.precio2" class="text-xs text-blue-900">El precio 2 se cobra cuando el cliente lleva {{ nuevo.promoDesde }} o más del mismo código. El precio 3 es solo para clientes mayoristas.</p>
          <p v-if="nuevo.error" class="rounded-lg bg-red-100 px-3 py-2 text-sm font-semibold text-red-700">{{ nuevo.error }}</p>
          <p v-if="!pos.enLinea" class="text-xs font-semibold text-amber-700">Sin internet no se pueden crear productos.</p>
          <div class="flex gap-2">
            <button type="button" class="min-h-10 flex-1 rounded-lg border-2 border-slate-300 bg-white px-3 text-sm font-bold text-slate-800" @click="nuevo = null">Cancelar</button>
            <button type="button" class="min-h-10 flex-1 rounded-lg bg-blue-600 px-3 text-sm font-bold text-white disabled:bg-slate-300" :disabled="nuevo.guardando || !pos.enLinea" @click="crearNuevo">{{ nuevo.guardando ? 'Creando…' : 'Crear y agregar a la factura' }}</button>
          </div>
        </div>
      </div>

      <div v-if="lineas.length" class="rounded-xl border border-slate-200">
        <div v-for="(l, i) in lineas" :key="l.varianteId" class="border-b border-l-4 border-slate-100 px-3 py-2 last:border-b-0" :class="Number(l.costo) > 0 ? '!border-l-green-500' : '!border-l-amber-400'">
          <div class="flex items-start justify-between gap-2">
            <span class="font-bold">{{ etiqueta(l) }}<span class="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs font-extrabold uppercase text-slate-700">se cuenta en {{ nombreUnidad(l.unidad, 2) }}</span><span class="block text-xs font-normal text-slate-500">{{ l.nombre }}</span></span>
            <button type="button" class="px-2 text-xl text-red-600" :aria-label="`Quitar ${etiqueta(l)}`" @click="lineas.splice(i, 1)">×</button>
          </div>

          <!-- A. Cuántos llegaron, y en qué unidad los cuenta el papel. -->
          <div class="mt-2 rounded-lg bg-slate-50 p-2">
            <p class="text-xs font-extrabold text-slate-700">A. ¿Cuántos llegaron?</p>
            <div class="mt-1 flex flex-wrap items-end gap-2">
              <div v-if="puedeDocenas(l)" class="flex overflow-hidden rounded-lg border-2 border-slate-300 text-sm font-bold" role="group" aria-label="Unidad en que cuenta el papel">
                <button type="button" class="min-h-10 px-3 capitalize" :class="contarDe(l) === 'unidad' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'" @click="contarEn(l, 'unidad')">{{ nombreUnidad(l.unidad, 2) }}</button>
                <button type="button" class="min-h-10 border-l-2 border-slate-300 px-3" :class="contarDe(l) === 'docena' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'" @click="contarEn(l, 'docena')">Docenas</button>
                <button type="button" class="min-h-10 border-l-2 border-slate-300 px-3" :class="contarDe(l) === 'caja' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'" @click="contarEn(l, 'caja')">Cajas o paquetes</button>
              </div>
              <template v-if="contarDe(l) === 'caja'">
                <label class="flex flex-col text-xs font-semibold text-slate-600">Cajas que dice el papel
                  <input v-model="l.cajas" type="number" min="1" step="1" inputmode="numeric" class="input !min-h-10 w-28 text-right text-lg font-extrabold" :aria-label="`Cajas de ${etiqueta(l)}`" @input="alCajas(l)" />
                </label>
                <span class="pb-2 text-lg font-bold text-slate-500">×</span>
                <label class="flex flex-col text-xs font-semibold text-slate-600">{{ nombreUnidad(l.unidad, 2) }} por caja
                  <input v-model="l.porCaja" type="number" min="1" step="1" inputmode="numeric" class="input !min-h-10 w-28 text-right text-lg font-extrabold" :aria-label="`Unidades por caja de ${etiqueta(l)}`" @input="alCajas(l)" />
                </label>
              </template>
              <input v-if="contarDe(l) === 'docena'" :value="l.docenas" type="number" min="0" step="0.5" inputmode="decimal" class="input !min-h-10 w-28 text-right text-lg font-extrabold" :aria-label="`Docenas de ${etiqueta(l)}`" @input="alDocenas(l, $event)" />
              <input v-else-if="contarDe(l) !== 'caja'" v-model="l.cantidad" type="number" min="1" step="1" inputmode="numeric" class="input !min-h-10 w-28 text-right text-lg font-extrabold" :aria-label="`Cantidad de ${etiqueta(l)}`" />
              <span class="pb-2 text-sm font-bold text-slate-700">{{ contarDe(l) !== 'unidad' ? `= ${paresDe(l)} ${nombreUnidad(l.unidad, paresDe(l))}` : nombreUnidad(l.unidad, paresDe(l)) }}</span>
            </div>
          </div>

          <!-- B. Qué número copia del papel y de qué clase es (con o sin IVA lo dice el paso 1). -->
          <div class="mt-2 rounded-lg bg-slate-50 p-2">
            <p class="text-xs font-extrabold text-slate-700">B. ¿Qué número copia del papel?</p>
            <p v-if="!form.precios" class="mt-1 rounded-lg bg-amber-100 px-3 py-2 text-sm font-bold text-amber-900">Falta un dato arriba: en el paso 1, Pregunta 1, diga si los precios de los productos ya traen el IVA o no.</p>
            <template v-else>
              <div class="mt-1 flex overflow-hidden rounded-lg border-2 border-slate-300 text-sm font-bold" role="group" aria-label="Qué número se copia del papel">
                <button type="button" class="min-h-10 flex-1 px-2" :class="modoDe(l) === 'total' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'" @click="copiarEn(l, 'total')">El total de la línea</button>
                <button type="button" class="min-h-10 flex-1 border-l-2 border-slate-300 px-2" :class="modoDe(l) === 'unitario' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'" @click="copiarEn(l, 'unitario')">El precio de 1 {{ nombreUnidad(l.unidad, 1) }}</button>
              </div>
              <div class="mt-2 flex flex-wrap items-end gap-2">
                <label class="flex flex-col text-xs font-semibold text-slate-600">
                  <span>{{ modoDe(l) === 'total' ? 'Total de la línea' : `Precio de 1 ${nombreUnidad(l.unidad, 1)}` }} ₡
                    <span class="ml-1 rounded px-1.5 py-0.5 text-[11px] font-extrabold" :class="form.precios === 'con' ? 'bg-amber-200 text-amber-900' : 'bg-green-200 text-green-900'">{{ form.precios === 'con' ? 'precio CON IVA' : 'precio SIN IVA' }}</span></span>
                  <input v-if="modoDe(l) === 'total'" v-model="l.totalLinea" type="number" min="0" step="0.01" inputmode="decimal" placeholder="₡" class="input !min-h-10 w-40 text-right text-lg font-extrabold" :aria-label="`Total de la línea de ${etiqueta(l)}`" />
                  <input v-else v-model="l.precioPapel" type="number" min="0" step="0.01" inputmode="decimal" placeholder="₡" class="input !min-h-10 w-40 text-right text-lg font-extrabold" :aria-label="`Precio de una unidad de ${etiqueta(l)}`" />
                </label>
                <div class="rounded-lg px-3 py-1.5 text-sm" :class="Number(l.costo) > 0 ? 'bg-green-50 text-green-900' : 'bg-amber-50 text-amber-900'">
                  <span class="block text-xs">Costo de 1 {{ nombreUnidad(l.unidad, 1) }} sin IVA (lo saca la caja)</span>
                  <b class="text-lg tabular-nums">{{ Number(l.costo) > 0 ? formatearColones(l.costo) : '—' }}</b>
                </div>
              </div>
              <p v-if="!l.otroIva && l.iva === ''" class="mt-1 text-xs text-slate-500">IVA de esta línea: {{ form.iva }} % (el de la factura). <button type="button" class="font-bold text-blue-700 underline" @click="l.otroIva = true">Este producto lleva otro IVA</button></p>
              <label v-else class="mt-1 flex items-center gap-2 text-xs font-semibold text-slate-600">IVA de este producto
                <select v-model="l.iva" class="input !min-h-9 !w-36"><option value="">{{ form.iva }} % (la factura)</option><option v-for="t in TASAS_IVA" :key="t" :value="t">{{ t }} %</option></select>
              </label>
            </template>
          </div>
          <p class="mt-1 text-xs text-slate-500">
            Costo actual {{ l.costoActual ? formatearColones(l.costoActual) : 'sin dato' }} · Subtotal sin IVA <b class="text-slate-700">{{ formatearColones(subtotalDe(l)) }}</b>
            <template v-if="costoNuevo(l)"> · <b class="text-slate-700">Costo quedaría ≈ {{ formatearColones(costoNuevo(l)) }}</b></template>
          </p>
          <div v-if="puedePrecios" class="mt-1 grid grid-cols-3 gap-2">
            <label class="flex flex-col text-xs font-semibold text-slate-500">Precio 1 · detalle ₡
              <input v-model="l.precio1" type="number" min="1" step="0.01" inputmode="decimal" class="input !min-h-10 text-right font-bold" :aria-label="`Precio 1 de ${etiqueta(l)}`" />
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-500">Precio 2 · promoción ₡
              <input v-model="l.precio2" type="number" min="1" step="0.01" inputmode="decimal" class="input !min-h-10 text-right font-bold" :aria-label="`Precio 2 de ${etiqueta(l)}`" />
            </label>
            <label class="flex flex-col text-xs font-semibold text-slate-500">Precio 3 · mayor ₡
              <input v-model="l.precio3" type="number" min="1" step="0.01" inputmode="decimal" class="input !min-h-10 text-right font-bold" :aria-label="`Precio 3 de ${etiqueta(l)}`" />
            </label>
          </div>
          <p v-else class="mt-1 text-xs text-slate-500">Precios: 1 detalle {{ l.precio1 ? formatearColones(l.precio1) : '—' }} · 2 promoción {{ l.precio2 ? formatearColones(l.precio2) : '—' }} · 3 mayor {{ l.precio3 ? formatearColones(l.precio3) : '—' }}</p>
          <p v-if="unidadDudosa(l)" class="mt-1 rounded-lg bg-amber-100 px-2 py-1 text-xs font-bold text-amber-900">Este producto se cuenta en <b>PARES</b>, pero {{ l.nombre }} parece venderse de una en una. Revise que la cantidad sean pares y no unidades; si es una unidad, avise a la administración para cambiar la unidad del producto.</p>
          <p v-if="desvioDeCosto(l) !== null" class="mt-1 rounded-lg bg-red-100 px-2 py-1 text-xs font-bold text-red-800">El costo de 1 {{ nombreUnidad(l.unidad, 1) }} ({{ formatearColones(l.costo) }}) es {{ Math.abs(desvioDeCosto(l)) }} % {{ desvioDeCosto(l) < 0 ? 'menor' : 'mayor' }} que el costo actual ({{ formatearColones(l.costoActual) }}). Casi siempre es porque la cantidad o la unidad quedaron mal: cuente de nuevo lo que llegó y revise si el papel cuenta en cajas o paquetes.</p>
          <p v-if="preciosBajoCosto(l).length" class="mt-1 rounded-lg bg-amber-100 px-2 py-1 text-xs font-bold text-amber-900">Con este costo, {{ preciosBajoCosto(l).join(', ') }} {{ preciosBajoCosto(l).length > 1 ? 'quedan' : 'queda' }} por debajo del costo y la caja no los podrá cobrar. {{ puedePrecios ? 'Corrija el precio.' : 'Avise a la administración para revisar los precios.' }}</p>
        </div>
        <p class="px-3 py-2 text-right text-sm font-extrabold text-slate-700">{{ textoCantidades }}<span v-if="sinCosto" class="ml-2 font-semibold text-red-700">· falta el costo de {{ sinCosto }}</span></p>
      </div>
      <div v-if="lineas.length" class="rounded-xl border-2 p-3 text-sm" :class="semaforo === 'verde' ? 'border-green-400 bg-green-50 text-green-900' : semaforo === 'rojo' ? 'border-red-300 bg-red-50 text-red-900' : 'border-amber-300 bg-amber-50 text-amber-900'">
        <p class="flex items-center gap-2 font-extrabold"><span class="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-sm text-white">3</span> Revisar antes de registrar <span class="text-xs font-semibold">(en {{ form.totalModo === 'con' ? 'CON' : 'SIN' }} IVA)</span></p>
        <div class="mt-2 grid grid-cols-3 gap-2 text-center">
          <div class="rounded-lg bg-white/70 px-1 py-2"><span class="block text-xs font-semibold">El papel dice</span><b class="text-base tabular-nums">{{ totalTipeado > 0 ? formatearColones(totalTipeado) : '—' }}</b></div>
          <div class="rounded-lg bg-white/70 px-1 py-2"><span class="block text-xs font-semibold">El sistema suma</span><b class="text-base tabular-nums">{{ formatearColones(sistemaSuma) }}</b></div>
          <div class="rounded-lg bg-white/70 px-1 py-2"><span class="block text-xs font-semibold">Diferencia</span><b class="text-base tabular-nums">{{ totalTipeado > 0 ? (cuadra ? '₡0,00' : formatearColones(diferencia)) : '—' }}</b></div>
        </div>
        <p class="mt-2 text-xs font-semibold">Anotó {{ textoCantidades }}. Compare con la cantidad total del papel.</p>
        <p v-if="cuadra" class="mt-1 text-sm font-extrabold">✔ Cuadra: ya puede registrar la entrada.</p>
        <ul v-else class="mt-1 list-disc space-y-1 pl-5 text-xs font-bold">
          <li v-for="a in avisos" :key="a">{{ a }}</li>
        </ul>
        <p v-if="!cuadra" class="mt-2 text-xs"><a :href="urlGuia" target="_blank" rel="noopener" class="font-extrabold text-blue-800 underline">¿Necesita ayuda? Abra la guía paso a paso</a></p>
        <button v-if="parece && !cuadra" type="button" class="mt-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white" @click="form.totalModo = parece">{{ parece === 'con' ? 'Sí, el total de la factura INCLUYE el IVA' : 'Sí, el total de la factura NO incluye el IVA' }}</button>
      </div>

      <div v-if="cuadra" class="rounded-xl border-2 border-blue-300 bg-blue-50 px-3 py-3">
        <p class="text-sm font-extrabold text-blue-900">Antes de registrar: cuente lo que llegó</p>
        <ul class="mt-1 text-sm text-blue-900">
          <li v-for="l in lineas" :key="l.varianteId"><b>{{ textoCantidad(paresDe(l), l.unidad) }}</b> de {{ etiqueta(l) }}<span v-if="contarDe(l) === 'caja'" class="text-xs"> ({{ l.cajas }} cajas × {{ l.porCaja }})</span></li>
        </ul>
        <label class="mt-2 flex items-start gap-2 text-sm font-bold text-blue-900"><input v-model="confirmoConteo" type="checkbox" class="mt-1 h-5 w-5" /><span>Conté la mercadería y llegó esa cantidad (no solo lo que dice el papel).</span></label>
        <label v-if="lineasConDesvio.length" class="mt-2 flex items-start gap-2 text-sm font-bold text-red-800"><input v-model="confirmoDesvio" type="checkbox" class="mt-1 h-5 w-5" /><span>Revisé el costo de {{ lineasConDesvio.map((l) => etiqueta(l)).join(', ') }}: sé que es muy distinto al costo actual y es correcto.</span></label>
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
        <button type="button" class="flex-[2] rounded-xl bg-green-600 px-4 py-3 text-lg font-extrabold text-white hover:bg-green-700 disabled:bg-slate-300" :disabled="enviando || procesandoFoto || !puedeRegistrar" @click="guardar">{{ enviando ? 'Guardando…' : 'REGISTRAR ENTRADA' }}</button>
      </div>
    </div>
    <div v-if="ok" class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-green-100 px-3 py-2">
      <p class="text-base font-bold text-green-800">{{ ok }}</p>
      <button v-if="ultimoComprobante" type="button" class="rounded-xl bg-green-700 px-4 py-2 text-base font-extrabold text-white hover:bg-green-800" @click="emit('imprimir', ultimoComprobante)">IMPRIMIR COMPROBANTE</button>
    </div>

    <div v-if="historial.length" class="mt-4">
      <p class="text-sm font-extrabold text-slate-800">Últimas facturas registradas</p>
      <div v-for="e in historial.slice(0, 10)" :key="e.id" class="mt-1 flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm">
        <span><b>{{ e.proveedor }}</b> · factura {{ e.numeroFactura }} · {{ e.fecha }}<span class="block text-slate-500">{{ textoDeFactura(e) }} · {{ formatearColones(e.monto) }} · {{ e.usuario ?? '' }}</span></span>
        <span class="flex shrink-0 gap-3">
          <button type="button" class="font-bold text-blue-700 underline" @click="emit('imprimir', comprobanteDe(e))">Imprimir</button>
          <button v-if="e.tieneFoto" type="button" class="font-bold text-blue-700 underline" @click="mirar(e)">Ver foto</button>
        </span>
      </div>
    </div>

    <div v-if="verFoto" class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" @click="verFoto = null">
      <p v-if="verFoto.cargando" class="text-lg font-bold text-white">Cargando…</p>
      <img v-else-if="verFoto.foto" :src="verFoto.foto" alt="Foto de la factura" class="max-h-full max-w-full rounded-xl" />
      <p v-else class="text-lg font-bold text-white">Esta factura no tiene foto.</p>
    </div>
  </section>
</template>
