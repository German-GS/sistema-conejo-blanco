# Registro de cambios — Sistema Conejo Blanco

Versionado `MAYOR.MENOR.PARCHE`:
- **PARCHE** (1.0.1): se corrige un error o se hace un ajuste pequeño.
- **MENOR** (1.1.0): se agrega una función nueva y todo lo anterior sigue igual.
- **MAYOR** (2.0.0): un cambio grande que modifica cómo se trabaja.

La versión se cambia en `app/package.json` y `backend/package.json` (el pie de página y el panel del sistema la leen solos).

## 1.63.0 — 9 dic 2026 — La fábrica factura con dos sociedades (fase 1)
- **Dos sociedades:** Conejo Dorado SRL (IVA 13 %, todo lo anterior) y Jojo Socks (Corporación Suddhodani S.A., régimen simplificado: sin IVA). El inventario es el mismo; cambia quién factura. Solo la fábrica: las tiendas (POS) no cambian.
- **Sociedad por pedido:** arriba del pedido nuevo hay un selector «Facturar con» (Conejo Dorado / Jojo Socks); el pedido completo se factura con la que elija el vendedor y el IVA se calcula con su tarifa. Administración puede cambiarla al editar el pedido y también al facturar (según lo que llegó; queda en la bitácora del pedido). Los productos no cambian.
- **Facturas a mano:** también llevan su selector «Factura de» (encabezado, consecutivo, cédula y asientos de la sociedad elegida). Jojo Socks no admite IVA en sus líneas.
- **Facturas y notas de crédito:** cada factura sale con el consecutivo, la cédula de emisor, el IVA y el encabezado de su sociedad (Jojo Socks usa su propia terminal). Anular una factura (nota de crédito, también las de facturas a mano) sale de la misma sociedad y devuelve solo lo que facturó.
- **Contabilidad etiquetada:** cada asiento guarda su sociedad (los anteriores y los de las tiendas quedan en Conejo Dorado); los cobros se asientan en la sociedad de cada factura y las reversas heredan la del original. Los reportes y cierres por sociedad siguen en la fase 2.
- **Facturación electrónica y Configuración:** pestañas por sociedad con sus datos de emisor, IVA, sucursal y terminal; el encabezado de factura es por sociedad. Jojo Socks (régimen simplificado) **no emite factura electrónica**: sus facturas y notas de crédito quedan en estado «Sin emisión electrónica» (documento interno, con su consecutivo), no se envían a Hacienda ni piden llave, CABYS ni conexión. Se puede cambiar con la casilla «Emite factura electrónica a Hacienda» de cada sociedad. Si una sociedad que sí emite aún no tiene su llave, sus facturas quedan «pendientes de envío» (no se firman con la llave de otra).
- Facturas: columna y filtro por sociedad (también en el Excel).
- Base de datos: columnas nuevas con valor por defecto («general» = Conejo Dorado) y la factura pasa de «un pedido, una factura» a «un pedido, una factura por sociedad» (compatible con la versión anterior).
- **Comisiones de vendedores (solo la fábrica):** 3,5 % por colocar la venta, que se gana al facturar el pedido, y 3,5 % por cobrarla: en un pedido a contado se gana en el acto (7 % en total) y en uno a crédito con cada recibo de pago, en proporción a lo cobrado. Se calculan sobre el subtotal sin IVA y las gana el vendedor del pedido. Cada comisión genera su asiento (gasto «Comisiones de ventas» contra «Comisiones de vendedores por pagar», en la sociedad que facturó); al anular la factura o el recibo de pago se anula y se reversa. Nueva pantalla Contabilidad → Comisiones: totales por vendedor, detalle por factura y recibo, filtros por período y sociedad, y Excel. Rige para las facturas y recibos nuevos (no se recalcula lo anterior); las facturas hechas a mano no generan comisión.
- Cuentas nuevas en el catálogo: 2170 Comisiones de Vendedores por Pagar y 5240 Comisiones de Ventas.

## 1.62.1 — 9 dic 2026 — Filtros del Panel en tablet: campos separados y sin encimarse
- En las barras de filtros del Panel (Ventas, Gastos, Entradas por factura, etc.) los campos de fecha, tienda y botones se pegaban y casi se montaban unos sobre otros en tablet. Ahora los campos no se encogen, tienen más espacio entre sí (20 px) y, si no caben, pasan a la línea de abajo.

## 1.62.0 — 9 dic 2026 — Corregir entradas por factura, validaciones de cantidad/unidad/costo y SINPE con referencia de hoy
- **Panel de tiendas → Inventario → Entradas por factura:** botón **Corregir cantidades y costos** (solo administración). Cambia la cantidad y el costo de cada producto; si cambia la cantidad, el costo por unidad se ajusta solo para que el total de la línea siga igual. Exige que los productos sigan sumando el total de la factura y pide el **motivo**.
  Al guardar se rebaja o suma el inventario con un movimiento del kardex, se recalcula el costo promedio (si nadie lo movió con otra compra), se guarda lo que había antes («antes: 60», «antes: ₡548,67») y queda anotado en **Actividad** y en la bitácora. No deja rebajar más de lo que hay hoy en la tienda.
- **Entrada por factura en la caja:**
  - Cada producto muestra en qué unidad se cuenta («SE CUENTA EN PARES») y avisa si una prenda que se vende de una en una (boxer, camiseta…) está en pares.
  - Nueva forma de contar **«Cajas o paquetes»**: «12 cajas × 3 por caja = 36». Evita confundir cajas con pares.
  - **Aviso de costo raro:** si el costo por unidad es 30 % o más distinto al costo actual de la tienda, avisa en rojo (casi siempre es cantidad o unidad mal anotada) y pide confirmar.
  - **Antes de registrar**, muestra lo que se va a sumar y pide marcar «Conté la mercadería y llegó esa cantidad».
- **SINPE con comprobante de hoy:** la referencia de SINPE Móvil trae la fecha y la hora del pago. La caja ahora **exige** la referencia y avisa si es de otro día o si ya está en otro tiquete. El servidor marca el tiquete para revisar (pestaña Vigilancia) si la referencia falta, es de otro día o se repite.
- **La sesión de la tienda ya no vence en medio del turno.** Antes duraba 8 horas desde que se entraba; si el turno era más largo, la sesión vencía con la caja abierta y la terminal dejaba de enviar ventas y el cierre hasta confirmar la contraseña (el 8 de diciembre el cierre llegó al servidor a la mañana siguiente). Para las cuentas de tienda ahora dura al menos 16 horas.
- Se agregan columnas opcionales a las entradas por factura (`corregida_en`, motivo y valores originales); lo anterior sigue funcionando igual.

## 1.61.0 — 8 dic 2026 — Botón «Editar» en Gastos de tienda, con el antes y el después anotados
- **Panel de tiendas → Gastos de tienda:** cada gasto con constancia tiene un botón **Editar** (solo para quien gestiona el POS). Permite corregir descripción, proveedor, número y fecha de la factura, monto y tipo.
- **Siempre pide el motivo** de la corrección y deja anotado en **Actividad** lo que había antes y lo que quedó después («Gasto corregido»), con quién lo corrigió y cuándo.
- Solo se pueden corregir los gastos «solo constancia»; no toca asientos ni el efectivo esperado del cierre (esos gastos no los tienen). La caja de la tienda no cambia.

## 1.60.0 — 5 dic 2026 — Cobro sin medio de pago marcado de antemano, voucher obligatorio y pestaña «Vigilancia de caja»
- **El cobro ya no abre con «Efectivo» marcado.** Hay que tocar cómo paga el cliente. Antes, si el cliente pagaba con tarjeta y se confirmaba rápido, el cobro quedaba como efectivo (varias de las anulaciones de estos días fueron por eso). La pantalla tiene los pasos numerados (1. cómo paga, 2. los datos) y, mientras no se elija, un aviso amarillo explica qué hacer.
- **El botón de confirmar dice el medio elegido**: «CONFIRMAR COBRO EN TARJETA», para que se vea antes de tocarlo.
- **Efectivo:** hay que escribir cuánto dieron (o tocar «Exacto»). **Tarjeta:** el número del voucher es obligatorio; si ese voucher ya está en otro tiquete vigente se pregunta «¿Está bien así?». También vale en el pago dividido. SINPE y transferencia siguen con comprobante opcional.
- **El servidor marca el tiquete para revisar** («Revisar:» en el detalle) si una tarjeta llega sin voucher o con un voucher ya usado en otro tiquete de la tienda en los últimos 30 días (por ejemplo, si el cobro se hizo sin internet o con una terminal sin actualizar).
- **Panel → Panel de tiendas → «Vigilancia de caja» (nueva):** avisos de qué mirar, todas las anulaciones con el tiquete que las reemplazó (mismos productos) y si el cambio fue de efectivo a tarjeta, las formas de pago corregidas, los días con 3 o más anulaciones y la lista de vouchers de tarjeta con descarga en CSV para compararla con el reporte del datáfono. Es solo lectura.
- **Al anular un tiquete:** si el motivo parece un error de forma de pago y la caja sigue abierta, se sugiere usar «Corregir forma de pago» (el tiquete se queda igual y queda anotado el antes y el después). Hay botones con los motivos de siempre y el campo pide también quién lo pidió.
- **Nota técnica:** sin cambios en la base de datos. Nuevo `GET /pos/vigilancia` (permiso `pos.ver`). Las ventas que ya estaban en la cola de una terminal sin actualizar se aceptan igual (el servidor solo las marca).

## 1.59.0 — 3 dic 2026 — Entrada por factura: se elige la unidad y qué número se copia, y las preguntas del IVA quedan separadas
- **Cada producto de la factura se anota en dos pasos claros.** **A. ¿Cuántos llegaron?**: se elige cómo los cuenta el papel, «Pares/Piezas…» (la unidad del producto) o «Docenas», y la caja muestra «= 60 pares». **B. ¿Qué número copia del papel?**: «El total de la línea» o «El precio de 1 unidad» (para lo que viene por unidad, como boxers o ropa interior). La caja saca el costo de 1 unidad sin IVA en cualquiera de los dos casos.
- **Etiqueta de color en cada número:** «precio CON IVA» (amarillo) o «precio SIN IVA» (verde), según lo que se contestó arriba.
- **Se quitó el aviso «primero elija arriba» dentro del campo.** Ahora, si falta decir si los precios traen IVA, la línea muestra un aviso claro que explica dónde.
- **El paso 1 se separa en dos preguntas con título:** «Pregunta 1, los precios de los PRODUCTOS (cada renglón)» y «Pregunta 2, el TOTAL de toda la factura (el número del final del papel)». Antes los dos pares de botones parecían preguntar lo mismo.
- **El IVA propio de un producto** (1 %, 2 %, 4 %) queda escondido tras «Este producto lleva otro IVA» para no estorbar.
- La guía paso a paso se actualizó con estos textos.
- **Nota técnica:** solo pantalla de la caja; el servidor recibe los mismos datos (cantidad y costo por unidad). Un borrador viejo con el costo escrito a mano se pasa solo a «precio de 1 unidad».

## 1.58.1 — 3 dic 2026 — Formulario de producto nuevo: los tres precios alineados
- **Los campos «Precio 2 · promoción», «Promoción desde» y «Precio 3 · mayorista» quedan alineados en una sola fila**, con las etiquetas en una línea, y la lista de «Promoción desde» ya no se corta («3 o más» en vez de «3 unidades o má…»). Debajo, una frase aclara que el precio 2 y el 3 son opcionales y que sin ellos el producto se vende siempre al precio 1.
- **Nota técnica:** solo diseño de la pantalla; sin cambios en el servidor ni en la base de datos.

## 1.58.0 — 3 dic 2026 — Listas de precio 1, 2 y 3 y promoción «desde N unidades» para los productos propios de la tienda
- **Producto nuevo desde la caja con las 3 listas de precio.** El formulario «Crear como producto nuevo» ahora pide el **precio 1** (al detalle), y opcionalmente el **precio 2** (promoción) con **desde cuántas unidades del mismo código rige** (2, 3, 4, 5, 6, 9 o 12) y el **precio 3** (mayorista). El precio 2 y el 3 no pueden ser mayores que el 1. Si se anotan, el producto entra solo en la promoción y en el mayoreo. Siguen valiendo las reglas de antes: son productos exclusivos de la tienda y el código no puede empezar con letras de la fábrica.
- **La promoción ya no empieza siempre en 3.** Cada producto tiene su propio mínimo (3 por defecto, 6 u otra cantidad): la caja lo usa para cobrar y para avisar cuántas faltan, y el servidor lo usa para validar la venta. En Panel de tiendas → Inventario → Productos y precios hay una columna nueva **«Promo desde»** para cambiarlo en cualquier producto (también en los de la fábrica, que además se pueden marcar o desmarcar para promoción y mayoreo en las columnas que ya existían). Con tantos productos, esa tabla muestra las primeras 300 filas que coinciden y avisa para usar Buscar o los filtros.
- **Arreglo:** al registrar una entrada por factura, si Alejandra anotaba un precio 2 o 3 en un producto que no lo tenía, el precio se guardaba pero **nunca se cobraba**, porque el producto no estaba marcado para promoción o mayoreo. Ahora, al anotar por primera vez un precio 2 o 3, el producto se marca solo. Si el producto ya tenía ese precio y la oficina lo había desmarcado a propósito, no se toca. (Los productos que ya tienen precio 2 o 3 sin marca se siguen marcando en Productos y precios.)
- **Nota técnica:** columna nueva `variantes_producto.promo_minimo` (entero, 3 por defecto; se crea sola y es compatible con la versión anterior). El catálogo de la caja trae `promoMinimo` por producto. Las cajas deben recargar con F5.

## 1.57.0 — 3 dic 2026 — Botón de ayuda con la guía paso a paso en la entrada por factura
- **Botón «? Ayuda: guía paso a paso con fotos»** arriba de la entrada por factura de la caja. Abre en otra pestaña la guía de «Cómo registrar una factura de compra»: los 6 pasos con fotos de la pantalla, el ejemplo del recibo de Las Medias con la tabla de sus productos y una tabla de «qué hacer si no cuadra». Se puede imprimir (Ctrl + P) y se cierra la pestaña para volver a la caja.
- **También hay enlaces a la guía** dentro del resumen «¿Cómo se hace?» y en el cuadro de revisión cuando la factura no cuadra («¿Necesita ayuda? Abra la guía paso a paso»).
- **Nota técnica:** la guía es un archivo de la propia app (`/guias/registrar-factura-de-compra.html`), sin cambios en el servidor ni en la base de datos. Necesita internet para abrirse (como cualquier página de la app que no se haya visto antes).

## 1.56.1 — 3 dic 2026 — Campos de pares y docenas más anchos en la entrada por factura
- **Los campos «Pares» y «o docenas» de cada producto se ensancharon** y tienen la letra más grande: en la computadora de la tienda se cortaban los números de 3 cifras («12C» en vez de 120).
- **Nota técnica:** solo diseño de la pantalla; sin cambios en el servidor ni en la base de datos.

