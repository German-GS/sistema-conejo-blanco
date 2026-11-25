# Administradora de tiendas — plan de trabajo (versión 2)

Documento de planeación. **Construido en la copia local (25 de noviembre de 2026); sin publicar ni activar en producción.** Primera versión: 25 de noviembre de 2026. Esta segunda versión (mismo día) **reduce el alcance** según lo que pidió el usuario: Alejandra sigue usando el perfil que tiene hoy en la caja (POS), sin entrar al panel de administración y sin rol nuevo.

## 1. Qué se necesita (lo acordado)

1. **Solo Alejandra** puede cambiar el inventario de las tiendas, **subiéndolo y bajándolo**. Las demás personas de las tiendas cobran y cuentan, pero no tocan existencias.
2. Lo hace **desde su perfil actual de la caja (POS)**.
3. **Subir una factura de compra**: registra el número de factura y lo que se compró, y eso **entra al inventario**. Nada más.
4. La factura **no genera movimientos de dinero**: no toca bancos, ni contabilidad, ni cuentas por pagar, ni el cierre de caja.

Lo que el usuario dejó fuera por ahora: acceso al panel de administración, rol nuevo, pagos a proveedores, asientos de compras.

**Nota de contexto:** lo que se vende durante el día se entrega en sobres a la fábrica, y es la fábrica la que paga salarios y horas extra. Planilla, asistencia y pago de personal nunca forman parte del trabajo de la tienda.

## 2. Situación hoy (verificado en el código)

- Alejandra tiene el rol `encargado_tienda` asignado a la tienda T01. Ese rol solo usa la caja; no ve el panel.
- Ya existe el **conteo de inventario** de la tienda (`ajustes-tienda.service.ts` y `guardarConteo` en `pos.js`): exige número de orden o factura y una nota, **solo puede subir** la existencia, queda en el kardex y en la bitácora, **no genera asiento contable** y funciona sin internet (se envía al sincronizar). Es casi lo que se pide, con dos diferencias: **solo sube** y **lo puede usar cualquier encargado** de la tienda.
- Existe un sistema de permisos por usuario (`UsuarioPermiso`), que hoy no se usa para el encargado de tienda (su lista por defecto está vacía).

## 3. Propuesta

### 3.1 Permiso individual «Modificar inventario de la tienda»

- Permiso nuevo (nombre propuesto `pos.inventario`). Se concede **a Alejandra** desde Accesos. Nadie más lo tiene por defecto, tampoco el resto de los encargados.
- **El servidor decide, no la pantalla:** si una terminal envía una entrada o un ajuste y el usuario no tiene el permiso, el servidor lo rechaza con un mensaje claro. Ocultar el botón es solo comodidad.
- Sin el permiso, el inventario de la caja queda en **solo lectura** (existencias, agotados, productos); no se muestran los botones de entrada ni de ajuste.
- Vale igual para la segunda tienda: ahí cualquiera que no tenga el permiso no puede cambiar existencias, y Alejandra, con su permiso, puede hacerlo en cualquier tienda.

### 3.2 Entrada por factura de compra (sube el inventario)

Pantalla en Inventario de la caja, visible solo con el permiso:

- **Nombre del proveedor** (obligatorio, texto libre).
- **Número de factura** (obligatorio) y fecha de la factura.
- **Monto de la factura** (obligatorio). Es solo un dato de referencia: no se contabiliza.
- **Productos y cantidades** (código, color, talla y pares), igual que el conteo de hoy.
- **Foto de la factura** (opcional): se toma con la cámara o se elige de la galería. Se reduce de tamaño antes de guardarla.
- **Nota** opcional.
- Botón «Registrar entrada».

Efecto: sube la existencia de la tienda de una vez en la terminal y se envía al servidor al sincronizar (funciona sin internet). Queda en el kardex con el número de factura, y en la bitácora con el usuario y la hora.

**No hace:** asientos, cuentas por pagar, pagos, cambios al cierre de caja, gastos ni depósitos. No pide costo por producto; el único monto es el total de la factura, como referencia.

**Protección contra duplicados:**
- No se puede registrar dos veces la misma factura del mismo proveedor (el nombre se compara sin importar mayúsculas ni tildes) en la misma tienda (se avisa antes de guardar y el servidor también lo valida).
- Un reintento por respuesta perdida no suma dos veces (misma protección que usa hoy el conteo).

### 3.3 Ajuste de inventario (sube o baja)

- Se mantiene el conteo actual y se le **agrega poder bajar** la existencia.
- Cada ajuste pide **motivo obligatorio** (ejemplos: conteo físico, mercadería dañada, pérdida, devolución al proveedor, error de ingreso) y nota.
- No puede dejar la existencia por debajo de cero.
- Queda en el kardex y en la bitácora con antes y después, para poder justificar diferencias.

### 3.4 Qué NO cambia

- El **cierre de caja** y su cuadre: las entradas y ajustes de inventario no suman ni restan dinero.
- La contabilidad y el libro mayor: no se crean asientos.
- Las ventas, las notas de crédito y los pedidos a la fábrica siguen igual.
- Alejandra sigue entrando directo a la caja, sin panel.

