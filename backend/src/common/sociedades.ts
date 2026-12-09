import { BadRequestException } from '@nestjs/common';

// Las dos sociedades con las que factura la fábrica. El inventario es el mismo; cambia quién factura.
// El id de la sociedad es también el id de su fila en `emisor_config` y `configuracion_factura`:
// 'general' es Conejo Dorado (lo que ya existía), así que todo lo anterior le pertenece sin migrar nada.
// Los POS y las tiendas NO usan sociedades: llevan sus cuentas aparte.
export const SOCIEDAD_PRINCIPAL = 'general';
export const SOCIEDAD_JOJO = 'jojo-socks';

// Datos con los que se siembran las dos sociedades la primera vez. Solo se rellenan campos VACÍOS:
// nunca se pisa lo que administración ya configuró.
export const SOCIEDADES_INICIALES = {
  [SOCIEDAD_PRINCIPAL]: {
    nombreCorto: 'Conejo Dorado',
    razonSocial: 'Conejo Dorado Sociedad de Responsabilidad Limitada',
    nombreComercial: 'Conejo Blanco',
    cedula: '3102672695',
    tipoIdentificacion: '02',
    telefono: '22281319',
    correo: 'conejodorado@yahoo.com',
    otrasSenas: 'Guachipelín de Escazú, del Polideportivo 75 Oeste y 25 Sur',
    ivaPorcentaje: '13.00',
    orden: 0,
  },
  [SOCIEDAD_JOJO]: {
    nombreCorto: 'Jojo Socks',
    razonSocial: 'Corporación Suddhodani S.A.',
    nombreComercial: 'Jojo Socks',
    cedula: '3101397599',
    tipoIdentificacion: '02',
    telefono: '87927569',
    correo: '',
    otrasSenas: 'Guachipelín de Escazú, San José',
    // Régimen simplificado: no cobra IVA (el contador debe confirmar el código que va en la factura electrónica).
    ivaPorcentaje: '0.00',
    orden: 1,
  },
} as const;

export const IDS_SOCIEDADES: string[] = Object.keys(SOCIEDADES_INICIALES);

// Valida el id de sociedad que llega de un formulario o un parámetro; vacío = la principal.
export function sociedadValida(id?: string | null): string {
  const limpio = (id ?? '').trim() || SOCIEDAD_PRINCIPAL;
  if (!IDS_SOCIEDADES.includes(limpio)) throw new BadRequestException(`La sociedad «${limpio}» no existe.`);
  return limpio;
}

// 3102672695 → 3-102-672695 (como se imprime en las facturas).
export const cedulaConGuiones = (c: string): string => (/^\d{10}$/.test(c) ? `${c[0]}-${c.slice(1, 4)}-${c.slice(4)}` : c);