## 1.56.0 — 3 dic 2026 — Entrada por factura rediseñada: se copia lo que dice el papel y la caja hace las cuentas del IVA
- **Por qué:** la gente se equivocaba con el monto: anotaba el «Total a pagar» (con IVA) donde se pide el total sin IVA, o sacaba el costo sin IVA a mano restando el 13 % (× 0,87) en vez de dividiendo entre 1,13, y la factura no cuadraba por unos pocos colones.
- **Tres pasos en la pantalla:** «1 · La factura» (proveedor, número, fecha, cómo trae los precios el papel y el total), «2 · Los productos» y «3 · Revisar antes de registrar».
- **Se elige cómo trae los precios el papel** (hay que escoger siempre, no queda una opción por defecto): **con IVA incluido** (recibos y tiquetes) o **sin IVA** (facturas electrónicas). Y el IVA de la factura (13, 4, 2, 1 o 0 %), que se puede cambiar producto por producto.
- **Se copia el total del papel y se marca cuál es:** «Es el total CON IVA» («Total a pagar») o «Es el total SIN IVA» («Subtotal», «Total gravado»). Debajo la caja muestra lo que equivale (sin IVA · IVA · con IVA), así se ve enseguida si el número tiene sentido. Al registrar se guarda siempre el total sin IVA.
- **Cada producto se anota con el total de la línea del papel**, no con el costo: la caja saca sola el **costo por par sin IVA** (dividiendo entre 1,13 si el papel trae IVA incluido) y lo muestra. Hay un campo «o docenas» (1 docena = 12 pares) que llena los pares solo. Todavía se puede escribir el costo por par a mano («Escribir el costo por par a mano») y volver («Mejor copiar el total de la línea»).
- **El paso 3 compara «El papel dice» contra «El sistema suma» y la diferencia**, en la misma forma (con o sin IVA) en que se copió el total, y dice qué revisar: falta el total de alguna línea, faltan o sobran colones («¿se le quedó algún producto?», «revise las cantidades, una docena son 12 pares»), y cuando el número del total parece ser la otra forma del total avisa «parece ser el Total a pagar (CON IVA)» con un botón **«Sí, es el total CON IVA»** que lo corrige. Muestra también cuántos pares anotó para compararlos con el papel. Verde = cuadra, ámbar = falta algo, rojo = suman de más.
- **Queda constancia:** la nota de la factura agrega solita «Costos sacados de precios con IVA incluido (÷ 1,13)» y «Total con IVA del papel: ₡…» cuando corresponde.
- **No cambia:** el servidor sigue exigiendo que la suma de los productos sea igual al total sin IVA (con la misma tolerancia), el costo promedio, los precios, el comprobante ni el inventario. Un borrador a medias de antes sigue funcionando (en «costo a mano»).
- **Nota técnica:** sin cambios en la base de datos ni en el servidor; las cuentas están en `app/src/lib/iva.js` con pruebas con los números reales del recibo de Las Medias.

## 1.55.1 — 3 dic 2026 — Códigos de la fábrica reservados al crear productos en la caja
- **Al crear un producto nuevo desde la caja, el código no puede empezar con letras de la fábrica** (KW, NK, NKR, KS, SD, NR, JJ, JK, ASA, CB… 52 grupos de letras, más las de cualquier producto general que exista en el catálogo): se pueden usar otras letras o solo números. La caja lo marca en rojo apenas se escribe y el servidor lo vuelve a comprobar. Así Alejandra no puede crear ni confundir códigos de la fábrica; sus productos son siempre exclusivos de su tienda.
- **Tampoco se puede crear un código que ya exista aunque se escriba distinto** («A 001» = «A001» = «a-001»; antes solo comparaba mayúsculas).
- **Lo demás de la 1.55.0 no se publicó**: la carga del catálogo de la fábrica (hecha y deshecha en producción el 3-dic; solo vive en la base de pruebas local para analizarla), los precios 2 y 3 y la promoción «desde N unidades» en el producto nuevo, y la columna «Promo desde» quedaron guardados en la rama `funciones-precios-promo` hasta decidir cómo manejar el inventario de la fábrica y las tiendas.
- **Nota técnica:** sin cambios en la base de datos. El catálogo de la caja trae `prefijosFabrica` (las letras reservadas).

## 1.55.0 — NO PUBLICADA (sus funciones están guardadas en la rama `funciones-precios-promo`; el filtro de códigos salió en la 1.55.1) — 3 dic 2026 — Códigos de la fábrica protegidos, precios 2 y 3 al crear productos en la caja y promoción «desde N unidades»
- **Catálogo de la fábrica cargado (sin existencias).** Se cargaron en el catálogo general **1.538 productos** de la lista de ítems de Alegra de Conejo Dorado: código, descripción, CABYS, precio de mayoreo (el «Precio base» sin IVA) y costo inicial, todos con **existencia 0** y **sin precios de tienda** (por eso no se pueden vender en ninguna caja hasta ponerles precio). Los 62 inactivos de Alegra quedaron inactivos. No se cargaron los servicios (alquiler, correduría, transporte, sublimado, descuentos) ni la materia prima por kilo (nylon y algodón). Los 133 códigos que ya existían en Blanco (130 exclusivos de Soxlandia y los 3 JK) **no se tocaron**: ni sus productos, ni sus precios, ni sus existencias, ni las de ninguna tienda. Cada producto cargado dice en su historial «Cargado desde la lista de ítems de Alegra de la fábrica (3-dic-2026)». Ahora Alejandra los encuentra al buscar en la entrada por factura, para meter la mercadería que le llega de la fábrica.
- **Los códigos de la fábrica quedan reservados en la caja.** Al crear un producto nuevo desde la caja, el código **no puede empezar con letras de la fábrica** (KW, NK, NKR, KS, SD, NR, JJ, JK, ASA, CB… 52 grupos de letras, más las de cualquier producto general que exista en el catálogo): puede usar otras letras o solo números. Tampoco se puede crear un código que ya exista aunque se escriba distinto («A 001» = «A001» = «a-001»). La caja avisa en rojo apenas se escribe y el servidor lo vuelve a comprobar. Así Alejandra no puede crear ni confundir códigos de la fábrica ni sus precios de mayoreo (los productos que ella crea son siempre exclusivos de su tienda).
- **Precios 1, 2 y 3 al crear un producto en la caja.** El formulario de «producto nuevo» ahora pide además el **precio 2 (promoción)**, **desde cuántas unidades rige** (2, 3, 4, 5, 6, 9 o 12) y el **precio 3 (mayorista)**. El precio 2 y el 3 no pueden ser mayores que el 1.
- **Promoción «desde N unidades» por producto.** Antes la promoción (precio 2) empezaba siempre en 3 unidades del mismo código. Ahora cada producto tiene su propio mínimo (3 por defecto, 6 u otra cantidad): la caja lo usa para cobrar y para avisar cuántas faltan, y el servidor lo usa para validar la venta. En Panel de tiendas → Inventario → Productos y precios hay una columna nueva **«Promo desde»** para cambiarlo en cualquier producto.
- **Productos y precios con tanto catálogo:** muestra las primeras 300 filas que coinciden y avisa para usar Buscar o los filtros; antes dibujaba todas.
- **Nota técnica:** columna nueva `variantes_producto.promo_minimo` (entero, 3 por defecto; se crea sola y es compatible con la versión anterior). El catálogo de la caja trae `promoMinimo` por producto y `prefijosFabrica`. Las cajas deben recargar con F5; el catálogo de la caja pasa de ~160 KB a ~790 KB.

## 1.54.0 — 2 dic 2026 — Crear y administrar tiendas desde el Panel
- **Panel de tiendas → Configuración → «Tiendas»:** lista de todas las tiendas con su código, estado, existencias, si la caja está abierta, cuántos encargados tiene y cuándo se creó. Con el permiso de gestionar el punto de venta se puede **crear una tienda nueva** (nombre y código; sugiere el siguiente libre, T02, T03…), **renombrarla** y **desactivarla o reactivarla**.
- **El código no se cambia** una vez creada (va impreso en los tiquetes, notas de crédito y pedidos): 2 a 6 letras mayúsculas o números, y no se repite. No se puede repetir tampoco el nombre.
- **No deja desactivar** una tienda con la caja abierta o con existencias en inventario (hay que trasladarlas o ajustarlas antes). Una tienda desactivada deja de salir en la caja, los pedidos y los accesos, pero sus ventas y su historial se conservan.
- **Al crear una tienda aparece la lista de lo que falta** para dejarla trabajando: datos del tiquete (razón social, cédula jurídica…), el acceso del encargado (Accesos → perfil «Encargado de tienda» con esa tienda), revisar los precios y mínimos, meter la mercadería (pedido desde la bodega, entrada por factura o «▲ Subir» con motivo) y elegir la tienda la primera vez en la computadora de la caja. Cada tienda trabaja con su propio inventario, caja, libro, tiquetes y numeración (T02-000001, NC-T02-000001); los precios de tienda 1, 2 y 3 valen para todas las tiendas.
- **Queda registrado** en Actividad («Tienda nueva creada», «Tienda editada») y en la bitácora del administrador del sistema.
- **Arreglo:** la nota de crédito sacaba el código de la tienda con los 3 primeros caracteres del número de tiquete; ahora sirve con cualquier código de 2 a 6 caracteres.
- **Nota técnica:** sin cambios en la base de datos; rutas nuevas `GET/POST /pos/tiendas-admin` y `PATCH /pos/tiendas-admin/:id`.

## 1.53.0 — 1 dic 2026 — Subir o bajar el inventario de una tienda desde el Panel, con registro bien visible
- **Panel de tiendas → Inventario → Productos y precios:** cada producto tiene ahora los botones **▲ Subir** y **▼ Bajar**. Piden cuántos, y un **motivo obligatorio** (con atajos: «Conteo físico», «Mercadería recibida sin factura», «Mercadería dañada o perdida», «Corrección de un error»), y muestran cómo quedará la existencia antes de confirmar. No deja bajar más de lo que hay ni guardar sin motivo.
- **Queda un registro obvio:** en **Actividad** de la tienda aparece «Inventario ajustado desde el Panel» (resaltado) con quién lo hizo, el producto, **SUBIÓ/BAJÓ**, la cantidad, de cuánto a cuánto quedó y el motivo; además queda en el kardex del producto (como ajuste de conteo) y en la bitácora del administrador del sistema.
- **No genera asientos contables ni cambia el cierre de caja** (igual que los ajustes desde la caja). Necesita el permiso «Cambiar el inventario de las tiendas»; el cambio se ve en la caja al actualizar el catálogo (cada 10 minutos o al recargar).
- **Nota técnica:** sin cambios en la base de datos; ruta nueva `POST /pos/ajuste-inventario`.

## 1.52.0 — 1 dic 2026 — Los 3 precios de la tienda al crear un producto de tienda
- **Al crear un producto «exclusivo de una tienda» (Inventario → + Producto), cada color pide los 3 precios de la tienda:** precio 1 (al detalle, obligatorio), precio 2 (promoción desde 3 pares del mismo código) y precio 3 (mayorista), además del costo opcional. Si se escriben el precio 2 y el 3, el producto entra solo en la promoción y en el mayoreo. Antes solo pedía un «precio de venta» (de mayoreo) y los precios de tienda había que ponerlos después. Lo mismo vale para «+ Color» en un producto exclusivo de tienda.
- Un producto del catálogo general sigue pidiendo su precio de venta; los precios de tienda de esos se ponen en Panel de tiendas → Inventario → Productos y precios (con las tres casillas de precio y las marcas de promoción y mayorista).
- **Nota técnica:** sin cambios en la base de datos; al crear un color el servidor ahora acepta `precioTienda2`, `precioTienda3`, `aplicaPromo` y `aplicaMayorista`.

## 1.51.0 — 1 dic 2026 — Códigos de producto más flexibles (letras pegadas a los dígitos y letras después del guion)
- **El código del catálogo ahora admite letras justo después de los dígitos** («JK 013A», «JK 013W») **y letras después del guion** («JK 46-LA»). Antes solo se aceptaba guion + número + talla («KW 223-1L»). Se sigue pidiendo: dos letras mayúsculas, un espacio y hasta 4 dígitos; después, hasta 3 letras pegadas, y opcionalmente un guion con número (y talla) o con hasta 3 letras. Lo que teclea la gente se acomoda solo («jk013a» → «JK 013A», «jk 46 - la» → «JK 46-LA»).
- Todo lo que ya existía sigue igual de válido. Los productos exclusivos de una tienda ya tenían código libre (hasta 30 caracteres) y no cambian.
- **Nota técnica:** sin cambios en la base de datos; la misma regla en el servidor y en la pantalla de Inventario (crear y editar producto).

## 1.50.0 — 1 dic 2026 — Crear un producto nuevo desde la caja, al registrar una factura de compra
- **Alejandra ya puede crear el producto desde la caja.** En Inventario → «Registrar factura de compra», al buscar un producto que no existe aparece **«Crear «texto» como producto nuevo»**. Se piden el código (viene lo que se buscó, hasta 30 caracteres), el color (por defecto «Único»), el nombre, la unidad de venta (par, pieza, juego, paquete o docena) y el **precio de venta al detalle (precio 1)**. Con «Crear y agregar a la factura» el producto se crea y **queda directo en la factura** para anotar su cantidad y su costo sin IVA, como cualquier otro. Los precios 2 y 3, si hacen falta, se ponen en la misma línea con el permiso de precios.
- **Es un producto exclusivo de esa tienda:** se vende solo en su caja y no sale en pedidos de vendedores, facturas ni otras tiendas (igual que los demás productos de Soxlandia). El código del producto sirve también de código de barras. No se puede repetir un código que ya existe (avisa cuál producto lo tiene).
- **Con respaldo de la factura:** queda anotado quién lo creó y la factura de la que venía (proveedor y número, si ya los escribió) en el historial del producto y en Actividad («Producto creado desde la caja»). Las existencias entran con la misma entrada por factura, con su comprobante.
- **Reglas:** necesita internet y el permiso «Cambiar el inventario de las tiendas desde la caja» (el mismo de la entrada por factura); no se crean productos con el modo de prueba encendido; el encargado solo crea en su tienda. El producto aparece al instante en la caja y el catálogo completo se refresca solo.
- **Nota técnica:** sin cambios en la base de datos. Ruta nueva `POST /pos/productos-nuevos`.

## 1.49.0 — 1 dic 2026 — Gastos de la caja como constancia (sin cierre ni libros) y registro de sesión vencida más claro
- **Los gastos que se anotan en la caja ahora son solo constancia.** Por decisión de la empresa (1-dic-2026), un gasto registrado desde la caja **no genera asientos, no va al libro de la tienda ni al mayor y no cambia el efectivo esperado del cierre**. Queda guardado con **proveedor y número de factura obligatorios** (el proveedor se escoge de la lista de la tienda; si no está, se registra antes en «Proveedores»), la fecha de la factura, el tipo, la descripción, el monto y quién lo anotó. Ya no pasa por aprobación. Si el dinero salió de la gaveta, el cierre mostrará esa diferencia y la oficina la explica con la factura, igual que con las facturas de compra. **Ojo para una auditoría futura:** esto debe revisarse cuando se haga; los gastos con constancia no están en la contabilidad.
- **Pestaña nueva «Gastos de tienda» en el Panel de tiendas** (junto al Libro de tienda): lista de las constancias con filtros por fechas, tienda y búsqueda (proveedor, factura o descripción), total, los proveedores con más gasto y descarga en CSV. Lleva el aviso de que son solo constancia.
- **Los gastos anteriores no cambian.** Los que ya estaban pendientes o aprobados siguen en Libro de tienda → Gastos y siguen descontando del cierre de su día (el cierre del 30-nov, ya hecho, no se toca). Los nuevos no aparecen allí.
- **En Actividad** los gastos aparecen como «Gasto con constancia» con el proveedor, la factura y la nota «no afecta el cierre» (antes salía el nombre técnico `gasto_registrado`).
- **El registro de «sesión vencida» ya no dice «con la caja abierta» si la caja ya estaba cerrada.** Ahora indica «con la caja abierta» o «con la caja cerrada» según el caso (el 30-nov la caja estaba cerrada desde las 17:55 y el mensaje de las 22:56 confundía).
- **Nota técnica:** columna nueva `pos_gastos.fecha_factura` (se crea sola, compatible con la versión anterior); estado nuevo de gasto `constancia`; ruta nueva `GET /pos/tienda/gastos-constancia`; `POST /pos/tienda/gastos` ahora exige `proveedor` y `numeroFactura`. El efectivo esperado del servidor solo descuenta gastos `pendiente` y `aprobado`. Una caja sin actualizar que anote un gasto sin proveedor recibe un aviso: debe recargar la página (F5).

