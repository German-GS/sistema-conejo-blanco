// Comisiones de los vendedores de la fábrica (no aplica a las tiendas/POS):
//  - 3,5 % por COLOCAR la venta, que se gana al facturar el pedido;
//  - 3,5 % por COBRAR: en un pedido a contado se gana en el mismo momento (por eso 7 % en total); en uno a crédito se
//    gana poco a poco, en proporción a lo que el cliente va pagando (cada recibo de pago).
// Se calculan sobre el subtotal SIN IVA.
export const COMISION_COLOCACION_PORCENTAJE = 3.5;
export const COMISION_COBRO_PORCENTAJE = 3.5;

export type TipoComision = 'colocacion' | 'cobro';
