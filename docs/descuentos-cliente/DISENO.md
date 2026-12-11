# Descuentos por cliente (diseño)

**Estado:** en desarrollo (dev). No publicado.

## Regla
- El precio base de todo producto es **LISTA #10** (colones por docena, sin IVA) ÷ 12 por par.
- Cada cliente puede tener:
  1. **Descuento por línea:** un % fijo por producto (código). Ejemplo: `KW 093 3S` → 4 %, `KW 093 2S` → 5 %.
  2. **Descuento general:** un % para todos sus productos (`clientes.descuento_porcentaje`).
- **Nunca se apilan.** Para cada línea se usa un solo porcentaje, en este orden:
  1. el descuento por línea del cliente, si existe;
  2. si no, el general, si es mayor que 0;
  3. si no, sin descuento fijo (aplica la regla anterior del vendedor, con tope).
- El descuento lo administra el **perfil del cliente**. Cuando el cliente tiene un descuento fijo para la línea, el pedido no puede cambiarlo.
- Las tiendas son clientes como cualquier otro: su descuento sobre LISTA #10 es su margen.
- Sociedades y cédulas: cada factura sale a nombre de la sociedad que emite; la consolidación contable (eliminar ventas entre sociedades) es un tema aparte.

## Decisiones a confirmar
- Un descuento general de 0 cuenta como «sin descuento fijo», para no bloquear a los clientes que ya tienen el campo en 0.
- Un descuento por línea de 0 sí cuenta como fijo: esa línea no admite descuento desde el pedido.
- Antes, `clientes.descuento_porcentaje` era solo un **tope** para el vendedor. Con esta regla pasa a ser un **descuento fijo** automático.

## Datos
- Tabla `cliente_descuentos_linea` (cliente_id, producto_id, porcentaje), única por cliente y producto.
- `productos.codigo` es el identificador de la línea (no la talla ni el color).