## 1.48.0 — 30 nov 2026 — Vigilancia de la conexión de las cajas (sondeos al servidor)
- **La caja sondea al servidor cada 10 segundos** (una llamada mínima y pública, `/latido`, sin datos y sin base de datos) y lleva la cuenta de las que no responden en 6 segundos. Con 3 sondeos seguidos perdidos (unos 30 segundos) anota **que se cortó la comunicación**, cuánto duró y cuántos sondeos se perdieron. Para saber de quién fue la culpa prueba también con las pantallas de la propia caja: si ellas responden y el servidor no, falló nuestro servidor; si ninguna responde, se fue el internet. Uno o dos sondeos perdidos sueltos no cuentan como corte, pero sí entran en el porcentaje de pérdida.
- **Detecta cuando la caja se cuelga o se cierra.** Si la caja deja de correr entre 45 segundos y 30 minutos (se colgó, la computadora se durmió, la ventana quedó oculta o se recargó la página), al volver anota «la caja dejó de responder» con la duración y si la ventana estaba oculta. Esto separa «se cayó el internet» de «la computadora se detuvo», que antes se confundían. Menos de eso es normal y más de 30 minutos es que estaba cerrada o apagada: no se anota. Salir de la caja a propósito (por ejemplo, ir al Panel) no cuenta.
- **Resumen por hora** de los sondeos enviados y perdidos y la demora de respuesta (también al cerrarse un corte y al cerrar la página). No se muestra en Actividad.
- **Pestaña «Conexión» en el Panel de tiendas.** Sondeos perdidos (%), cortes de comunicación (con causa: internet o nuestro servidor, duración y sondeos perdidos), veces que la caja dejó de responder, y demora de respuesta, por día y por tienda. Con una nota de cómo se mide.
- **La caja sabe antes que no hay internet.** Con 2 sondeos seguidos perdidos la caja pasa a «sin conexión» (antes lo notaba al fallar un envío, hasta 30 segundos después), así que las ventas hechas en un corte quedan marcadas «sin internet» con mucha más exactitud.
- **El indicador de ventas ahora dice «Llegaron tarde».** Cuenta las ventas que llegaron más de 2 minutos después de cobrarse o que la caja marcó sin internet (antes solo la marca, que casi nunca se encendía y mostraba 0). Cada venta tardía muestra cuánto tardó en el listado, y el CSV agrega su demora. En Actividad, la etiqueta «sin internet · llegó» pasa a «llegó tarde · llegó» cuando no hay marca real, porque una demora no prueba que se cayera el internet.
- **Nota técnica:** sin cambios en la base de datos. Ruta pública nueva `GET /latido` (204) y lectura nueva `GET /pos/conexion` (permiso de ver el punto de venta). Cada caja hace unos 8.600 sondeos al día.

## 1.47.0 — 30 nov 2026 — Unidad de venta de cada producto (par, pieza, juego, paquete o docena)
- **Cada producto tiene su unidad de venta.** Antes todo era «par»; ahora la ropa interior, las pijamas y otros pueden venderse y contarse por **pieza**, **juego (conjunto)**, **paquete** o **docena**, además de **par** (que sigue siendo la de todos por defecto, así que nada cambia hasta que se elija otra). La cantidad sigue siendo un número entero: la unidad solo cambia cómo se nombra.
- **Dónde se elige:** Panel de tiendas → Inventario → Productos y precios. Cada producto tiene su columna «Unidad»; hay un filtro por unidad y una herramienta para poner la misma unidad a todo lo que se ve con el filtro (por ejemplo, buscar «pijama» y pasarlas todas a «juego») y luego guardar. El cambio queda anotado en Actividad y la caja lo recibe con el catálogo (cada 10 minutos o al reconectarse).
- **También se elige desde la caja.** En Inventario de la caja, cada producto tiene su selector de unidad bajo la existencia, y arriba hay «Unidad de venta de lo que se ve» con «Poner esa unidad» para cambiar de una vez todo lo que muestra la búsqueda (hasta 150). Pide confirmación, necesita internet y el permiso «Cambiar el inventario de las tiendas desde la caja» (el mismo de la entrada por factura y el conteo); sin él, la caja solo muestra la unidad. El cambio vale para todas las tiendas (la unidad es del producto), no mueve existencias ni precios, se ve al instante en esa caja y queda anotado en Actividad como «Unidad de venta cambiada».
- **Cómo se ve en la caja y en las impresiones:** el inventario de la tienda muestra cada existencia con su unidad («72 paquetes», «1 par») y el total por unidad («150 productos · 15180 pares · 6473 paquetes»); el tiquete en pantalla dice «Tiquete (1 paquete · 1 pieza)» y «₡1.000 cada paquete»; las ventas del día, la lista del día impresa, el conteo de inventario, la nota de crédito, la entrada por factura de compra (la etiqueta de cantidad y el costo por unidad) y el comprobante de entrada usan la unidad de cada producto.
- **En el Panel, los totales dicen «unidades»** (resumen por tienda, ventas, análisis), porque suman productos de distintas unidades. El historial de facturas de compra muestra la cantidad con su unidad y el CSV agrega la columna «Unidad».
- **No cambia:** los pedidos de reposición a la fábrica y los traspasos siguen en pares/docenas; el tiquete impreso no lleva la unidad (solo la cantidad); los precios, el costo y la promoción por cantidad funcionan igual. La copia de prueba del inventario copia también la unidad.
- **Nota técnica (antes de activar):** con respaldo. El servidor agrega solo la columna nueva `unidad_venta` (texto, por defecto «par») a las variantes; es compatible con la versión anterior.

## 1.46.0 — 27 nov 2026 — Factura de compra: costo por producto obligatorio y total sin IVA que cuadre
- **El costo por par es obligatorio en cada producto de la factura,** y se anota **sin IVA**, como dice la factura. Con él se actualiza el costo de la tienda (el valor de su inventario), igual que antes.
- **La suma de los productos tiene que dar el total de la factura sin IVA.** La pantalla muestra, debajo de la lista, «Suma de los productos» contra «Total de la factura» y dice si cuadra o cuánto falta o sobra; el botón «REGISTRAR ENTRADA» solo se habilita cuando cuadra. Cada producto muestra su subtotal (pares × costo). La tolerancia es de ₡1 (o medio céntimo por par si son muchos pares) por el redondeo del costo a dos decimales. El servidor revisa lo mismo y rechaza la factura con un mensaje claro si falta un costo o el total no cuadra, sin mover el inventario.
- **Nada más: no se toca la caja ni se genera ningún asiento.** El pago de la compra no se descuenta del efectivo del cierre (la administración lo ve con la factura que viene en el sobre) y el libro mayor no cambia. El total de la factura es solo una referencia y un control de que los costos están bien anotados.
- **El comprobante y el historial** dicen «Total sin IVA» y el comprobante agrega el subtotal de cada producto.
- **Nota técnica:** sin cambios en la base de datos. Las terminales sin actualizar que manden una factura sin costos recibirán el mensaje de que falta el costo.

## 1.45.1 — 27 nov 2026 — Nombres más claros en los botones de impresión de la venta
- **Pantalla «VENTA REGISTRADA».** El botón azul pasa de «Copia del comercio (voucher)» a **«Imprimir copia para el voucher»** (solo aparece si la venta incluyó tarjeta) y el gris de «Reimprimir» a **«Reimprimir tiquete del cliente»**. Hacen lo mismo que antes: el azul saca el tiquete con el rótulo «COPIA DEL COMERCIO» para engrapar al voucher del datáfono, y el gris saca otro tiquete para el cliente, marcado como reimpresión. El nombre anterior hacía pensar que se reimprimía el voucher, que lo imprime el datáfono.

## 1.45.0 — 27 nov 2026 — Tiquetes sin tildes para la impresora de la tienda
- **Todo lo que se imprime en 80 mm sale sin tildes y solo con letras y símbolos simples.** La impresora de la tienda (Windows XP) usa su propia letra y su propia tabla de caracteres: «Cédula» salía como «C8dula», «después» como «despu8s», «días» como «døas», «ÍNTIMA» como «=NTIMA» y el punto medio de «12 · Mayorista» como una coma. Ahora el tiquete, la nota de crédito, el cierre de caja, la lista del día, el libro diario y el comprobante de entrada salen como «Cedula», «despues», «dias», «INTIMA» y «12 - Mayorista».
- **Qué se cambia y qué no.** Cada letra con tilde (o la ñ) pasa a su letra sin tilde, así que el largo del texto no cambia y las columnas alineadas con espacios no se corren. Símbolos como «·», «—», «×», «¿», «¡» y las comillas tipográficas pasan a su equivalente simple. En pantalla no cambia nada, ni en la caja ni en el Panel: solo lo que va al papel. Incluye lo que viene de la configuración (nombre de la empresa, dirección, mensajes del pie) y los nombres de productos y clientes.
- **Incluye lo de la 1.44.0** (corregir la forma de pago de un tiquete), que se publicó junto con esto en vez de por separado, para que a la tienda le saliera un solo aviso de actualización.
- **Nota técnica:** sin cambios en el servidor ni en la base de datos por esta parte.

## 1.44.0 — 27 nov 2026 — Corregir la forma de pago de un tiquete
- **Panel de tiendas → Ventas → abrir un tiquete → «Corregir forma de pago».** Para cuando se cobró con un medio y era otro (por ejemplo, se anotó efectivo y el cliente pagó con tarjeta). Se cambia el medio de cada pago (efectivo, tarjeta, SINPE o transferencia), con su voucher o comprobante, y un motivo. No cambia los productos, el monto ni el inventario: sale un solo tiquete, sin nota de crédito ni tiquete repetido.
- **El libro y el cierre se ajustan solos.** Se reversa el asiento del ingreso y se hace otro con el medio correcto (el costo de ventas no se toca), y el efectivo que la caja espera al cerrar ya no cuenta ese pago. La computadora de la tienda se entera en un par de minutos, igual que con las anulaciones.
- **Solo mientras la caja del tiquete siga abierta.** Un cierre ya hecho guardó lo que había y no se cambia; en ese caso el Panel lo dice y lo que corresponde es anular y rehacer el tiquete. Tampoco se cambian los pagos con nota de crédito, ni un efectivo que tuvo vuelto, ni un tiquete anulado o de un mes ya cerrado.
- **Permiso:** el mismo de anular tiquetes («Gestionar el punto de venta»). Queda anotado en Actividad como «forma_pago_corregida», con el antes y el después.
- **Por qué:** el 27 de noviembre se anotó un tiquete en efectivo que era con tarjeta; se hizo una nota de crédito y un tiquete nuevo, y quedó efectivo de más en el cierre y una nota con saldo. La nota de crédito de esta tienda deja saldo a favor, no devuelve dinero, así que no sirve para corregir la forma de pago.
- **Nota técnica:** sin cambios en la base de datos; ruta nueva en el servidor.

## 1.43.0 — 27 nov 2026 — Vigilancia de la impresión de tiquetes en el Panel de tiendas
- **Pestaña «Impresión» en el Panel de tiendas.** La caja no puede saber si el papel salió; la pestaña lo mide con lo que sí queda anotado. Muestra el porcentaje de ventas **sin tarjeta** que hubo que reimprimir (con tarjeta se reimprime a propósito para la copia del comercio, así que se separa), cuántos tiquetes se reimprimieron **2 o más veces** (señal de impresora pegada o desconectada) y cuántas copias del comercio se sacaron con el botón nuevo.
- **Semáforo.** Hasta 10 % «Bien», de 10 % a 20 % «Para vigilar», más de 20 % «Alto: revisar el equipo». Con menos de 20 ventas sin tarjeta dice que hay pocos datos. En producción, del 24 al 26 de noviembre, quedó en 12,1 % (66 ventas sin tarjeta, 8 reimpresas). Los límites son una referencia, no una medida del fabricante.
- **Por día, lista de tiquetes con varias reimpresiones** (con su forma de pago y en cuántos minutos) y **lo que dice el navegador de cada caja** (si espera al cuadro de impresión, si avisa el fin y qué navegador es, desde las lecturas de la versión 1.42.0). Filtra por fechas y tienda; trae atajos de 7, 14 y 30 días.
- **Solo para la oficina,** con el permiso de ver el punto de venta. No existe en la caja.
- **Nota técnica:** lectura nueva en el servidor, solo consulta; sin cambios en la base de datos.

## 1.42.0 — 27 nov 2026 — Impresión más segura y botón de copia del comercio con tarjeta
- **Impresión: ya no se «desarma» el tiquete a los 1,5 segundos.** Antes de mandar a imprimir, la caja preparaba el tiquete y a los 1,5 s lo desarmaba, esté o no el cuadro de impresión abierto. Si el navegador tardaba en preparar la vista previa, o la volvía a armar al cambiar de impresora u otra opción del cuadro, el tiquete ya no estaba y había que reimprimir. Ahora se desarma cuando el navegador avisa que terminó (o, si nunca avisa, hasta 10 minutos después); en pantalla no cambia nada, porque ese estilo solo vale al imprimir. Se aplica a todo lo que se imprime en la caja (tiquetes, cierre, lista del día, libro diario, notas, comprobantes de entrada).
- **Botón «Copia del comercio (voucher)».** Cuando la venta incluye tarjeta, la pantalla «VENTA REGISTRADA» muestra este botón arriba de «Reimprimir». Saca el tiquete con el rótulo «COPIA DEL COMERCIO · adjuntar al voucher del datáfono», como un trabajo de impresión aparte, y no dice «Reimpresión». En producción el 68 % de las ventas con tarjeta se reimprimían (a propósito, para sacar esa copia) contra el 12 % de las de efectivo.
- **Diagnóstico de impresión.** Las primeras tres impresiones cada vez que se abre la caja dejan anotado en Actividad cómo se comportó el navegador (si esperó al cuadro, cuánto tardó, si avisó el fin) y qué navegador es. Sirve para saber, la próxima vez que falle, si el problema es del navegador, de la impresora o de la caja.
- **Nota técnica:** sin cambios en el servidor ni en la base de datos.

## 1.41.0 — 26 nov 2026 — Factura de compra con borrador automático y comprobante imprimible
- **La factura que se está cargando se guarda sola.** Proveedor, número, monto, fecha, nota, productos con sus pares, costos y precios, y la foto se guardan en la computadora mientras se escriben, sin ningún botón. Si la persona sale a cobrar, recarga la página o cierra la sesión, al volver a Inventario la factura se abre sola, donde quedó. Los productos se actualizan con el nombre, costo y precios de ese momento (un precio que no se tocó toma el de hoy; uno que se cambió se respeta) y se avisa que es la factura a medias. «Empezar de nuevo» la borra, con confirmación. Dura 7 días y es por tienda. Funciona sin internet. Al registrarla bien, el borrador se limpia.
- **Comprobante de entrada de mercadería (80 mm).** Apenas se acepta la factura aparece «IMPRIMIR COMPROBANTE»: comercio, número de factura y fecha, monto, cada producto con sus pares y costo, los precios que cambiaron (antes → nuevo) o «Precios sin cambio», total de pares, quién la registró y cuándo, y líneas para firmar «Recibido por» y «Revisado por». Es un documento interno, no es factura ni mueve dinero.
- **Reimprimir.** En «Últimas facturas registradas» cada factura tiene «Imprimir» (ahora son las últimas 30 y el servidor manda también sus productos). La reimpresión usa lo guardado por el servidor.
- **Actividad:** quedan anotadas la impresión del comprobante.
- **Nota técnica:** sin cambios de base de datos nuevos; el servidor solo devuelve más datos en la lectura de entradas de la caja.

## 1.40.1 — 26 nov 2026 — Menú lateral comprimido con los íconos centrados
- **Menú lateral comprimido.** La barra de desplazamiento de la lista le quitaba ancho y los íconos quedaban corridos hacia un lado. Ahora esa barra se oculta mientras el menú está comprimido (se sigue pudiendo bajar con la rueda o con el dedo) y los íconos y el logo quedan centrados. Con el menú expandido todo sigue igual.

## 1.40.0 — 26 nov 2026 — Inventario de tiendas con historial de entradas por factura
- **Pestaña «Inventario» en el Panel de tiendas** (antes «Productos de tienda»). Tiene dos secciones: «Productos y precios» (lo de antes, con el permiso de catálogo) y «Entradas por factura».
- **Historial de entradas por factura.** Cada factura registrada en las cajas con su proveedor, número, fecha, monto, tienda, quién la registró y cuándo, y la foto si la hay. Al abrirla se ven los productos con los pares, la existencia que había antes, el costo de la factura, cómo cambió el costo de la tienda (antes → después) y los precios 1, 2 y 3 que se cambiaron (antes → nuevo). Filtra por fechas, tienda y texto (proveedor, factura, código o color) y se descarga en CSV, una fila por producto.
- **Solo para la oficina.** Se ve con el permiso de ver el punto de venta; no está en la caja.
- **Constancia nueva.** Desde esta versión cada línea de factura guarda la existencia anterior, el costo de la tienda antes y después y los precios anteriores. Las facturas registradas antes muestran solo lo que se guardó entonces (pares, y costo y precios si los traían).
- **Actividad:** la entrada por factura ahora se muestra como «Entrada por factura de compra» en vez del nombre técnico.
- **Nota técnica (antes de activar):** con respaldo. El servidor agrega solo las columnas nuevas de la línea de factura; son opcionales y compatibles con la versión anterior.

