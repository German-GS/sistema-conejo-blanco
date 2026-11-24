// Libro propio de cada tienda: sus cuentas y cómo se consolidan en el libro de la empresa.
//
// Cada asiento de la tienda se graba en la misma transacción que su asiento en el libro de la empresa.
// Las cuentas de la tienda no cambian el plan de cuentas de la empresa: cada una se traduce a una cuenta existente.
// Los cobros con tarjeta, SINPE y transferencia y los depósitos llevan la cuenta de la empresa que indica el medio
// (cuenta bancaria), por eso esas líneas van con `cuentaEmpresa`.

export const CUENTA_TIENDA = {
  GAVETA: '1110', // efectivo de la caja
  COBROS_ELECTRONICOS: '1120', // tarjeta, SINPE y transferencia cobrados en caja
  BANCOS_TIENDA: '1130', // depósitos llevados al banco
  VENTAS: '4100',
  SOBRANTES: '4200',
  FALTANTES: '5440',
  GASTO_LIMPIEZA: '5911',
  GASTO_SERVICIOS: '5912',
  GASTO_TRANSPORTE: '5913',
  GASTO_PAPELERIA: '5914',
  GASTO_OTROS: '5915',
  SALDOS_CLIENTES: '2600', // notas de crédito de la tienda por aplicar (saldo a favor del cliente)
} as const;

export interface CuentaTienda {
  codigo: string;
  nombre: string;
  naturaleza: 'deudora' | 'acreedora';
  // Cuenta de la empresa a la que se consolida. null = la indica cada asiento (cuenta bancaria).
  cuentaEmpresa: string | null;
}

export const CUENTAS_TIENDA: Record<string, CuentaTienda> = {
  '1110': { codigo: '1110', nombre: 'Gaveta (efectivo de caja)', naturaleza: 'deudora', cuentaEmpresa: '1100' },
  '1120': { codigo: '1120', nombre: 'Cobros con tarjeta, SINPE y transferencia', naturaleza: 'deudora', cuentaEmpresa: null },
  '1130': { codigo: '1130', nombre: 'Depósitos a banco', naturaleza: 'deudora', cuentaEmpresa: null },
  '4100': { codigo: '4100', nombre: 'Ventas de la caja', naturaleza: 'acreedora', cuentaEmpresa: '4100' },
  '4200': { codigo: '4200', nombre: 'Sobrantes de caja', naturaleza: 'acreedora', cuentaEmpresa: '4200' },
  '5440': { codigo: '5440', nombre: 'Faltantes de caja', naturaleza: 'deudora', cuentaEmpresa: '5440' },
  '5911': { codigo: '5911', nombre: 'Gasto: limpieza', naturaleza: 'deudora', cuentaEmpresa: '5900' },
  '5912': { codigo: '5912', nombre: 'Gasto: servicios', naturaleza: 'deudora', cuentaEmpresa: '5900' },
  '5913': { codigo: '5913', nombre: 'Gasto: transporte', naturaleza: 'deudora', cuentaEmpresa: '5900' },
  '5914': { codigo: '5914', nombre: 'Gasto: papelería', naturaleza: 'deudora', cuentaEmpresa: '5900' },
  '5915': { codigo: '5915', nombre: 'Gasto: otros', naturaleza: 'deudora', cuentaEmpresa: '5900' },
  '2600': { codigo: '2600', nombre: 'Notas de crédito por aplicar', naturaleza: 'acreedora', cuentaEmpresa: '2600' },
};

// Categorías que puede escoger quien registra un gasto de la tienda.
export const CATEGORIAS_GASTO = ['5911', '5912', '5913', '5914', '5915'] as const;

export interface LineaTienda {
  cuenta: string;
  debe?: number;
  haber?: number;
  // Cuenta de la empresa para esta línea. Obligatoria si la cuenta de la tienda no tiene una fija (cuentaEmpresa null).
  cuentaEmpresa?: string;
}

export interface LineaEmpresa {
  codigoCuenta: string;
  debe?: number;
  haber?: number;
}

const cent = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

// Valida las líneas de un asiento de la tienda y devuelve las líneas para el libro de la empresa.
// Lanza un error con el motivo si una cuenta no existe, falta la cuenta de la empresa o el asiento no cuadra.
export function consolidarLineas(lineas: LineaTienda[]): LineaEmpresa[] {
  if (lineas.length < 2) throw new Error('Un asiento de la tienda necesita al menos dos líneas.');
  let debe = 0;
  let haber = 0;
  const empresa: LineaEmpresa[] = [];
  for (const l of lineas) {
    const cuenta = CUENTAS_TIENDA[l.cuenta];
    if (!cuenta) throw new Error(`La cuenta ${l.cuenta} no existe en el libro de la tienda.`);
    const d = cent(Number(l.debe ?? 0));
    const h = cent(Number(l.haber ?? 0));
    if (d < 0 || h < 0 || (d > 0 && h > 0) || (d === 0 && h === 0)) throw new Error(`Cada línea debe tener un debe o un haber (cuenta ${l.cuenta}).`);
    const codigoEmpresa = l.cuentaEmpresa ?? cuenta.cuentaEmpresa;
    if (!codigoEmpresa) throw new Error(`La cuenta ${l.cuenta} necesita la cuenta de la empresa que le corresponde.`);
    debe = cent(debe + d);
    haber = cent(haber + h);
    empresa.push({ codigoCuenta: codigoEmpresa, debe: d || undefined, haber: h || undefined });
  }
  if (debe !== haber) throw new Error(`El asiento de la tienda no cuadra: debe ${debe} ≠ haber ${haber}.`);
  return empresa;
}
