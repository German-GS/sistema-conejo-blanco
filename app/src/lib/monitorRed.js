// Vigilancia de la conexión de la caja. Cada pocos segundos sondea al servidor y lleva la cuenta de lo que no llega. Así se puede saber si de verdad
// se cortó la comunicación (y cuánto duró), en vez de suponerlo porque algo llegó tarde. Tres situaciones distintas, tres anotaciones:
//   · internet_caido  → varios sondeos seguidos sin respuesta: se cortó la comunicación. Dice si es el internet o si es solo nuestro servidor
//                       (se comprueba con una segunda dirección: las pantallas de la propia caja).
//   · caja_detenida   → la caja dejó de correr un rato (se colgó, la computadora se durmió, la ventana quedó oculta o se cerró): los sondeos no
//                       fallaron, simplemente no se hicieron.
//   · red_resumen     → resumen de cada hora (sondeos enviados y perdidos, y la demora). No se muestra en Actividad.
// Todo se anota con registrarActividad, que funciona sin internet y se envía cuando vuelve.
export const CADA_MS = 10_000; // un sondeo cada 10 s
export const TIEMPO_MAXIMO_MS = 6_000; // sin respuesta en 6 s = perdido
export const FALLAS_PARA_CAIDA = 3; // 3 seguidos (unos 30 s) = se cortó la comunicación
const HUECO_DETENIDA_MS = 45_000; // más de 45 s sin correr (con el ciclo de 10 s) = la caja se detuvo
const HUECO_APAGADA_MS = 30 * 60_000; // más de 30 min = la caja estaba cerrada o apagada: es normal, no se anota

const dos = (n) => String(n).padStart(2, '0');
const horaTexto = (t) => {
  const d = new Date(t);
  return `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
};
const claveHora = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}`;
};
export function duracionTexto(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${s % 60 ? ` ${s % 60} s` : ''}`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

// Recibe todo lo de afuera por parámetro para poder probarlo con un reloj falso.
//   sondear(n) → { ok, ms }                       sondeo al servidor
//   comprobarInternet() → boolean                 segunda dirección (para saber si el culpable es el internet o el servidor)
//   registrar(tipo, detalle)                      anota en Actividad
//   fijarEnLinea(estaEnLinea)                     avisa al resto de la caja
//   leerLatido() / guardarLatido(t)               última vez que la caja estuvo corriendo (sobrevive a recargar la página)
//   estaOculta()                                  si la ventana está oculta
export function crearMonitorRed({ ahora = Date.now, sondear, comprobarInternet, registrar, fijarEnLinea, leerLatido = () => null, guardarLatido = () => {}, estaOculta = () => false }) {
  let n = 0;
  let ultimoTick = leerLatido();
  let ocultaEnHueco = false;
  let fallosSeguidos = 0;
  let primerFallo = null;
  let causa = null; // se fija al llegar a FALLAS_PARA_CAIDA
  let hora = null;
  let est = { enviados: 0, perdidos: 0, msTotal: 0, msOk: 0, msMax: 0 };

  function cerrarHora() {
    if (hora && est.enviados) {
      const medio = est.msOk ? Math.round(est.msTotal / est.msOk) : 0;
      const pct = est.enviados ? ((est.perdidos * 100) / est.enviados).toFixed(1).replace('.', ',') : '0';
      registrar('red_resumen', `Sondeos de la hora ${hora.slice(11)}:00: ${est.enviados} enviados, ${est.perdidos} sin respuesta (${pct} %), ${medio} ms de promedio, ${est.msMax} ms de máximo [e=${est.enviados} p=${est.perdidos} m=${medio} x=${est.msMax} h=${hora}]`);
    }
    est = { enviados: 0, perdidos: 0, msTotal: 0, msOk: 0, msMax: 0 };
  }

  async function tick() {
    const t = ahora();
    if (estaOculta()) ocultaEnHueco = true;
    // ¿La caja estuvo detenida? Entre un ciclo y el siguiente deberían pasar unos 10 s.
    if (ultimoTick !== null) {
      const hueco = t - ultimoTick;
      if (hueco > HUECO_DETENIDA_MS && hueco <= HUECO_APAGADA_MS) {
        registrar('caja_detenida', `La caja estuvo detenida ${duracionTexto(hueco)} (de ${horaTexto(ultimoTick)} a ${horaTexto(t)})${ocultaEnHueco ? ': la ventana estuvo oculta en ese rato' : ''} [d=${Math.round(hueco / 1000)} o=${ocultaEnHueco ? 1 : 0}]`);
      }
      if (hueco > HUECO_DETENIDA_MS) ocultaEnHueco = false;
    }
    ultimoTick = t;
    guardarLatido(t);

    const h = claveHora(t);
    if (hora !== null && h !== hora) cerrarHora();
    hora = h;

    n += 1;
    const r = await sondear(n);
    est.enviados += 1;
    if (r.ok) {
      est.msTotal += r.ms;
      est.msOk += 1;
      est.msMax = Math.max(est.msMax, r.ms);
      if (causa !== null) {
        const dur = ahora() - primerFallo;
        registrar('internet_caido', `${causa === 'internet' ? 'Se fue el internet' : 'Se cortó la comunicación con el servidor (el internet funcionaba)'} durante ${duracionTexto(dur)} (de ${horaTexto(primerFallo)} a ${horaTexto(ahora())}): ${fallosSeguidos} sondeos sin respuesta [d=${Math.round(dur / 1000)} p=${fallosSeguidos} k=${causa}]`);
        cerrarHora(); // el resumen de lo medido hasta aquí sale de una vez, para que el porcentaje perdido no tarde una hora en aparecer
      }
      if (fallosSeguidos > 0) fijarEnLinea(true);
      fallosSeguidos = 0;
      primerFallo = null;
      causa = null;
    } else {
      est.perdidos += 1;
      if (fallosSeguidos === 0) primerFallo = t;
      fallosSeguidos += 1;
      if (fallosSeguidos >= 2) fijarEnLinea(false);
      if (fallosSeguidos === FALLAS_PARA_CAIDA) causa = (await comprobarInternet()) ? 'servidor' : 'internet';
    }
  }

  // Al salir de la caja a propósito (por ejemplo, ir al Panel) no es un cuelgue: se olvida el latido. Al volver a entrar, se vuelve a leer el guardado
  // (que solo existe si la página anterior se cerró o se recargó sin avisar).
  const detener = () => {
    ultimoTick = null;
    ocultaEnHueco = false;
    guardarLatido(null);
  };
  const arrancar = () => {
    ultimoTick = leerLatido();
  };

  return { tick, cerrarHora, detener, arrancar, estado: () => ({ fallosSeguidos, enCaida: causa !== null, enviadosHora: est.enviados, perdidosHora: est.perdidos }) };
}