## 1.39.0 — 26 nov 2026 — Costo y precios 1, 2 y 3 al registrar una factura de compra
- **Costo por par en la entrada por factura.** Cada producto de la factura tiene un campo opcional «Costo por par». Si se anota, el costo promedio de esa mercadería en la tienda se recalcula ponderando por pares (lo que ya había a su costo más lo que entra al costo de la factura). Ese costo es el que usan el costo de las ventas, el piso del precio en caja y el Análisis. Sin costo, el costo del producto no cambia. La caja muestra el costo actual y cómo quedaría.
- **Precios 1 (detalle), 2 (promoción) y 3 (mayorista) en la misma pantalla.** Con el permiso nuevo, quien registra la factura puede ajustar los tres precios; solo se guardan los que cambia. Los precios valen para todas las tiendas (son del producto y color, no de una tienda). El servidor rechaza cualquier precio por debajo del costo (redondeado hacia arriba) y, si la factura se rechaza, no se guarda nada de ella. La caja avisa cuando, con el costo nuevo, algún precio queda por debajo del costo y no se podría cobrar.
- **Permiso nuevo «Cambiar los precios de las tiendas desde la caja».** Se concede en Accesos → Permisos de la cuenta de caja, aparte del de inventario. Sin él, la caja muestra los tres precios pero no deja cambiarlos. La gerencia lo tiene siempre.
- **Constancia.** Cada línea de la factura guarda el costo y los precios fijados con ella, y la bitácora los anota en el detalle de la factura.
- **Sin asientos contables.** La entrada sigue sin generar asiento: el valor del inventario de tiendas a costo sube, pero el libro mayor no. La verificación «Inventario del mayor = existencias a costo» lo va a marcar hasta que se defina el asiento.
- **Nota técnica (antes de activar):** con respaldo. El servidor agrega solo las columnas nuevas de la línea de factura (costo, precio 1, 2 y 3) al arrancar; son opcionales y compatibles con la versión anterior.

## 1.38.1 — 25 nov 2026 — Aviso de actualización tranquilo en la caja
- **En la caja, el aviso de versión nueva ya no es una barra azul que apura.** Ahora aparece abajo, sin tapar nada, con este mensaje: no se preocupe, siga trabajando y, cuando termine de cobrar y no tenga clientes, toque «Actualizar». Tiene el botón «Más tarde» (vuelve a aparecer a los 10 minutos).
- **Actualizar es seguro.** Antes de recargar, la caja comprueba tres cosas: que no haya un tiquete, un conteo o un gasto a medias en pantalla (si lo hay, avisa y no recarga); que haya internet (sin conexión no se podría cargar la versión nueva); y que todo lo pendiente (ventas, cierres, inventario, facturas de compra y sus fotos) ya esté enviado al servidor, enviándolo en ese momento. Si falta algo, lo dice y no recarga. Lo cobrado siempre queda guardado en la computadora.
- En el panel de administración el aviso sigue igual (barra azul arriba).

## 1.38.0 — 25 nov 2026 — Análisis de ventas de las tiendas (panel de administración)
- **Pestaña nueva «Análisis» en el Panel de tiendas.** Solo existe en el panel de administración (no aparece en la caja) y la ve quien tiene el permiso de ver el panel de tiendas.
- **Filtros:** rango de fechas con atajos (hoy, 7 días, 30 días, este mes, mes anterior, 3 meses, este año, todo), tienda, producto (por código o nombre) y precio con que se vendió (normal, promoción o mayorista).
- **Indicadores con comparación contra el período anterior del mismo largo:** ventas, pares, tiquetes, ticket promedio, pares por tiquete, precio promedio por par y utilidad bruta.
- **Ranking de productos** por monto vendido, volumen (pares), cantidad de tiquetes, utilidad o margen, de los de más arriba o de los de más abajo, por producto o por producto y color, con gráfico, tabla, porcentaje del total y descarga en CSV.
- **Cuándo se vende:** evolución por día, semana o mes, por hora del día y por día de la semana, en ventas, pares o tiquetes.
- **Desgloses** por tienda, cajero, precio con que se vendió y forma de pago.
- **Mercadería de tienda sin ventas en el período:** productos que están en una tienda y que en esa tienda no se vendieron en las fechas elegidas, un renglón por tienda y con la fecha de su última venta ahí. Está rotulado como inventario de tiendas y nunca incluye la bodega ni la fábrica.
- Solo cuenta lo cobrado en caja: no incluye tiquetes anulados ni de prueba. Las notas de crédito se muestran aparte y no se restan de las ventas. La utilidad usa el costo guardado al vender; las líneas sin costo se avisan.
- **Nota técnica:** ruta nueva `GET /pos/analisis` (permiso `pos.ver`, solo lectura). No cambia la base de datos.

## 1.37.0 — 25 nov 2026 — Caja de prueba individual y borrado completo de lo que genera una prueba
- **Caja de prueba individual.** El administrador del sistema puede abrir una caja de prueba desde «Abrir caja» → «Abrir caja de prueba». Solo esa caja trabaja con la copia de prueba del inventario; las demás cajas siguen viendo y vendiendo lo real, sin cambios. Mientras está abierta se ve un aviso amarillo y un botón «Caja de prueba · terminar y borrar». Necesita internet para empezar y para terminar.
- **Al terminarla se borra todo.** La caja, sus ventas, los pedidos y facturas de compra hechos con productos de la copia, las existencias de la copia (de esa tienda, si no queda otra prueba), los asientos que hubiera dejado y lo que la terminal anotó en el registro de actividad mientras estuvo abierta. Lo real y las demás cajas no se tocan.
- **Apagar el modo de prueba general ahora borra también las cajas de prueba**, sus asientos del libro de la tienda y de la empresa (con sus reversas) y las facturas de compra de prueba, además de la copia y las ventas. Si un asiento cae en un mes cerrado, no se borra nada y se avisa. Las cajas que se abren con el modo general encendido quedan marcadas de prueba. Si una caja de prueba estaba abierta cuando se apagó, la terminal la descarta sola y avisa.
- **Sin gastos ni depósitos en cajas de prueba**, y sus cierres nunca generan asientos ni aparecen en cierres e informes reales.
- **El botón de la caja ya no enciende el modo de prueba de todas las cajas** (eso afectaba a quien estaba trabajando). Se enciende desde el panel; en la caja solo se muestra, cuando está encendido, el botón para apagarlo.
- **Corrección:** al cerrar la caja, la terminal ahora envía también el desglose de billetes y monedas y lo contado en tarjeta, SINPE y transferencia. Antes no llegaban al servidor y esos cierres quedaban sin esos datos.
- **Nota técnica:** columna nueva `pos_cajas.es_prueba` (la crea el servidor al arrancar, compatible con la versión anterior); rutas nuevas `GET /pos/catalogo/:id?prueba=1` y `POST /pos/caja-prueba/:id/terminar` (solo administrador del sistema).

## 1.36.0 — 25 nov 2026 — Entrada de mercadería por factura, permiso de inventario y libro diario de la caja
- **Entrada por factura de compra.** En Inventario de la caja, «Registrar factura de compra»: proveedor, número de factura y monto (obligatorios), fecha, productos con sus pares y foto de la factura (opcional). La mercadería sube el inventario de la tienda de una vez, también sin internet, y se envía sola al sincronizar. No genera asientos, no toca bancos ni el cierre de caja; el monto es solo una referencia. No deja registrar dos veces la misma factura del mismo proveedor. La foto se reduce y se sube aparte, para no frenar el envío de las ventas.
- **Solo quien tiene el permiso cambia el inventario.** Nuevo permiso «Cambiar el inventario de las tiendas desde la caja», que se concede en Accesos → Permisos de la cuenta de caja. Sin él, el inventario de la caja queda en solo lectura y el servidor rechaza cualquier cambio. La gerencia lo tiene siempre.
- **Ajustes que suben y bajan.** El conteo de inventario ahora puede subir o bajar la existencia (nunca por debajo de cero), pide motivo y ya no pide número de factura. Queda en el kardex y en la bitácora (acciones nuevas: ajuste de inventario y entrada por factura).
- **Libro diario de la caja abierta.** Muestra y imprime (80 mm) las ventas de la caja abierta, el efectivo que debe haber y sus asientos, para acompañar el sobre del cierre.
- **«Actualizar existencias»** ahora muestra un aviso con el resultado en vez de no mostrar nada.
- **Respaldo de la caja:** incluye también las facturas de compra por enviar.
- **Nota técnica (antes de activar):** con respaldo, agregar `compra_proveedor` al tipo de movimientos de inventario (`ALTER TYPE`). Las tablas nuevas (`entradas_factura_tienda` y sus líneas) las crea el servidor al arrancar. El servidor acepta cuerpos JSON de hasta 1 MB (antes 100 KB) por la foto.

## 1.35.2 — 24 nov 2026 — Lista del día impresa y ventas de todas las cajas en la lista del día
- **Imprimir la lista del día.** En Ventas → Ventas del día, el botón «Imprimir lista del día» saca en 80 mm lo que se vendió ese día en la tienda, consolidado por código y color, con pares y monto, y los totales. Solo incluye mercadería (sin gastos ni movimientos de caja).
- **Ventas de todas las cajas.** La lista del día incluye las ventas que se hicieron en otra caja o en otra computadora de la tienda. La computadora las baja al abrir y cada dos minutos, sin duplicarlas.
- **Nota técnica:** el servidor tiene una lectura nueva para la caja (solo lectura, sin cambios en los datos).

## 1.35.1 — 24 nov 2026 — Tiquete con líneas divisorias visibles, pie con versión en la caja, y verificación de ventas contra el libro mayor
- **Tiquete.** Las líneas divisorias son ahora de guiones y los renglones (concepto y monto) se alinean con espacios, para que salgan igual en la impresión y en la vista previa, sin depender de los bordes.
- **Pie en la caja.** La vista de caja muestra «Desarrollado por German Garcia Siles · Versión · fecha del build», porque la pantalla de caja tapaba el pie general.
- **Verificación de integridad.** Se agregaron dos reglas: cada venta real está en el libro mayor por su monto (las anuladas en cero), y no hay ventas de prueba ni asientos de ventas de prueba en el libro.

## 1.35.0 — 24 nov 2026 — Cierre de caja con tarjeta, SINPE y transferencia, e impresión del cierre
- **Total del cierre con todos los medios.** El total contado suma billetes y monedas más lo que suma tarjeta, SINPE y transferencia (lo que dice el voucher y los SINPE). El total esperado suma el efectivo que debía haber más lo que el sistema registró en cada medio. La diferencia se calcula sobre ese total, así que ya no sale faltante por los medios electrónicos.
- **Diferencia por medio.** Después de cerrar, la caja muestra la diferencia de efectivo y la de tarjeta, SINPE y transferencia por separado.
- **Imprimir el cierre.** Después de cerrar la caja, «IMPRIMIR CIERRE» saca una copia de 80 mm con el efectivo (fondo, lo que debía haber, lo contado y el desglose por billete y moneda), cada medio con sistema, voucher o SINPE y diferencia, el total contado, la diferencia total, la nota del cajero y líneas para firmas.
- **Nota:** el asiento contable de la diferencia sigue siendo solo de efectivo. Los cierres anteriores muestran solo el efectivo.

## 1.34.4 — 24 nov 2026 — Ventas de prueba visibles en cierres e informes mientras el modo de prueba está encendido
- **Cierre y reportes.** Con el modo de prueba encendido, el cierre de caja, el informe de ventas, la lista de ventas y los resúmenes muestran todas las ventas de prueba. Con el modo apagado, no cambia nada.
- Una caja nunca mezcla ventas de prueba y reales, así que el cierre cuenta todas las ventas vigentes de la caja.

## 1.34.3 — 24 nov 2026 — Impresión de notas de crédito
- **Imprimir la nota de crédito.** Al crearla aparece el botón «Imprimir nota». Después, en Ventas → Nueva nota de crédito, cada nota de la tienda tiene su botón «Imprimir». La nota sale en una copia de 80 mm, con su código, el tiquete original, los pares devueltos, el saldo, el motivo y cómo aplicarla en una compra.
- **Corrección:** la lista de notas de crédito de la tienda no cargaba el detalle de las líneas.

## 1.34.2 — 24 nov 2026 — Tiquete con una sola copia y reimpresión
- **Una sola copia del tiquete.** Aunque el cliente pague con tarjeta, el tiquete sale una vez. Se quitó la opción de imprimir dos copias.
- **Líneas divisorias** entre las secciones del tiquete (encabezado, datos, productos, totales, formas de pago y pie), para leerlo mejor.
- **Reimprimir** con texto, en la lista de Facturas o recibos y en la pantalla de la venta. Saca una sola copia.

## 1.34.1 — 24 nov 2026 — Notas de crédito dentro de Ventas
- **Facturas o recibos.** En Ventas, la sección «Facturas o recibos» reúne los tiquetes con barra de búsqueda (número, código, color, cliente o cédula) y el filtro por día. Con texto busca en todos los días guardados.
- **Nota de crédito desde cada tiquete.** Cada tiquete tiene el botón «Nota de crédito», que abre la nota con ese tiquete cargado. También hay «Nueva nota de crédito» para buscar por número.
- El botón de notas de crédito ya no está en el panel de caja.

## 1.34.0 — 24 nov 2026 — Notas de crédito desde la caja y ventas por día
- **Notas de crédito desde la caja.** En la caja, «Notas de crédito» busca el tiquete por su número (T01-000123), permite devolver pares (hasta lo que quedó disponible) y deja una nota con su código (NC-T01-000001) y un saldo a favor del cliente. Los pares vuelven al inventario de la tienda, el ingreso de la venta se revierte y el saldo queda contabilizado (cuenta 2600, notas de crédito por aplicar). No se devuelve efectivo: la nota se aplica en otra compra.
- **Pagar con nota de crédito.** En el cobro hay un medio nuevo, «Nota de crédito». Se escribe el código de la nota y el saldo baja. Si la nota no alcanza, la venta se guarda y queda marcada para revisión.
- **Ventas por día.** El botón «Ventas de hoy» pasa a llamarse «Ventas». Se escoge el día (con Hoy y Ayer), y se ve el resumen del día, lo vendido por código, color, pares y monto, y la lista de tiquetes con su reimpresión.

## 1.33.2 — 24 nov 2026 — Entradas de mercadería con número de orden o factura y notas de crédito por número de factura
- **Entradas desde la tienda con respaldo.** Cada entrada de inventario que hace la tienda pide el número de la orden o factura que la respalda. Sin ese número no se guarda, y queda en el registro que ve administración. La tienda sigue sin poder bajar existencias.
- **Notas de crédito por número de factura.** En Notas de crédito, la nueva sección «Nueva nota de crédito» busca la factura por su número (o sus últimos dígitos), muestra cliente, fecha y total, y crea la nota con su motivo. Usa la misma anulación de siempre: devuelve la mercadería al inventario y revierte el asiento de la venta.
- **Factura electrónica:** mientras Hacienda no esté conectada, la nota de crédito se guarda solo en el sistema y no se envía a Hacienda.

## 1.33.1 — 23 nov 2026 — Proveedores por tienda, desde la caja
- **Proveedores desde la caja.** En la caja, el botón «Proveedores» muestra los proveedores de la tienda y permite registrar uno nuevo (nombre, cédula, teléfono y condiciones de pago). Al registrar un gasto, el proveedor se escoge de esa lista.
- **Solo de esa tienda.** Cada proveedor registrado desde la caja pertenece a esa tienda: solo lo ve ella. Administración puede crear proveedores generales (para toda la empresa) o de una tienda, y filtrarlos por alcance. La cédula no se repite.

