// Cambios de un gasto con constancia: qué campos cambiaron y cómo se anotan (antes → después) en la actividad de la tienda.

export interface DatosGasto {
  categoria: string;
  proveedor: string;
  numeroFactura: string;
  fechaFactura: string | null;
  monto: number;
  descripcion: string;
}

export interface CambioGasto {
  campo: string;
  antes: string;
  despues: string;
}

const ETIQUETAS: Record<keyof DatosGasto, string> = {
  categoria: 'tipo',
  proveedor: 'proveedor',
  numeroFactura: 'factura',
  fechaFactura: 'fecha de la factura',
  monto: 'monto',
  descripcion: 'descripción',
};

function texto(campo: keyof DatosGasto, v: string | number | null, nombreCategoria: (c: string) => string): string {
  if (v === null || v === '') return '(vacío)';
  if (campo === 'categoria') return nombreCategoria(String(v));
  if (campo === 'monto') return `₡${Number(v).toLocaleString('es-CR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  return String(v);
}

export function cambiosDeGasto(antes: DatosGasto, despues: DatosGasto, nombreCategoria: (c: string) => string = (c) => c): CambioGasto[] {
  const out: CambioGasto[] = [];
  for (const campo of Object.keys(ETIQUETAS) as Array<keyof DatosGasto>) {
    const a = antes[campo] ?? null;
    const d = despues[campo] ?? null;
    const igual = campo === 'monto' ? Math.round(Number(a) * 100) === Math.round(Number(d) * 100) : (a ?? '') === (d ?? '');
    if (!igual) out.push({ campo: ETIQUETAS[campo], antes: texto(campo, a, nombreCategoria), despues: texto(campo, d, nombreCategoria) });
  }
  return out;
}

export function detalleDeCorreccion(tienda: string, factura: string, cambios: CambioGasto[], motivo: string): string {
  const partes = cambios.map((c) => `${c.campo}: «${c.antes}» → «${c.despues}»`).join('; ');
  return `Gasto de ${tienda} (factura ${factura}) corregido — ${partes}. Motivo: ${motivo}`;
}
