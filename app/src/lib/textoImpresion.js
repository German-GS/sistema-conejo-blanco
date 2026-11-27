// Texto para la impresora de tiquetes. La impresora de la tienda (Windows XP) usa su propia letra y su propia tabla de caracteres, y las
// tildes, la ñ y algunos símbolos salen como otro carácter («Cédula» → «C8dula», «·» → «,»). Sin tildes y solo con ASCII sale igual en
// cualquier impresora. Cada letra con tilde da una sola letra (el largo no cambia), así que las columnas alineadas con espacios no se corren.
const MAPA = { '·': '-', '•': '-', '—': '-', '–': '-', '−': '-', '×': 'x', '«': '"', '»': '"', '“': '"', '”': '"', '‘': "'", '’': "'", '…': '.', '→': '-', '₡': 'C', '¿': '?', '¡': '!', 'º': 'o', 'ª': 'a', ' ': ' ' };

export function aAscii(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x00-\x7F]/g, (c) => MAPA[c] ?? '?');
}

// Pasa a ASCII todo el texto de lo que está por imprimirse (el tiquete, la nota, el cierre…): lo que se ve en pantalla no cambia.
export function normalizarParaImpresora(raiz) {
  if (!raiz) return;
  const recorrido = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let n = recorrido.nextNode(); n; n = recorrido.nextNode()) {
    const limpio = aAscii(n.nodeValue);
    if (limpio !== n.nodeValue) n.nodeValue = limpio;
  }
}