## 1.33.0 — 23 nov 2026 — Administración de proveedores y desplegables uniformes
- **Proveedores.** Nueva pantalla en el panel (menú Proveedores, junto a Clientes): lista con búsqueda, alta, modificación y exportación a Excel (CSV). Cada proveedor tiene nombre, cédula, persona de contacto, teléfono, correo, dirección, condiciones de pago y notas. La cédula no se repite. Un proveedor se desactiva en vez de borrarse, para conservar el historial. Permiso nuevo «proveedores.gestionar» (administración, gerencia y sistema lo tienen; el contador, en cuentas nuevas).
- **Desplegables.** Todos los menús desplegables de la aplicación tienen el mismo aspecto que los campos de texto, sin la negrita que heredaban de la etiqueta.

## 1.32.1 — 23 nov 2026 — Registrar clientes desde la caja y tiquete más amplio
- **Registrar clientes desde la caja.** En el tiquete, debajo del buscador de cliente, hay un botón «+ Registrar cliente nuevo». Pide nombre, tipo de identificación, cédula, teléfono y correo, y tiene marcada la casilla «Cliente mayorista» por defecto. Al guardar, el cliente queda seleccionado en el tiquete y aparece en la lista de la terminal. Si la cédula ya existe, no se duplica: se avisa para buscarlo. Requiere internet.
- **Tiquete más amplio.** La columna de la factura ocupa más pantalla (hacia la izquierda), con un mínimo para que la zona de productos no quede angosta.

## 1.32.0 — 23 nov 2026 — Libro propio de cada tienda: gastos, ingresos, depósitos y cierre con diferencias
- **Libro de la tienda.** Cada tienda lleva su propio libro con sus cuentas (caja, cobros con tarjeta, SINPE y transferencia, depósitos, ventas, sobrantes, faltantes y gastos por categoría). Cada asiento de la tienda se graba junto con su asiento en el libro de la empresa, en la misma operación, y se consolida sola. Anular una venta revierte también su asiento en la tienda.
- **Gastos de la tienda.** El encargado los registra desde la caja (con internet y la caja abierta): categoría, monto, descripción y, si hay, proveedor y factura. Quedan pendientes hasta que administración los apruebe o rechace con motivo. Al aprobarse generan asiento. Mientras no estén rechazados, descuentan del efectivo esperado.
- **Depósitos.** Desde la caja se lleva efectivo a una cuenta bancaria, con boleta o referencia, y genera su asiento.
- **Cierre de caja.** El efectivo esperado es fondo + ventas en efectivo − gastos − depósitos del turno. El faltante se contabiliza en 5440 y el sobrante en 4200, en el libro de la tienda y en el de la empresa. Una caja de prueba no toca los libros.
- **Panel → Tienda → Libro de tienda:** gastos (con aprobar y rechazar), ingresos por día y medio de pago, depósitos, libro con saldos por cuenta, y verificación de que cada asiento de la tienda llegó al libro de la empresa. Todas las secciones se pueden descargar en CSV.
- **Caja:** pantalla más compacta (botones de 40 px, búsqueda y COBRAR más bajos).
- **Reglas:** con el modo de prueba encendido no se registran gastos ni depósitos. El libro de la tienda empieza con el despliegue; las ventas anteriores no entran.

## 1.31.1 — 23 nov 2026 — Informe de ventas de la caja con rango de fechas
- **Informe de ventas en la caja (Ventas de hoy):** ahora se puede escoger el rango con dos fechas, Desde y Hasta. Los botones Hoy, 7 días, 30 días y Todo lo guardado solo llenan esas fechas. Si «Desde» es posterior a «Hasta», se avisa y el informe queda vacío. Funciona sin internet.
- El CSV trae también el **cliente**, la **cédula** y la **lista de precio** de cada línea, igual que el informe del panel. El nombre del archivo indica el rango.

## 1.31.0 — 23 nov 2026 — Listas de precio (promoción y mayorista), cliente en la caja, cierre con tarjeta y SINPE, rebajos y resumen por tienda
- **Listas de precio en la caja.** Cada producto de tienda puede tener tres precios: el precio 1 (detalle), el precio 2 (promoción) y el precio 3 (mayorista). Dos marcas por producto indican si entra en la promoción y si entra en precio mayorista; sin marca, se vende a precio 1.
- **Promoción por pares del mismo código.** Cuando el tiquete lleva 3 pares o más de un mismo código (todos los colores juntos), esos pares pasan a precio 2. Con 4 pares también aplica.
- **Cliente mayorista.** En Clientes se marca «Cliente mayorista». En la caja, si el cliente es mayorista, sus pares de los productos que entran en mayorista van a precio 3 a cualquier cantidad (el precio 3 gana sobre la promoción).
- **Precio normal por línea.** El cajero puede cobrar un par a precio normal cuando el producto tiene promoción o mayorista («Cobrar a precio normal»). Esa línea admite rebajo.
- **Cliente en la caja.** Antes de cobrar se busca el cliente por nombre o cédula (los clientes bajan con el catálogo y funcionan sin internet). El tiquete muestra el cliente y la lista de cada línea. Las ventas guardan el cliente y la lista con que se cobró cada línea.
- **Rebajos más claros.** El rebajo se hace sobre el precio 1 y no puede bajar del precio de promoción o mayorista del producto, ni del costo; la caja no muestra ese mínimo.
- **Productos de tienda:** columnas Precio 2 (promo), Precio 3 (mayorista), Promo y Mayorista. Se corrigió que un cambio solo en el «Rebajo máx. %» no se guardaba.
- **Cierre de caja con billetes y monedas.** El cierre pide cuántos billetes y monedas hay en la gaveta, por denominación. El efectivo que debería haber es el fondo más las ventas en efectivo del turno.
- **Cierre con tarjeta, SINPE y transferencia.** Se anota lo que suman los vouchers y SINPE de cada medio y se compara con lo que registró el sistema. La diferencia queda visible en el cierre y en el panel de cajas.
- **Resumen por tienda (panel).** Ventas, costo, utilidad bruta, margen y rebajas de cada tienda, con el mismo rango de fechas.
- **Rebajas en caja (panel).** Auditoría de los rebajos hechos en caja, con el porcentaje y el monto rebajado; se pueden ver solo los que pasan del 20 %.
- **Pedidos de reposición:** se puede pedir cantidad 0 para quitar un producto del pedido, y cada línea tiene su botón para quitarla.
- **Tiquete:** muestra el cliente y su cédula, y marca las líneas en promoción o mayorista.
- **Copia de prueba:** copia también los precios 2 y 3, las marcas y el rebajo de cada producto.
- **Registro de cambios sin entrada:** el trabajo del Panel Conejo (inicio desde el panel unificado, accesos, auditoría, sesiones, integraciones y errores) y las dependencias actualizadas ya estaban en producción desde la 1.30.1 sin registrarse aquí; quedan incluidos en esta versión.

## 1.30.1 — 20 nov 2026 — La copia de prueba se crea sola si falta
- **Corrección:** con el modo de prueba encendido la caja muestra solo la copia de prueba del inventario; si la tienda aún no la tenía (por ejemplo, el modo ya estaba encendido antes de la 1.30.0), la caja quedaba sin productos y el inventario salía en cero. Ahora, con el modo encendido, la copia de la tienda se crea sola la primera vez que su caja pide el catálogo (aunque lo pidan varias cajas a la vez no se duplica). Los productos reales no se habían tocado.

## 1.30.0 — 20 nov 2026 — Modo de prueba con copia del inventario, dos copias con tarjeta, redondeo y nuevo formato del tiquete
- **Modo de prueba con copia del inventario.** Al encender el modo de prueba se hace una copia de prueba del inventario real de cada tienda (mismos productos, precios, costos y existencias, con la etiqueta PRUEBA y el código de barras del original) para capacitar y explicar con datos reales. La caja muestra solo esa copia; sus ventas, pedidos y conteos no generan asientos ni tocan el inventario real. Al apagarlo, la copia y todo lo hecho con ella se borran. Hay un botón «Rehacer la copia de prueba con el inventario de hoy» (Tienda → Configuración) para rehacerla con el modo ya encendido. Los botones de la caja piden confirmación al encender y al apagar.
- **Sugerencias de reposición:** los productos exclusivos de una tienda vuelven a aparecer en «Pedir mercadería» (la 1.29.0 los había quitado por error).
- **Dos copias con tarjeta.** Si la venta incluye tarjeta (sola o en pago mixto con efectivo), el tiquete sale dos veces seguidas, cada una en su página: «COPIA DEL CLIENTE» y «COPIA DEL COMERCIO · adjuntar al voucher del datáfono». También al reimprimir. Se puede apagar en la ventana de cobro.
- **Redondeo del total.** El total de cada tiquete se redondea al colón más cercano (configurable a múltiplos de ₡5 o ₡10 en Tienda → Configuración): los precios pueden traer céntimos. La caja y el tiquete muestran el redondeo; funciona sin internet y el servidor acepta lo cobrado si está dentro de lo que el redondeo permite.
- **Nuevo formato del tiquete**, parecido al de las facturas que ya usaban las tiendas: encabezado con razón social, cédula, dirección y teléfono; «Tiquete de contado»; número, fecha con hora, caja y cliente; detalle en dos renglones por producto; Sub Total, Descuento, Redondeo y Total; «Paga con» y «Vuelto»; cajero y mensajes al pie. Montos como 15.000,00.

## 1.29.0 — 20 nov 2026 — Productos exclusivos de una tienda y carga del inventario de la tienda principal
- **Productos exclusivos de una tienda.** Un producto puede pertenecer a una sola tienda: se ve en la caja y en el panel de esa tienda (Inventario muestra la insignia «Solo en …»), pero **no aparece en los pedidos de vendedores, en las facturas ni en la caja de las demás tiendas**, y la caja no lo sugiere al pedir mercadería a la bodega (no lo lleva la fábrica). Al crear un producto en Inventario hay un selector «Exclusivo de una tienda (opcional)».
- **Código libre para los exclusivos.** El formato estándar del catálogo («KW 223») no se exige a los productos exclusivos de una tienda: conservan el código que ya usaban (hasta 30 caracteres). Para el resto no cambia nada; la validación del formato se movió al servidor.
- **Carga inicial del inventario de la tienda principal** (una sola vez, hecha con un script): 319 productos con su existencia y costo, código de barras igual al código del producto, y el movimiento «ingreso inicial» de cada uno. Los productos sin existencia o sin precio quedan creados y listos. La carga **no usa el flujo normal de traspasos**: registra un solo asiento de apertura (Debe 1305 Inventario de Tiendas / Haber 3300 Utilidades acumuladas) por el valor al costo de lo cargado, para que la contabilidad parta de lo que ya existía.
- La tienda principal pasa a llamarse **Soxlandia Paso de la Vaca** (el código interno T01 y los números de tiquete no cambian) y se completan su razón social, cédula jurídica, teléfono y dirección para el tiquete.
- Nota: las versiones 1.26.0 a 1.28.2 se publicaron sin entrada en este registro.

## 1.25.0 — 28 oct 2026 — Sistema de marcas unificado, sin geolocalización, con historial y tolerancias configurables
- **Sin geolocalización.** El celular ya no pide ni envía la ubicación: el QR de la pantalla solo se ve en la empresa, así que escanearlo prueba que la persona está ahí. Se quitaron las coordenadas, el radio y la distancia de los puntos de marca y de las marcas (al arrancar, el sistema borra esas columnas de la base). Ya no existe el estado «Por revisar»: cada marca queda «Sumada al día» o «No se sumó» (día ya decidido o planilla aprobada).
- **Un solo menú: «Sistema de marcas»** (en Planilla), con pestañas **Marcas del celular**, **Pantallas del QR** y **Celulares y PIN** (las dos últimas solo para el administrador del sistema). Los enlaces viejos redirigen a la pestaña que corresponde. «Asistencia» y «Marcas a mano» siguen aparte.
- **El celular dice siempre si la marca quedó registrada:** cuadro verde «✓ Marca registrada», rojo «✗ No se registró su marca» con el motivo (sin internet, servidor lento, PIN, QR vencido o faltante), azul si ya tenía una marca reciente y ámbar «No sabemos si quedó registrada» cuando la señal falla justo al enviar, con botón **Reintentar**. Si no hay conexión se avisa y se bloquea el botón. El envío se reintenta solo dos veces y cada toque lleva un identificador: si la respuesta se perdió pero el servidor ya había guardado la marca, el reintento recibe esa misma marca y **no se duplica**. La página despierta el servidor al abrirse (el QR dura poco y el servidor en reposo tarda unos segundos).
- **Historial de marcas en el celular (solo para consultar):** con el PIN, o automáticamente después de marcar, se ven los últimos días con entrada y salida de cada uno, el horario y si fueron a tiempo o cuántos minutos tarde/antes. Hoy, mientras no termina el horario, la salida queda vacía («En el trabajo»). Se configura en Parámetros: `MARCA_HISTORICO_DIAS` (14) y `MARCA_HISTORICO_PUNTUALIDAD` (1 = mostrar a tiempo/tarde; 0 = solo las horas).
- **Parámetros de planilla → «Tolerancias de las marcas»** (sección nueva): minutos de tolerancia de la **entrada**, la **salida de la jornada**, la **salida a almuerzo** y el **regreso del almuerzo**, mostrando la hora que sale del horario de la fábrica (por ejemplo 8:00 a. m.) y desde cuándo se marca tarde. La tolerancia única de ± minutos se separó en entrada y salida; al arrancar, los nuevos valores heredan el que ya estaba configurado y el parámetro viejo se elimina. El almuerzo puede tener **hora fija para todos** (12:00 por defecto, configurable).
- **Almuerzo: evidencia y decide administración.** Con las 4 marcas, salir a almorzar antes de la hora fija o regresar después (pasada la tolerancia) deja una incidencia con la hora y los minutos («Regresó del almuerzo a las 13:25; debía regresar a las 13:00… el almuerzo duró 85 min»). En las anomalías del empleado, las de regreso tarde o almuerzo largo traen el botón **«Descontar el exceso»** (con confirmación): el día queda con una decisión de «almuerzo de otra duración» y se rebaja solo lo que realmente pasó de la hora, con la compensación semanal. Si no se pulsa, el pago no cambia. La decisión «almuerzo de otra duración» ahora también funciona en días con las 4 marcas.

## 1.24.3 — 28 oct 2026 — La «Verificación de cálculos» ya conoce los préstamos y los viáticos
- **Corrección:** en el panel del sistema, la regla «Planilla: deducciones = CCSS + Banco Popular + renta + deudas; neto = bruto − deducciones» marcaba 7 líneas como diferencias porque no conocía las columnas nuevas: los **préstamos y embargos** (1.22.0) y los **viáticos** (1.17.0, que se suman al neto). Los montos de las planillas estaban bien (revisados en la base de producción, solo lectura). La regla ahora es «deducciones = CCSS + Banco Popular + renta + deudas + préstamos y embargos; neto = bruto − deducciones + viáticos» y da 0 diferencias.

## 1.24.2 — 28 oct 2026 — TXT del banco sin símbolos y lista de anomalías visible
- **TXT del banco: la descripción ya no se escribe a mano.** El banco rechaza el archivo si la descripción trae símbolos como «/» (por ejemplo una fecha escrita 19/10). Ahora la descripción sale sola del período («SEMANAL 19 AL 25 OCT»), tanto en el nombre del archivo como dentro de él, y solo puede tener letras, números y espacios. La «/» tampoco pasa en nombres u otros textos del archivo. Se quitó el campo de descripción; la pantalla muestra la que se usa.
- **Solo se anota lo que tuvo consecuencia.** Una llegada tarde o una salida antes de la hora solo salen como anomalía si **de verdad se rebajaron horas** de ese día (ya con la compensación de la semana y sin las que se justificaron); si cuando se hizo la asistencia no hubo problema (dentro de la tolerancia, compensado con horas de más, justificado o sin rebajo por no estar verificado), no se anota. Las **ausencias injustificadas** siguen saliendo (día descontado o decidido como injustificado). Las que ya estaban pendientes y no cumplen esto desaparecen solas; lo descartado o con carta emitida se conserva.
- **Corrección en «Anomalías»:** desde la 1.23.0, cuando había incidencias pendientes el panel mostraba solo el resumen («2 salidas antes de la hora, 1 llegada tarde…») y **no la lista con el detalle** (fecha, hora y minutos de cada una). Ahora la lista siempre se ve. Además hay un filtro **«Ver desde / Hasta»** para mirar solo un período (por ejemplo la semana de la planilla); lo que no se ve tampoco entra a la carta de amonestación.

