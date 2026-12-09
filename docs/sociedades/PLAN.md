# Dos sociedades en la fábrica — plan (9-dic-2026)

La fábrica factura con dos sociedades. El inventario es el mismo; cambia quién factura.

| | Conejo Dorado SRL | Jojo Socks (Corporación Suddhodani S.A.) |
|---|---|---|
| Cédula | (la de hoy, id `general`) | 3-101-397599 |
| IVA | 13 % | **0 %**: régimen simplificado (distribuidor); confirmado por el usuario |
| Historial existente | **todo** (facturas, asientos, cierres) | empieza en cero |

## Decisiones del usuario
- La sociedad la trae el producto (sugerida) y el vendedor puede cambiarla por línea; queda anotado quién la cambió.
- Un pedido que mezcla sociedades produce **una factura por sociedad** (cada una con su consecutivo, encabezado e IVA).
- Contabilidad separada por sociedad.

## Diseño (mínimo riesgo)
- `emisor_config` y `configuracion_factura` ya tienen PK `id` varchar: `general` = Conejo Dorado, `jojo-socks` = la otra. Se agregan `nombre_corto` e `iva_porcentaje`.
- `productos.sociedad_id` (sugerida, por defecto Conejo Dorado). `pedido_lineas.sociedad_id` (editable) + quién la cambió.
- Pedido: IVA = suma del IVA de cada línea según su sociedad (`pedidos.iva_porcentaje` deja de ser único).
- `facturas.sociedad_id`; `unique(pedido_id)` → `unique(pedido_id, sociedad_id)`; `unique(consecutivo)` → `unique(sociedad_id, consecutivo)`; contador de consecutivos por sociedad.
- `facturarPedido` agrupa líneas por sociedad y emite una factura por cada una (XML con emisor y tarifa de la sociedad, PDF con su encabezado).
- `asientos_contables.sociedad_id` (por defecto Conejo Dorado); `registrarAsientoEnTransaccion` recibe la sociedad.
- Hacienda: **Jojo Socks no emite factura electrónica** (régimen simplificado, sin IVA, el 0 % no lleva código): sus facturas quedan «Sin emisión electrónica» (documento interno). Para una sociedad que sí emita haría falta llave .p12, PIN y credenciales **por sociedad** (secretos `cb-hacienda-*-<sociedad>`).

## Fases
1. **1.63.0** Sociedades configurables, sociedad en productos y líneas, pedido con IVA por línea, una factura por sociedad, PDF/XML por sociedad, asientos etiquetados.
2. Reportes, libro diario/mayor, cierres mensual/fiscal, integridad y períodos cerrados filtrados por sociedad, con selector en el Panel.
3. Facturas manuales, notas de crédito, pagos y cuentas por cobrar por sociedad; secretos de Hacienda por sociedad.

## Aclarado por el usuario (9-dic)
- Ambas sociedades venden **el mismo inventario sin restricción**.
- Jojo Socks es un distribuidor en **régimen simplificado**: sus facturas salen sin IVA, y se cuida **la cantidad que vende** para no salirse del régimen (hay un tope; falta saber cuál). Idea para la fase 2: llevar lo vendido por Jojo Socks en el período contra ese tope y avisar cuando se acerque.

## Estado
- **Fase 1 escrita para la 1.63.0 (commit e268523, todavía sin preparar ni publicar)**, probada en desarrollo de punta a punta (pedido mixto → 2 facturas → cobro por sociedad → anulación una a una).
- Pendiente fase 2 y 3. Los **cobros** ya se asientan por sociedad; los asientos manuales, las facturas manuales y las notas de crédito de facturas manuales siguen en Conejo Dorado hasta la fase 3.

## Pregunta abierta para el contador
Inventario compartido: al vender Jojo Socks, el costo de ventas y la baja de inventario se asientan en **sus** libros aunque el inventario sea de ambas (hoy queda así). Definir si hay una venta o traspaso entre sociedades.
También: confirmar que el régimen simplificado no exige factura electrónica (el usuario dice que no es necesaria) y cuál es el tope del régimen. El costo es el mismo en las dos sociedades; el inventario se descuenta igual.

## Fuera de alcance por ahora
Tiendas (POS) y planilla siguen en Conejo Dorado y no usan sociedades.

## Cambio de diseño (9-dic, a pedido del usuario)
La sociedad se elige **por pedido**, no por producto ni por línea: selector arriba en el pedido del vendedor; administración la cambia al editar o al facturar; las facturas a mano llevan su propio selector. Se quitó la sociedad del producto. Cada pedido produce una sola factura (la base conserva la posibilidad de una por sociedad por compatibilidad).

## Comisiones de vendedores (9-dic)
Fábrica solamente. 3,5 % por colocar (al facturar) + 3,5 % por cobrar (contado: en el acto → 7 %; crédito: con cada recibo, sobre lo cobrado sin IVA). Las gana el vendedor del pedido. Asiento por comisión en la sociedad que facturó (5240 / 2170). Las facturas a mano llevan comisión si se elige el vendedor («Comisión para»); cada vendedor ve las suyas en «Mis comisiones». Pendiente: pagarlas (por ahora el pasivo 2170 queda abierto hasta que se pague por planilla o aparte).
Pago de comisiones: tentativamente con la planilla (el usuario no está seguro). Sin diseñar; ver si cuentan para cargas sociales y renta. Hasta entonces el pasivo 2170 queda abierto.
