// Registro de los errores del servidor (respuestas 5xx) para la vista «Errores» del Panel Conejo.
// Vive en memoria: se cuenta desde el último arranque del servicio (Cloud Run lo reinicia cuando no se usa).
// Es idéntico en los tres sistemas (los proyectos son independientes) y tiene pruebas.

export interface ErrorReciente {
  en: string; // ISO
  metodo: string;
  ruta: string;
  estado: number;
  duracionMs: number;
}

export interface GrupoError {
  metodo: string;
  ruta: string;
  estado: number;
  cantidad: number;
  ultimo: string; // ISO
}

export interface RespuestaErrores {
  desde: string; // ISO: desde cuándo se cuenta
  total: number;
  grupos: GrupoError[]; // los más frecuentes primero
  recientes: ErrorReciente[]; // el más reciente primero
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sin consulta (?…) y con los identificadores cambiados por «:id», para agrupar la misma ruta.
// Así nunca se guarda un dato personal que viaje en la dirección.
export function normalizarRuta(ruta: string): string {
  const limpia = ruta.split('?')[0].split('#')[0];
  const partes = limpia.split('/').map((p) => (UUID.test(p) || /^\d+$/.test(p) || /^[0-9a-f]{16,}$/i.test(p) ? ':id' : p));
  return partes.join('/').slice(0, 120) || '/';
}

export class RegistroErrores {
  private readonly recientes: ErrorReciente[] = [];
  private readonly grupos = new Map<string, GrupoError>();
  private total = 0;

  constructor(
    private readonly maxRecientes = 100,
    private readonly maxGrupos = 200,
    private readonly ahora: () => number = Date.now,
    private readonly desde = new Date(ahora()).toISOString(),
  ) {}

  registrar(estado: number, metodo: string, ruta: string, duracionMs: number): void {
    if (estado < 500) return;
    const en = new Date(this.ahora()).toISOString();
    const m = metodo.toUpperCase();
    const r = normalizarRuta(ruta);
    this.total += 1;

    this.recientes.unshift({ en, metodo: m, ruta: r, estado, duracionMs: Math.round(duracionMs) });
    if (this.recientes.length > this.maxRecientes) this.recientes.length = this.maxRecientes;

    const clave = `${m} ${r} ${estado}`;
    const g = this.grupos.get(clave);
    if (g) {
      g.cantidad += 1;
      g.ultimo = en;
    } else if (this.grupos.size < this.maxGrupos) {
      this.grupos.set(clave, { metodo: m, ruta: r, estado, cantidad: 1, ultimo: en });
    }
  }

  resumen(limite = 50): RespuestaErrores {
    const grupos = [...this.grupos.values()].sort((a, b) => b.cantidad - a.cantidad || b.ultimo.localeCompare(a.ultimo)).slice(0, 20);
    return { desde: this.desde, total: this.total, grupos, recientes: this.recientes.slice(0, limite) };
  }
}