## 1.24.1 — 28 oct 2026 — Confirmar antes de aprobar y poder deshacer una aprobación hecha por error
- **Confirmación antes de «Aprobar y generar asiento»:** ahora pregunta, con el resumen de la planilla (empleados, neto y bruto) y lo que se registra (asiento contable y baja de saldos de deudas, préstamos y embargos). Se aprueba solo con «Sí, aprobar y generar asiento».
- **«Deshacer aprobación (sin rastro)»** — solo para el administrador del sistema, en una planilla **aprobada y no pagada**: **borra su asiento contable** (no deja reversa en los libros), devuelve los saldos de deudas, préstamos y embargos que se habían descontado y la planilla vuelve a **borrador** (se puede recalcular y aprobar de nuevo, o eliminar con «Eliminar borrador»). Pide escribir DESHACER. No funciona si ya está pagada (primero se reversa el pago) ni si el mes contable está cerrado. En la bitácora de accesos queda **una línea** de quién lo hizo y cuándo, a propósito: es el registro de seguridad del sistema, no los libros. «Anular planilla» sigue existiendo y sí deja reversas contables.

## 1.24.0 — 28 oct 2026 — Socios: se calculan y se pagan las cargas, pero no se les deposita
- **Nueva forma de pago «No se le deposita (socio)»** en la ficha del empleado (junto a «Transferencia» y «Efectivo»). Para los socios: la planilla los **calcula igual** (salario, CCSS, cargas patronales y provisiones) y **salen en el libro de salarios** para el cálculo de la Caja, pero **no van en el TXT del banco**, ni se listan como efectivo, ni se les paga.
- **Archivo del banco:** los socios quedan fuera del TXT y la pantalla del banco los lista aparte («No se depositan: …») con su monto.
- **Pago de la planilla:** al marcar la planilla como pagada, el asiento sale de caja o banco **solo por lo que se deposita** (neto sin los socios); el neto de los socios sigue como «Salarios por pagar». La descripción del asiento lo dice. Pagar un neto que no se deposita hacía que la caja o el banco bajaran por plata que nunca salió.
- **Libro de salarios (Excel de la planilla):** debajo del TOTAL salen las líneas «MENOS: SALARIO: …» de cada socio y **«NETO A DEPOSITAR»**, igual que la planilla manual. En el informe «Libro de salarios» hay una columna nueva «Neto a depositar (sin socios)».
- En la pantalla de la planilla se ve «Neto a depositar» y de quiénes es el resto.
- Para usarlo: en la ficha de cada socio, «Forma de pago» → «No se le deposita (socio)». Si algún socio no tiene cédula registrada, hay que ponérsela: el reporte de la CCSS la pide.

## 1.23.3 — 28 oct 2026 — Totales del libro y aviso de horas dudosas en «Marcas a mano»
- **Aviso de horas que parecen un error de digitación** en «Marcas a mano»: si una entrada es antes de las 5:00 (ej. 01:00 en vez de 08:00), una salida después de las 22:00 o una jornada de más de 12 horas, la fila muestra «⚠ Entrada a las 01:00: ¿es correcta?» y al guardar pide confirmar los días dudosos («Revisar» o «Sí, guardar así»). Caso real: una entrada de sábado digitada como 01:00 daba 11 horas en vez de 5 y salían 6 horas extra de más.
- **Totales:** en el Excel «Libro de salarios» de la planilla, la fila TOTAL solo sumaba el bruto, el neto, las cargas, las provisiones y los viáticos. Ahora suma **cada columna**: salario base, descuentos por ausencias y por horas faltantes, horas y monto de extras, feriado/domingo, SEM, IVM, Banco Popular, renta, deudas, **préstamos y embargos** y neto, como la planilla manual.

## 1.23.2 — 28 oct 2026 — Los préstamos y embargos no se descontaban en la planilla de la semana pasada
- **Corrección:** el formulario de «Préstamos y embargos» ponía por defecto «se descuenta desde» el **día en que se anotaba**, y una planilla de una semana anterior (que es lo normal: se arma después) veía el descuento como «todavía no empieza» y no lo aplicaba. Resultado: el libro de salarios salía con 0 en «Préstamos y embargos». Ahora **«desde» es opcional y vacío = aplica a cualquier planilla que se arme** (también a la semana pasada); solo se pone una fecha si el descuento empieza después. Los préstamos que ya se anotaron con el «desde» automático se corrigen solos al arrancar el servidor (una sola vez; no toca fechas puestas a propósito). Después hay que usar **Recalcular** en la planilla en borrador.

## 1.23.1 — 28 oct 2026 — «Días sin marcas» según el horario de cada persona
- **Corrección:** el aviso «N empleado(s) no tienen marcas del reloj en este período» de la planilla contaba **todos los sábados** como días que debieron tener marcas, aunque la persona no trabaje los sábados (ej. 50 h de lunes a viernes). Ahora solo cuentan los días de **su propio horario por día** (o el de la fábrica si no tiene propio): quien no trabaja los sábados no los debe, y quien trabaja domingos como día normal sí los tiene. No cambiaba ningún monto, pero obligaba a marcar «Pagar igual la jornada completa» para aprobar. Para que desaparezca de una planilla en borrador, use **Recalcular**.

## 1.23.0 — 28 oct 2026 — Embargos y préstamos del banco más simples, personal de tienda en «Marcas a mano» y arreglos
- **Préstamos y embargos: solo el monto y cada cuánto.** El botón de la ficha ahora es **«Préstamos y embargos»** y el formulario pide únicamente **qué es** (préstamo del Banco Popular o embargo), el **monto** y **cada cuánto se descuenta**: por semana, por mes o, en embargos, también por quincena. Todo lo demás (número de operación o expediente, fechas, saldo) queda en «Más opciones» y es opcional; el descuento empieza hoy si no se indica otra fecha. La planilla lo reparte sola: en la semanal, lo anotado «por semana» se descuenta igual cada semana, y lo anotado «por mes» o «por quincena» se divide entre los sábados de ese mes o de esa quincena (el último absorbe el redondeo, así que el período suma exacto). En planillas quincenales y mensuales se convierte según corresponda.
  - Orden de descuento: primero los **embargos**, luego los préstamos del banco y al final las deudas con la empresa. Salen en la colilla («Embargo exp. 24-001234», «Préstamo Banco Popular»), el detalle y el Excel como «Préstamos y embargos». Los que se anotaron en la 1.22.0 siguen valiendo (por mes).
  - Aviso: el sistema **no limita** el embargo a lo que permite la ley (parte inembargable del salario, art. 172 del Código de Trabajo): el monto es el que digite quien lo anota.
- **Anomalías que salen solas de la asistencia.** Al abrir «Anomalías» de un empleado (o al importar, anotar marcas a mano o resolver un día) el sistema revisa su asistencia ya registrada y deja como pendientes: **llegadas tarde** (más de 10 minutos después de su hora de entrada), **salidas antes de la hora** (cuando de verdad faltó tiempo: entrar y salir más temprano cumpliendo las horas no cuenta) y **ausencias injustificadas**, además de los almuerzos fuera de lo normal. Cada una dice qué pasó y cuántos minutos (ej. «Salió a las 12:00; su horario de salida es a las 17:00»), las que normalmente justifican una carta salen con «Puede llevar carta» y hay un botón «Marcar todas las pendientes» para generarla de una vez. Si después se justifica la ausencia o se corrige la asistencia, la pendiente desaparece sola; lo que se descartó o ya llevó carta no reaparece. No cambian el pago. No cuentan los días con una marca por confirmar, feriados, domingos ni puestos de confianza.
- **Mensaje más claro:** al decidir sobre horas faltantes de un día con una marca por confirmar, ya no dice «no tiene marcas completas», sino que el sistema sospecha que falta la entrada o la salida y que primero hay que confirmar la hora con «Se anotó hora manual».
- **El personal de tienda ya aparece en «Marcas a mano»** (se identifica con la insignia «Tienda»). Tienen la fila del **domingo** y una casilla **«Libre (se paga)»** para los días libres: queda como ausencia justificada, no se descuenta, y se puede cambiar después por horas desde la misma pantalla. «No vino» sigue descontando. Se mantienen las reglas de siempre: no se pisan días ya decididos (por ejemplo los de «Horas de tienda») ni de planillas aprobadas, y los puestos de confianza y de prueba siguen fuera. «Horas de tienda» sigue funcionando igual.
- **Decisiones sobre días anotados a mano (corrección):** en un día anotado a mano en que la persona salió temprano (ej. 8:00 a 12:00), «Horas faltantes justificadas / injustificadas» y «El almuerzo fue de otra duración» fallaban con «Este día no tiene marcas completas: resolvelo con hora manual», porque al guardar se volvía a sospechar de la salida temprana. Ahora se puede decidir normalmente (justificar no descuenta nada; no justificar descuenta las horas que faltan). En un día que sí tiene una marca faltante del reloj, esas decisiones siguen sin estar permitidas (se resuelve con hora manual).
- Aviso: un día anotado a mano ya descuenta por sí solo las horas que faltan; solo hace falta decidir si se quiere **justificarlas**.

## 1.22.0 — 28 oct 2026 — Préstamos del Banco Popular por sábados y marcas a mano confirmadas
- **Préstamos del Banco Popular.** En Empleados, botón **«Préstamos banco»**: se anota el número de operación, la **cuota mensual que manda el banco**, desde cuándo (y hasta cuándo, si se sabe) y, si se quiere, el saldo. En la planilla **semanal** la cuota mensual se reparte entre los **sábados del mes** (4 o 5): ₡100 000 son ₡25 000 por semana en un mes de 4 sábados y ₡20 000 en uno de 5; la semana cuenta para el mes de su sábado y el último sábado absorbe el redondeo, así que el mes suma exactamente la cuota. En planillas quincenales se descuenta la mitad y en las mensuales la cuota completa. Cuando el banco cambia la cuota, se edita ahí. El panel muestra el reparto del mes en curso.
  - Va **después de la CCSS y la renta y antes de las deudas con la empresa**, nunca más que el saldo ni más de lo disponible, y queda en la colilla, el detalle de la línea, el Excel de la planilla y el libro de salarios («Préstamos Banco Popular»). Si se lleva saldo, baja al aprobar y se restituye al anular.
  - No es plata prestada por la empresa: no sale de caja ni es cuenta por cobrar. Contablemente queda en la cuenta nueva **2160 «Deducciones a Terceros por Pagar»** hasta que se gire al banco. **Los embargos se dejan como están** (sin cambios).
- **Marcas a mano confirmadas.** Las horas anotadas en «Marcas a mano» ya no se tratan como una «marca que se olvidó»: si alguien entró a las 8:00 y salió a las 12:00, son 4 h trabajadas y **se descuentan las 4 h que faltan** sin esperar una decisión (antes se estimaba la salida a las 17:00 y salía como «marca faltante»). Se mantiene al recalcular. Con las marcas del reloj la regla de «marca olvidada» sigue igual. Una sola marca sigue pidiendo decisión.
- **La semana manda: las horas que faltan un día se compensan con las que sobran otro.** Antes cada día se juzgaba solo: si alguien trabajaba 8 h cuando el horario esperaba 9 (martes a jueves) se le descontaba 1 h por día, aunque en la semana hubiera trabajado más de 48 h (y a la vez se le pagaban como extra las horas de más de otros días). Ahora, dentro de cada semana (lunes a domingo), las horas que faltaron por las marcas se **compensan** con las horas de más de otros días: ni se descuentan ni se pagan como extra, y solo se descuenta lo que falte al cerrar la semana; lo que pase de 48 h en la semana sigue siendo extra. Ejemplo: 3 días con 1 h de menos y 48 h 30 min en la semana = no se descuenta nada y se pagan 30 min extra; con 45 h en la semana se descuentan las 3 h. Lo que administración decidió descontar a mano («horas faltantes injustificadas», incapacidades) **no** se compensa. La pantalla de Asistencia muestra, por empleado y por semana, lo trabajado frente a lo esperado, lo compensado y lo que realmente se descuenta, y cada día dice qué pasa con sus horas.
- **Resumen de horas por empleado:** los días con marca faltante o ambigua traen una hora **estimada**, y ya no se cuentan como trabajadas (antes mostraba «trabajó 48:00 de 48:00» con un día estimado); se avisa cuántos días quedan por confirmar.

## 1.21.0 — 28 oct 2026 — Incapacidades y jornada ordinaria pactada de más de 48 horas (ej. 50 horas de lunes a viernes)
- **Incapacidades.** Nueva decisión al resolver un día en Asistencia: **«Incapacidad (la empresa paga solo una parte)»**. La empresa paga el **50 %** de esas horas (parámetro `INCAPACIDAD_PAGO_EMPRESA_PORCENTAJE`, que se puede cambiar en cada decisión: por ejemplo 0 % si la CCSS paga desde el cuarto día) y el resto se descuenta como horas no pagadas. Sirve para un día completo (sin marcas), para unas horas concretas («horas que cubre la incapacidad») o para el día en que se fue enfermo (cubre lo que faltó). Se anota el número de boleta como motivo y se adjunta la foto o el PDF. También se puede aplicar a varios días juntos. Sale como «Incapacidad» en el informe de asistencia. Ejemplo: ₡120 000 semanales con 5 días de 10 h y un día de incapacidad = ₡108 000 (se paga la mitad de ese día).
- **Jornada ordinaria pactada: nuevo dato en la ficha «Jornada ordinaria pactada, en horas por semana»** (en «Jornada y almuerzo»). Para un acuerdo especial, como quien trabaja **50 horas de lunes a viernes y su salario ya cubre las 50**: esas horas **no son extra**; solo lo que pase de ahí en la semana se paga a tiempo y medio, y la hora vale el salario ÷ esas horas. Vacío para todos los demás: ellos siguen con el tope de 48 horas por semana. Solo el administrador del sistema o la gerencia general lo pueden poner; en la lista se ve la insignia «Jornada de N h».
- **Corrección:** las horas por día de quien tiene horas por semana pactadas se calculaban dividiendo entre 6 (lunes a sábado) aunque trabajara 5 días: 50 h daban 8 h 20 min por día, con extras falsas todos los días y ausencias descontadas de menos (1/6 en vez de 1/5 del salario). Ahora se dividen entre los **días de su horario propio** (5 en este caso: 10 h por día y la ausencia descuenta 1/5). Sin horario propio se sigue asumiendo lunes a sábado: por eso la ficha avisa que hay que anotar su horario por día.
- Pruebas nuevas con este caso (semana de 50 h sin extra, ausencia de un día, un día de 11 h con 1 h extra, y quien no tiene el acuerdo sigue con 2 h extra sobre 48).

## 1.20.1 — 27 oct 2026 — La pantalla del punto ya no pide «¿Sigue ahí?» y tiene modo pantalla completa
- **Sin cierre por inactividad en las pantallas de marca** (`/punto` y `/marcar`): no usan la sesión del sistema, así que el aviso «¿Sigue ahí? Su sesión se cerrará…» ya no aparece sobre el QR aunque el navegador tenga una sesión abierta. El resto del sistema conserva su control de inactividad.
- **Pantalla completa y bloqueo** en la pantalla del punto: un botón la pone en pantalla completa, la mantiene encendida e ignora los toques (nadie cierra o cambia la página por accidente). **Para salir hay que mantener presionada la hora 3 segundos** (o Esc en un teclado). La pantalla cubre también el pie de página. En un iPad sin pantalla completa real se avisa cómo ocultar las barras con «Añadir a pantalla de inicio».

