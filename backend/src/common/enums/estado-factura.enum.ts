// Estados posibles de una Factura Electrónica ante Hacienda. Con el
// HaciendaClient en modo NoOp (ver facturacion/noop-hacienda.client.ts),
// el único estado alcanzable hoy es PENDIENTE_ENVIO — los demás quedan
// listos para cuando se conecte el envío real.
export enum EstadoFactura {
  PENDIENTE_ENVIO = 'pendiente_envio',
  ENVIADA = 'enviada',
  ACEPTADA = 'aceptada',
  RECHAZADA = 'rechazada',
  // La sociedad que la emite (Jojo Socks, régimen simplificado) no emite factura electrónica: la factura es un
  // documento interno y nunca se envía a Hacienda.
  NO_APLICA = 'no_aplica',
}