## 4. Qué pasa con lo ya hecho en local (sin publicar)

La primera versión del módulo de compras que ya está escrito en local **lleva contabilidad** (asiento 1305/2300, costo promedio, pagos con cuenta bancaria). Eso **ya no se pide**, por lo que:

- **No se publica como está.** Se reemplaza por la entrada por factura simple del apartado 3.2.
- Se retiran del código local: los asientos de compra, los pagos y el costo promedio de ese módulo.
- Se conserva el tipo de movimiento `compra_proveedor` (distingue en el kardex lo que entró por factura de lo que entró por conteo).
- Se conservan, sin cambio, el **libro diario de la caja abierta** y el aviso de **«Actualizar existencias»**.

## 5. Cambios técnicos previstos

**Base de datos (con respaldo antes y compatibles con la versión anterior):**
1. Agregar `compra_proveedor` al tipo de movimientos de inventario (ya está en el código local).
2. Una tabla de entradas por factura con proveedor, número, fecha, monto, foto opcional, tienda, usuario y renglones (por reemplazo de las tablas de compras locales, que nunca se publicaron). Debe haber una restricción única por tienda, proveedor (normalizado) y número de factura.
3. El permiso nuevo se guarda como dato; no requiere cambios de esquema si los permisos se almacenan como texto (se confirma al construir).

**Backend:**
- `permiso.enum.ts`: permiso nuevo.
- El servicio de ajustes de la tienda comprueba el permiso al recibir cada entrada o ajuste, acepta bajar existencias y registra las entradas por factura.
- El sincronizador de la caja acepta el nuevo tipo de envío (entradas por factura).
- Verificar que Accesos permita conceder un permiso individual a un usuario con rol de encargado.

**Frontend:**
- `pos.js`: lista local de entradas por enviar (como `ajustes`), función de registro, y el permiso del usuario guardado para que funcione sin internet.
- Cámara o galería para la foto opcional: se comprime en el dispositivo y se envía junto con la entrada al sincronizar.
- Pantalla de entrada por factura y de ajuste en el inventario de la caja, mostradas solo con el permiso.
- Sin el permiso: inventario solo lectura.

## 6. Pruebas de aceptación

- No se puede guardar sin nombre del proveedor, número de factura y monto; la foto es opcional.
- Con Alejandra (permiso): registra una factura con proveedor, número, monto y productos; la existencia sube en la terminal y, al sincronizar, en el servidor; aparece en el kardex con el número de factura.
- El mismo número de factura del mismo proveedor no se registra dos veces.
- Un ajuste a la baja reduce la existencia, exige motivo y nunca deja negativo.
- Con otro encargado (sin permiso): no ve los botones; si se fuerza un envío, el servidor lo rechaza.
- Sin internet: la entrada se guarda y se envía al volver la conexión, sin duplicarse.
- El cierre de caja da exactamente el mismo esperado antes y después de registrar una factura.
- No se crea ningún asiento contable por una entrada ni por un ajuste.
- Las integridades del libro mayor siguen en cero violaciones.

## 7. Puesta en marcha

1. No cambiar nada mientras la tienda factura. Blanco no se publica directo.
2. Preparar con `/Volumes/GG-Res/publicar.sh blanco --preparar`; el usuario lo programa (por defecto 10 p. m.) desde el Panel → Actualizaciones.
3. Antes, con respaldo: `ALTER TYPE` para el nuevo tipo de movimiento.
4. Conceder el permiso a Alejandra **después** de la actualización, con la caja cerrada, desde Accesos, y recorrer las pruebas del apartado 6 con ella.
5. Si algo falla: quitarle el permiso desde Accesos y restaurar el paquete previo.

## 8. Decisiones tomadas (25 de noviembre de 2026)

1. **Resto del personal:** deja de poder cambiar existencias; solo Alejandra, con su permiso.
2. **Foto de la factura:** sí, **opcional**.
3. **Monto:** **obligatorio**, solo como referencia, sin contabilidad.
4. **Proveedor:** **texto libre, obligatorio**. También son obligatorios el número de factura y el monto.
5. **Sobre a la fábrica:** **no se registra.** Al sobre solo va el recibo de lo vendido y el monto contado; si se compró algo, la factura de compra física viaja dentro del sobre. El sistema no lleva ese movimiento.

**Resuelto al construir:** el permiso se concede desde Accesos (Permisos de la cuenta de caja; ahí solo aparece este permiso). La foto se guarda reducida junto con la entrada y se sube aparte, después de que el servidor acepta la factura, para que una foto pesada nunca frene el envío de ventas.

## 9. Posible fase posterior (no ahora)

El primer plan incluía un rol «Administradora de tiendas» con acceso al panel de administración, limitado a las tiendas (panel de tiendas, proveedores de tienda, compras y pagos, inventario de tiendas), sin datos de fábrica, bodega, pedidos, costos de fábrica, contabilidad general ni planilla. Se descarta por ahora; si se retoma, hay que repetir la revisión de fugas de datos de fábrica con una cuenta de prueba antes de entregarlo.