## 1.20.0 — 27 oct 2026 — Empleado de prueba para probar la marca
- En la ficha del empleado, casilla **«Empleado de prueba»** (solo la ve y la puede marcar el administrador del sistema; no se puede en alguien que ya tiene planillas pagadas). Sirve para probar cómo marca el personal (celular, PIN y QR) sin dejar rastro:
  - **Nunca entra a una planilla**, no genera días de asistencia, no sale en el informe de empleados ni en la importación del reloj o del Excel de empleados.
  - Sus marcas del celular **sí quedan registradas** y se ven en «Marcas del celular», con el aviso «no genera asistencia ni planilla»; no se suman a ningún día. «Marcas a mano» también lo omite.
  - Lleva la insignia **«De prueba»** en Empleados y en «Celulares y PIN».

## 1.19.0 — 27 oct 2026 — Marcar desde el celular: PIN, celular único y QR que cambia
- **Un celular y un PIN por empleado.** Nueva pantalla del administrador del sistema: Planilla → «Celulares y PIN». Le da a cada empleado un **código de activación de un solo uso** (vale 24 horas, se muestra como QR y enlace). El empleado lo abre en **su** celular (`/marcar`), elige un **PIN de 6 números que solo él conoce** (no se aceptan 123456, 111111, etc.) y ese celular queda registrado.
- **El celular es la llave.** Al activarse, el celular genera una llave de seguridad que **no se puede sacar de él**; cada verificación va firmada con esa llave sobre un reto de un solo uso (60 s). Copiar el PIN, el enlace o una captura no sirve desde otro aparato. Una repetición del mismo envío tampoco pasa.
- **Intentos:** 5 fallos (PIN o celular distinto) bloquean al empleado 15 minutos; todo intento fallido, bloqueo, activación y reset queda en la bitácora.
- **Solo el administrador del sistema** puede dar un código nuevo (cambia de celular: borra el anterior y el PIN) o **liberar** (quita celular y PIN sin dar código). Ni la gerencia puede. No incluye puestos de confianza ni quien no usa reloj.
- **Pantalla del punto (QR que cambia).** Planilla → «Puntos de marca» (administrador del sistema): se crea el punto de la empresa (con «Usar mi ubicación actual», radio de 100 m) y se conecta una tablet o monitor con un enlace de un solo uso. Esa pantalla (`/punto`) muestra en grande un QR que **cambia cada 30 segundos** y no se apaga. Una foto del QR deja de servir a los 30–60 s.
- **Marcar.** El empleado escanea el QR con la cámara de su celular, escribe su PIN y listo: la hora la pone el servidor (hora de Costa Rica), y se firma con el celular registrado. Dos toques seguidos (menos de 2 min) cuentan como uno.
- **La ubicación no bloquea, solo verifica.** Dentro del radio y con buena precisión = «verificada». Fuera de zona, imprecisa o sin permiso = la marca **se guarda y se paga igual**, y queda «por revisar» en Planilla → «Marcas del celular» (con distancia y motivo): nadie pierde pago por un GPS flojo. Sin QR vigente no se puede marcar en la empresa.
- **Se mezcla con el reloj.** La marca entra a las del día y pasa por las mismas reglas (tolerancia, almuerzo fijo, marcas que faltan, anomalías). Si el archivo del reloj se importa después, **suma** y no borra lo marcado en el celular. El día muestra la insignia «Con celular». No toca días ya decididos, de planillas aprobadas ni del personal de tienda (sus horas siguen en «Horas de tienda»).
- Un tope de velocidad holgado en estas rutas: muchos empleados marcan a la vez desde el mismo wifi sin bloquearse; los intentos de PIN se frenan por empleado.

## 1.18.0 — 27 oct 2026 — Marcas a mano, justificante de viáticos, pensionado y anomalías del empleado
- **Marcas a mano (reloj dañado):** nueva pantalla Planilla → «Marcas a mano», solo para el administrador del sistema y la gerencia general. Cuadrícula por semana, colaborador y día con entrada, salida a almuerzo, regreso y salida (se escribe 8:00 o 1305); casilla «No vino». Pasan por las mismas reglas del reloj (tolerancia, almuerzo fijo, marcas que faltan) y se ve el resultado de cada día al guardar. Cada día queda marcado «Anotada a mano» con quién y cuándo lo anotó, y en la bitácora. No se tocan días de planillas aprobadas ni días ya decididos; un archivo del reloj que se importe después no pisa lo anotado a mano.
- **Viáticos con justificante:** al anotar un viático en la planilla hay una caja de texto obligatoria para el justificante (para qué fue y qué comprobante tiene). Queda en la línea, en el detalle y en el Excel del libro de salarios.
- **Pensionado que sigue trabajando:** en la ficha del empleado, casilla «Cotiza al IVM». Desmarcada, la planilla le rebaja solo SEM y Banco Popular (6,5 %) y la renta se calcula sin esa deducción de IVM. Aparece una insignia «Pensionado».
- **Anomalías del empleado:** el almuerzo de un día con las 4 marcas que dura menos de 30 minutos o más de la hora más la tolerancia (10 min) **ya no cambia el pago** (siempre se descuenta la hora fija); se anota solo como anomalía del empleado. También se pueden anotar a mano (tardanza, salida temprana, ausencia, otro). Cada anomalía se puede descartar (con motivo) o incluir en una **carta de amonestación**: un borrador en PDF con los hechos, líneas de firma y de «se negó a firmar», que debe revisar el asesor legal antes de entregarse. Quedan como «carta emitida». Las pendientes salen en «Para hacer hoy» y con un número en el botón «Anomalías» de cada empleado.
- Parámetro nuevo: `ALMUERZO_ANOMALIA_CORTO_MINUTOS` (30).

## 1.17.3 — 26 oct 2026 — El almuerzo depende del largo de la jornada, no del día
- Un **sábado completo** (ej. 9 a 6) ya descuenta el almuerzo como cualquier otro día: antes el editor del horario sumaba una hora de más (57 h en lugar de 56 con siete días de 9 a 6) y el cálculo de lo esperado quedaba una hora alto, lo que habría descontado de más. El sábado corto (8 a 1) sigue sin almuerzo. Se aplica a todos los días: el almuerzo se resta cuando la jornada del día pasa de 6 horas.
- Igual en «Horas de tienda» al proponer los valores de cada día.

## 1.17.2 — 26 oct 2026 — Tope semanal de 48 horas ordinarias
- Si en una semana (lunes a domingo) se superan las **48 horas ordinarias**, lo que pasa se paga como **hora extra desde el primer minuto**, aunque ningún día haya pasado de su límite diario (ej. quien trabaja 7 días de 8 horas). Se cuentan solo los días ordinarios con marcas confirmadas, y la extra que ya salió por día no se paga dos veces; cada semana se cuenta aparte.
- El tope es el parámetro **TOPE_ORDINARIAS_SEMANA_HORAS** (48), en Planilla → Parámetros.

## 1.17.1 — 26 oct 2026 — Se quita el «contrato especial de horas» de la ficha del empleado
- Ya no aparece el campo «Contrato especial: horas ordinarias por semana»: podía dar a malos entendidos. En comercio la semana se paga sobre 56 horas por el sector «comercio», sin necesidad de ese campo.
- A los empleados de comercio que tenían «56» escrito ahí se les quita al arrancar el servidor (el valor de la hora no cambia: salario ÷ 56; solo vuelve el día ordinario a 8 horas, que es lo correcto).

## 1.17.0 — 26 oct 2026 — Viáticos en la planilla y domingo en el horario
- Cada empleado de una planilla en **borrador** tiene un campo **Viáticos ₡**: se anotan a mano y van **fuera de los cálculos de planilla** (no entran al bruto, ni a la CCSS, ni a la renta, ni a las provisiones). Solo se suman a lo que se le paga (neto), al archivo del Banco Popular y a la colilla.
- Los viáticos se guardan en la planilla: un recálculo no los pierde. Después de aprobar ya no se cambian.
- Contabilidad: nueva cuenta **5230 Viáticos**; al aprobar, el asiento carga los viáticos a esa cuenta y cuadra con el neto por pagar.
- La colilla muestra una línea «Viáticos (no afectos a cargas)» y el libro de salarios (Excel) trae su columna.
- **El horario por día ahora incluye el domingo** (lunes a domingo), también en «Horas de tienda». El **día sin horario es el día libre** de la persona (en comercio se paga, por eso 56 horas; en industria no). Quien tiene el domingo en su horario lo trabaja como un **día normal** de su semana (sin pago especial, y si falta es una ausencia); quien no lo tiene sigue con el domingo como descanso y trabajarlo se paga como día especial.

## 1.16.2 — 26 oct 2026 — Importar empleados: más claro de usar
- El selector de archivo tiene el mismo estilo que el de Asistencia (en vez del botón del navegador) y el botón «Importar desde Excel» lleva ícono.
- El panel se puede cerrar (X) y, al guardar, muestra la confirmación con «Importar otro archivo» y «Cerrar»; se limpia solo para la próxima vez.
- Quien está en el sistema pero no en el archivo se muestra **arriba** de la lista, con atajos «Marcar para eliminar a los N que se pueden» y «Dejar todos como están»; después de guardar, si alguno quedó sin decidir, el aviso trae «Decidir ahora».
- La lista de vista previa es más alta, para ver más filas sin desplazarse tanto.

## 1.16.1 — 26 oct 2026 — Departamento del empleado, separado del puesto
- Nuevo campo **«Departamento o lugar de trabajo»** (oficina central, bodega, acabado, una tienda…), distinto del **puesto** (gerente comercial, bodeguero…). Se llena en la ficha, en la importación desde Excel y sale en el informe «Empleados y salarios».
- La importación ya no pisa el puesto con el departamento.

## 1.16.0 — 26 oct 2026 — Importar empleados desde Excel y informe de salarios
- **Importar empleados desde Excel** (Planilla → Empleados → «Importar desde Excel»): se sube el archivo, se ve una **vista previa** (quién se crea, quién cambia y qué, qué está mal) y solo entonces se guarda. Reconoce a quien ya existe por cédula o por nombre; una celda vacía **nunca borra** lo que ya está; a los nuevos sin número de reloj se les pone uno provisional que se reemplaza al vincularlos con el archivo del reloj.
- **Quien está en el sistema y no en el archivo** se muestra aparte y no se toca si no se decide: **eliminar** (si no tiene nada registrado), **dar de baja** (cese, conserva el historial y quita el acceso) o, solo el **administrador del sistema**, **eliminar con todo su historial** (datos de prueba): borra su asistencia, sus líneas en planillas en borrador o anuladas y sus deudas (cerrando bien los asientos), y recalcula los totales de esas planillas. Si sale en una planilla aprobada o pagada no se borra hasta anularla. También hay un botón «Eliminar» en cada empleado (solo administrador del sistema). Todo queda en la bitácora.
- **Informe «Empleados y salarios»** (Planilla → Informes): salario pactado de cada empleado con su equivalente semanal y mensual, con Excel.
- Puestos de confianza y socios: se marcan como «Puesto de confianza» y no cuentan en las horas ni en las ausencias (regla de la 1.13.0).

## 1.15.0 — 26 oct 2026 — Estado de emisión de las facturas y preparación para emitir ante Hacienda
- **Estado de emisión** en Facturas, en el detalle y en el pedido, como en Alegra: **Emitida** (verde, Hacienda la aceptó), **En proceso** (gris), **Pendiente de envío** (ámbar) y **Rechazada** (rojo, con el motivo). Filtro por estado, resumen arriba y columna en el Excel.
- **Aviso al facturar:** dice con claridad si la factura quedó emitida o no (hoy: «todavía NO está emitida»), en vez de dar por hecho que crear = emitir.
- **Facturación electrónica** (nueva pantalla): datos del emisor, lista de lo que falta (llave y credenciales, CABYS, correo) y envío de pendientes.
- **Todo el camino hasta Hacienda está construido** y se activa con las llaves (`HACIENDA_MODO`): arma el XML v4.4, lo firma (XAdES) y lo envía; cada 10 minutos consulta si Hacienda aceptó o rechazó; al aceptar, entrega al cliente el XML y la respuesta por correo; una factura rechazada se corrige y se emite de nuevo con consecutivo nuevo. Hoy sigue sin conectar: nada se envía.
- **CABYS por producto** (Inventario → crear/editar) y CABYS predeterminado.
- «Para hacer hoy» avisa de facturas rechazadas y sin enviar.
- Guía de activación: `docs/FACTURACION_ELECTRONICA.md`. Pendiente antes de producción: nota de crédito electrónica.

## 1.14.0 — 23 oct 2026 — Reglas de asistencia más justas: tolerancia, almuerzo fijo y marcas estimadas
- **Tolerancia ±10 min en la entrada y en la salida** (parámetro `TOLERANCIA_MARCA_MINUTOS`): dentro de ella la marca cuenta como la hora del horario, sin tardanza ni extra; fuera, cuenta la hora real (08:57 con entrada a las 8 = 57 min).
- **Almuerzo como bloque fijo** (`ALMUERZO_BLOQUE_FIJO`): siempre se descuenta el almuerzo del empleado y se ignoran las marcas del medio, así que 3 o 5 marcas ya no son «ambiguas».
- **Marcas faltantes estimadas** (`MARCA_SOSPECHOSA_MINUTOS`): una marca sola, o una primera marca 2 h tarde (ej. 11:12 y 17:00), se estima con el horario y queda en «Resolver» con la hora propuesta. No se rebaja nada ni se pagan extras hasta que se confirme.
- **Marca faltante ≠ horas no trabajadas:** la primera es un olvido del reloj (sin rebajo); la segunda es tiempo real faltante verificado (se rebaja). La pantalla las muestra con nombres distintos.
- **Supervisor como verificación secundaria:** al pagar con hora manual u horario estándar se anota el supervisor que lo confirma. Sin supervisor las horas se pagan pero **no se rebaja** (`REBAJO_SOLO_VERIFICADO`); las horas de tienda digitadas cuentan como verificadas.
- **Bitácora de correcciones** (Asistencia → sección 4): quién, cuándo, motivo, supervisor, cómo estaba antes y cómo quedó. No se edita ni se borra.
- Al cambiar un parámetro de jornada, y al arrancar el servidor, se vuelven a leer los días sin resolver (no toca los resueltos ni los de planillas cerradas).
- Las reglas deben revisarse con el reglamento interno y un abogado laboral antes de aplicarlas con plata real.

## 1.13.0 — 23 oct 2026 — Los puestos de confianza quedan fuera del control del reloj
- Quien tenga **«Puesto de confianza»** (o no use el reloj) ya no aparece en Asistencia ni en sus resúmenes, se omite si sale en el archivo del reloj, no figura como «sin marcas» y sus días nunca bloquean la aprobación de una planilla. En la planilla se le paga siempre la jornada completa.
- El formulario del empleado explica esta regla y desactiva la casilla del reloj cuando el puesto es de confianza.

## 1.12.1 — 23 oct 2026 — Actualizaciones sin tropiezos
- Si hay una versión nueva publicada, el sistema lo avisa («Hay una versión nueva… Actualizar ahora») en lugar de dejar que pantallas ya cambiadas fallen en una pestaña vieja.
- Si una pestaña vieja no encuentra una pantalla, se recarga sola (también cuando el aviso lo da el empaquetador).
- El servicio que permite abrir la caja sin internet ya no guarda por error la página de inicio como si fuera un archivo, y limpia lo que hubiera quedado mal guardado.
- Al publicar, se conservan los archivos de las versiones anteriores (script `scripts/publicar-frontend.sh`) para que una pestaña abierta durante la actualización siga funcionando.

## 1.12.0 — 23 oct 2026 — Estructura de uso: pendientes, búsqueda rápida y guía de diseño (auditoría UX, olas 3 y 4)
- **«Para hacer hoy»** en el inicio: lo que necesita acción según el perfil (pedidos de tiendas por revisar o enviar, facturas vencidas o por vencer, planillas en borrador o sin pagar, inventario bajo, envíos de la caja rechazados, meses sin cerrar, pedidos sin facturar), con un clic a la pantalla correcta y contadores en el menú.
- **Búsqueda rápida** con Ctrl/Cmd + K (o la lupa del encabezado), **migas de pan**, menú abierto por defecto en pantallas grandes y nombres de sección más claros.
- **Formularios accesibles:** todas las etiquetas quedan unidas a su campo; componente `Campo` para pantallas nuevas.
- **Listas:** los filtros se recuerdan al abrir un detalle y volver, «Mostrar más» en listas largas, encabezados fijos en tablas largas y **vistas guardadas** de filtros en Pedidos y Facturas.
- **Acciones destructivas apartadas** («Eliminar» producto, «Anular» pedido) y confirmaciones propias en todos los casos.
- **Imágenes que no cargan** (logo, fotos) muestran un marcador claro en lugar de la imagen rota.
- **Uso del sistema** (Estado del sistema → Uso del sistema, solo administrador del sistema): pantallas más visitadas, uso por perfil, búsquedas sin resultado y llamadas que fallan, sin guardar lo que la gente escribe.
- **Guía de diseño** (página en el panel del administrador del sistema y `docs/GUIA_DE_DISENO.md`) y guía de pruebas con usuarios (`docs/PRUEBAS_CON_USUARIOS.md`).
- La aplicación instalada abre en la raíz y trae íconos de 192 y 512 px; el vendedor ve un aviso fijo cuando no hay internet.

## 1.11.0 — 23 oct 2026 — Mejoras de usabilidad (auditoría UX, olas 1 y 2)
Resultado de la auditoría de usabilidad (ver `docs/AUDITORIA_UX.md`).
- **Indicador de carga con red de seguridad:** barra fina arriba y anillo giratorio en las listas; si algo tarda más de 8 segundos avisa «Está tardando más de lo normal…» con botón para reintentar o recargar. Una pestaña que quedó vieja tras una actualización se recarga sola.
- **Arranque más rápido:** las pantallas se cargan cuando se necesitan; el paquete de entrada bajó de 227 KB a 98 KB comprimido. La entrada, el cambio de clave y la caja siguen abriendo sin internet.
- **Lenguaje unificado a «usted»** en todas las pantallas y en los mensajes del servidor.
- **Lectura y accesibilidad:** texto secundario más oscuro en el tema claro, texto pequeño de 12 a 13 px, anillo de foco para teclado, botones de al menos 40 px en pantallas táctiles, buscadores del vendedor con textos cortos y filtros de Pedidos que ya no se desbordan.
- **Aviso antes de cerrar la sesión por inactividad** (60 segundos, con cuenta regresiva y «Seguir trabajando»).
- **Borradores automáticos** en factura nueva, pedido nuevo, asiento manual y pago nuevo: al volver se puede recuperar lo escrito.
- **Confirmaciones propias** en lugar de las ventanas del navegador; lo irreversible (eliminar productos y clientes, convertir en prueba, reabrir el año fiscal) pide escribir una palabra.
- **Avisos globales** al guardar y en las acciones de Accesos; los botones deshabilitados dicen qué falta («Falta: el cliente, la vía de entrega…»).

## 1.10.1 — 23 oct 2026 — Tema para gerencias y ojito en las contraseñas
- El **interruptor de tema oscuro o claro** ahora también lo tienen el gerente general y la administración (gerencia). Cada persona guarda su elección en su navegador; el administrador del sistema sigue empezando en oscuro y los demás en claro.
- **Ojito para ver la contraseña** mientras se escribe: en la entrada, en cambiar contraseña (los tres campos), al desactivar la verificación en dos pasos y en la confirmación de contraseña de la caja.

## 1.10.0 — 23 oct 2026 — Tema oscuro o claro para el administrador del sistema
- La cuenta del administrador del sistema tiene un **interruptor de tema** (oscuro o claro) junto al selector de vista, en el panel, la caja y la vista de vendedor. La elección se recuerda en el navegador; el tema oscuro sigue siendo el de partida. Las demás cuentas no cambian.

## 1.9.0 — 22 oct 2026 — Datos de cada tienda y registro de actividad
- **Datos de cada tienda en el tiquete** (Tienda → Configuración): razón social, nombre comercial, cédula jurídica, teléfono, correo, dirección, mensaje al pie y leyenda legal por tienda, con vista previa. Lo que se deja vacío usa los datos generales de la empresa.
- **Registro de actividad de las tiendas** (Tienda → Actividad), solo de consulta y con descarga en CSV: lo que pasa en la caja, aunque sea sin internet, con su hora real (abrir y cerrar caja, productos quitados del tiquete, tiquetes vaciados o reimpresos, entradas sin internet, mercadería aceptada, conteos, pedidos, respaldos), los cambios hechos desde el panel (anulaciones, precios de tienda, stock mínimo, datos de la tienda, configuración del POS) y los envíos que el servidor no aceptó.

## 1.8.0 — 22 oct 2026 — Entrar sin internet y respaldo de seguridad
- **Entrar sin internet** (encargado de tienda): al entrar con internet, la computadora guarda una huella cifrada de la contraseña; si después no hay conexión (se fue la luz, se reinició el equipo) puede entrar con su correo y contraseña de siempre y seguir cobrando, recibiendo mercadería y contando inventario. Vale 30 días, se borra si el servidor rechaza la contraseña y bloquea 5 minutos tras 5 intentos fallidos. Al volver el internet la caja confirma la contraseña sola o la pide con un aviso, y envía todo lo pendiente.
- **La sesión ya no saca a la persona de la caja:** si el token vence con la caja abierta, solo se pide confirmar la contraseña (no se pierde el tiquete a medias).
- **Respaldo de seguridad** (Ventas de hoy → Respaldo de seguridad): guarda en un archivo lo que aún no se envió al sistema y permite restaurarlo si se borran los datos del navegador. Sin internet y con registros pendientes, la caja avisa «Guarde un respaldo» cada 2 horas. La caja también pide almacenamiento persistente al navegador.
- Corrección: la caja refrescaba mal el estado «con/sin internet» al volver a abrirse dentro de la misma sesión.

## 1.7.0 — 22 oct 2026 — Conteo de inventario en la tienda
- **Contar inventario desde la caja** (Inventario → Contar inventario): la tienda escribe cuántos pares hay en el estante y un motivo. **Solo puede subir** la existencia (lo que baja, baja por ventas; las correcciones hacia abajo las hace la administración desde Bodega → Ajuste), también lo exige el servidor.
- Funciona **sin internet**: la existencia sube de inmediato y el conteo se envía solo al volver la conexión, sin duplicarse.
- Cada conteo queda en el **kardex** y en la **bitácora** (quién, tienda, motivo y antes/después de cada producto), visible para el administrador del sistema. No genera asiento contable.
- La bitácora ahora muestra el nombre de las acciones «Asiento borrado» y «Conteo de inventario en tienda».

## 1.6.0 — 22 oct 2026 — La tienda trabaja sin internet: recepción de mercadería e informes en CSV
- **Recibir mercadería sin internet:** la tienda acepta el envío aunque no haya conexión; la existencia sube de inmediato y la aceptación se envía sola al volver el internet (el servidor mueve el inventario y genera el asiento; reenviar no duplica). Si el servidor no la acepta, un aviso explica por qué y permite reintentar.
- **Informes en CSV:** en la caja (sin internet) el inventario y el informe de ventas por período; en el panel, el informe de ventas (Tienda → Ventas) y las existencias o el kardex (Bodega). Archivos con «;» y coma decimal para abrirse en columnas en Excel. Las ventas ya enviadas se conservan 45 días en la computadora.
- **Tiquete:** márgenes más amplios (arriba y a los lados) para que no se corten las letras en impresoras de rollo, con ajuste en la caja (Ventas de hoy → Márgenes del tiquete) y botón de tiquete de prueba.
- **Avisos de la caja** (sin internet, mercadería en camino, errores) con color sólido y letra legible también en el tema oscuro.

## 1.5.3 — 22 oct 2026 — Ventana de cobro sin texto tapado
- Caja: el botón «Confirmar cobro» ya no tapa el contenido de la ventana de cobro (queda en un pie separado y el contenido se desplaza por encima).
- Los cuadros de instrucciones (cobro con tarjeta, SINPE y transferencia, abrir y cerrar caja) ahora son azul sólido con letra blanca para que se lean también en el tema oscuro.

## 1.5.2 — 22 oct 2026 — Arreglo al guardar mínimos de stock
- Productos de tienda: al guardar los **mínimos de stock** salía el error «put is not a function» (los precios y códigos sí se guardaban). Corregido; además, si algo falla al guardar los mínimos, el mensaje lo explica y aclara qué sí se guardó.

## 1.5.1 — 22 oct 2026 — Inventario en la caja y búsqueda de productos
- **Nuevo botón «Inventario» en la caja:** lista lo que hay en la tienda (existencias, mínimo y precio), con buscador y opción de ver también lo que no tiene existencias.
- **La búsqueda de la caja ve todo lo que está en la tienda**, también lo que aún no tiene precio de tienda: se muestra como «SIN PRECIO DE TIENDA» y explica por qué no se puede vender. La administración tiene el botón «Poner precios».
- **Pedir mercadería:** rótulo azul con letra blanca, productos con existencias en bodega primero y mensajes que explican cuando no hay productos (por ejemplo, si el Modo de prueba está apagado).
- **Modo de prueba desde la caja:** botón en la barra superior (solo administrador del sistema) para encenderlo o apagarlo sin salir de la caja.

## 1.5.0 — 22 oct 2026 — Pedidos con buscador, ingresos solo por bodega y vistas del sistema
- **Pedir mercadería con buscador y fichas:** se busca en todo el catálogo (también lo que la tienda aún no vende) y cada resultado es una tarjeta con foto, código, color, existencias en tienda y bodega, y precio. «Ver todos los productos» lista el catálogo. En la caja se sigue vendiendo solo lo que tiene precio de tienda.
- **Los ingresos de mercadería entran solo por la bodega** (también lo exige el servidor): a las tiendas llega por pedido y traspaso. Los botones Ingreso y Ajuste de Bodega solo se ven en Existencias, no en el kardex.
- **Cambio de vista** para el administrador del sistema: Administración | Caja | Vendedor, sin cerrar sesión.
- **Convertir en prueba** (solo administrador del sistema): una venta o pedido de tienda ya contabilizado se vuelve de prueba y se borran sus asientos (y reversas); queda en la bitácora y no se permite en meses cerrados.

## 1.4.0 — 22 oct 2026 — Caja guiada y productos de prueba
- **Caja (POS) rediseñada** con el estilo del resto del sistema y pensada para personal de tienda: barra con logo, estado de caja e internet siempre visibles, botones grandes con ícono, avisos grandes con botón de acción (caja cerrada, sin internet, envíos en camino, productos por acabarse, ventas por enviar), guía «Cómo hacer una venta», cobro paso a paso por forma de pago con el vuelto en grande, y apertura y cierre de caja explicados (el cierre cuenta el efectivo sin mostrar el esperado).
- **Productos de prueba** (solo el administrador del sistema): para demostrar todo el proceso sin ensuciar la contabilidad. No generan asientos ni cuentan en caja, reportes, análisis ni alertas; no se usan en pedidos de vendedores ni facturas; no se mezclan con productos reales; se ven en la caja solo con el **Modo de prueba** (Tienda → Configuración) y se eliminan con todo lo hecho con ellos.

## 1.3.0 — 22 oct 2026 — Punto de venta (POS) de las tiendas
Función nueva; lo anterior sigue igual.
- **Caja de tienda (POS)**: venta con lector de código de barras, pagos en efectivo, tarjeta, SINPE Móvil y transferencia (también divididos), vuelto, tiquete de 80 mm (régimen simplificado, sin factura electrónica), turnos de caja con arqueo y anulación de tiquetes. Funciona **sin internet**: guarda catálogo, existencias y ventas en el equipo y las envía solas al volver la conexión.
- **Perfil Encargado de tienda**: entra directo a la caja de la tienda que tiene asignada (también obligado en el servidor); su cuenta no se desconecta por inactividad durante el turno.
- **Inventario por tienda** con stock mínimo y **alertas de inventario bajo** en la caja, en el Inicio y en Tienda → Alertas. Precio de tienda y código de barras por producto y color (Tienda → Productos de tienda).
- **Pedidos de mercadería** desde la caja, con sugeridos (agotados o en el mínimo) y **seguimiento**: enviado → recibido → revisado (aceptado o corregido, con el costo especial por producto) → alistado → enviado a la tienda → recibido y aceptado por la tienda.
- **Contabilidad**: cada venta genera su asiento (caja o banco contra ventas, y costo de ventas contra Inventario de Tiendas); al aceptar la tienda un envío se genera el asiento del traslado (cuentas nuevas 1305 Inventario de Tiendas y 5460 Diferencia de costo en traslados a tiendas). Cada tienda lleva su costo promedio por producto.
- **Panel Tienda**: ventas, cajas, pedidos de tienda, alertas, productos de tienda y configuración. Las ventas de tienda entran a los tableros de Análisis y a Salud financiera, con nuevas verificaciones de cuadre.

## 1.2.0 — 20 oct 2026 — Salud financiera
Función nueva, solo para el administrador del sistema.
- Pestaña **Salud financiera** en Análisis: estado general, indicadores de liquidez, rentabilidad, eficiencia y deuda con semáforo, tendencia de ingresos, gastos y caja, y lo que se debe.
- **¿Qué no cuadra y dónde buscar?**: 39 verificaciones (las 26 reglas de integridad y 13 comparaciones nuevas entre el libro mayor y las facturas, pagos, bodega y planillas) que indican qué pasa, por dónde puede estar el origen y ejemplos concretos.
- La pestaña del navegador dice "Conejo Blanco — Administración" en el panel de administración.

## 1.1.1 — 20 oct 2026 — Análisis desde el libro mayor
- Los tableros de Análisis ahora toman todas las cifras en colones del libro mayor (ventas y costo de ventas, cartera, inventario y costo laboral), y el cliente, vendedor, producto o planilla de cada monto se obtiene del documento que originó el asiento.
- Cada pestaña muestra un "cuadre" que compara el mayor con el detalle operativo y avisa si hay diferencias.
- Planilla: si no hay planillas aprobadas explica por qué (el gasto entra al mayor al aprobar la planilla) y muestra la asistencia importada y las planillas en borrador.
- La descarga del libro mayor incluye factura, cliente, vendedor, ubicación y planilla de origen.

## 1.1.0 — 20 oct 2026 — Análisis de datos y conexiones
Funciones nuevas, solo para el administrador del sistema; todo lo anterior sigue igual.
- Sección **Análisis** con tableros de ventas (incluye análisis ABC), cartera, inventario, planilla (solo totales) y contabilidad, con filtro de fechas.
- Conjuntos de datos descargables en CSV, Excel o JSON para Power BI, Excel o Python, con vista previa. Sin claves ni datos de contacto de clientes; la planilla sale anonimizada salvo que se pida completa (queda en el registro de actividad).
- Clave de solo lectura para que Power BI o Python se actualicen solos (se muestra una vez, se puede revocar, queda en la bitácora, no incluye planilla).
- Inicio del sistema: tarjeta **Conexiones** con quién está en línea, su última actividad, último inicio de sesión y desde dónde se conectó.
- Documentación del esquema de la base de datos en `docs/BASE_DE_DATOS.md`.
- Arreglo: en el perfil oscuro no se leía el texto de los campos de formulario ni el de los botones rojos.

## 1.0.0 — 16 oct 2026 — Primera versión en uso real
Línea base con la que la planilla entra en producción.
- Pedidos, clientes, catálogo, inventario, traspasos, facturación (manual y de pedidos), notas de crédito y pagos recibidos.
- Contabilidad: catálogo de cuentas, libro diario con número de asiento, libro mayor (Excel), reportes, cierre mensual y cierre fiscal (renta), verificación de cálculos (26 reglas).
- Planilla: empleados y puestos, lector del reloj (.xls/.xlsx), asistencia, planillas con cálculo de CCSS 2026, renta, extras y feriados, colillas de pago en PDF (media carta), archivo de Banco Popular, informes y asientos contables, anulación y reversas.
- Seguridad y accesos: perfiles (sistema, gerente general, administración, contador, asistente, vendedor), permisos por cuenta, claves temporales, verificación en dos pasos, bloqueo por intentos, bitácora de accesos y registro de actividad.
- Panel del administrador del sistema: métricas del servidor, políticas, módulos, mantenimiento y exportación de datos.
