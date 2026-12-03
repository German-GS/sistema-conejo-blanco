import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { MEDIOS_POS } from '../pos-pago.entity.js';
import { UNIDADES_VENTA } from '../../catalogo/unidades-venta.js';
import { LISTAS_PRECIO } from '../precios-pos.js';
import { TipoIdentificacion } from '../../common/enums/tipo-identificacion.enum.js';
import { CrearProveedorDto } from '../../proveedores/dto/proveedor.dto.js';

export class PosLineaDto {
  @IsUUID()
  varianteId: string;

  @IsInt()
  @Min(1)
  @Max(10000)
  cantidad: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999_999.99)
  precioUnitario: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  descuento?: number;

  // Lista con que la terminal cobró la línea (detalle, promo o mayorista). Sin dato se toma como detalle.
  @IsOptional()
  @IsIn([...LISTAS_PRECIO])
  lista?: string;
}

export class PosPagoDto {
  @IsIn([...MEDIOS_POS])
  medio: string;

  // Lo aplicado a la venta (sin el vuelto).
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  monto: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  referencia?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  recibido?: number;
}

export class PosVentaDto {
  // Lo genera la terminal: reenviar la misma venta nunca la duplica.
  @IsUUID()
  id: string;

  // Consecutivo que la terminal le dio al tiquete (aunque estuviera sin internet).
  @IsInt()
  @Min(1)
  numero: number;

  @IsDateString()
  fecha: string;

  @IsOptional()
  @IsUUID()
  cajaId?: string;

  @IsOptional()
  @IsUUID()
  cajeroId?: string;

  // Cliente del tiquete (si se eligió uno en la caja).
  @IsOptional()
  @IsUUID()
  clienteId?: string;

  @IsOptional()
  @IsBoolean()
  sinConexion?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PosLineaDto)
  lineas: PosLineaDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PosPagoDto)
  pagos: PosPagoDto[];
}

export class PosCajaDto {
  @IsUUID()
  id: string;

  @IsOptional()
  @IsUUID()
  cajeroId?: string;

  @IsDateString()
  abiertaEn: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999)
  fondoInicial: number;

  @IsOptional()
  @IsDateString()
  cerradaEn?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99_999_999)
  efectivoContado?: number;

  // Conteo por denominación (billetes y monedas). Si viene, el efectivo contado es la suma de este conteo.
  @IsOptional()
  @IsObject()
  desgloseContado?: Record<string, number>;

  // Tarjeta, SINPE y transferencia contados (voucher y SINPE recibidos).
  @IsOptional()
  @IsObject()
  mediosContados?: Record<string, number>;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notas?: string;

  // La terminal abrió esta caja en modo de prueba (solo el administrador del sistema, o con el modo de prueba general encendido).
  @IsOptional()
  @IsBoolean()
  prueba?: boolean;
}

export class PosOrdenLineaDto {
  @IsUUID()
  varianteId: string;

  @IsInt()
  @Min(1)
  @Max(100000)
  cantidad: number;

  @IsInt()
  @Min(-100000)
  @Max(1000000)
  stockTienda: number;

  @IsInt()
  @Min(0)
  @Max(1000000)
  minimo: number;

  @IsInt()
  @Min(0)
  @Max(1000000)
  sugerida: number;
}

export class PosOrdenDto {
  @IsUUID()
  id: string;

  @IsInt()
  @Min(1)
  numero: number;

  @IsDateString()
  fecha: string;

  @IsOptional()
  @IsBoolean()
  urgente?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notas?: string;

  @IsOptional()
  @IsBoolean()
  sinConexion?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => PosOrdenLineaDto)
  lineas: PosOrdenLineaDto[];
}

// Un hecho de la caja (aunque ocurriera sin internet) para el registro de actividad de la tienda.
export class PosActividadDto {
  @IsUUID()
  id: string;

  @IsString()
  @MaxLength(40)
  tipo: string;

  @IsString()
  @MaxLength(500)
  detalle: string;

  @IsDateString()
  fecha: string;

  @IsOptional()
  @IsBoolean()
  sinConexion?: boolean;

  @IsOptional()
  @IsUUID()
  usuarioId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  usuarioNombre?: string;
}

export class SincronizarPosDto {
  @IsUUID()
  ubicacionId: string;

  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => PosVentaDto)
  ventas: PosVentaDto[];

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => PosCajaDto)
  cajas: PosCajaDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PosOrdenDto)
  ordenes?: PosOrdenDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PosRecepcionDto)
  recepciones?: PosRecepcionDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PosAjusteDto)
  ajustes?: PosAjusteDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PosEntradaFacturaDto)
  entradas?: PosEntradaFacturaDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => PosActividadDto)
  actividad?: PosActividadDto[];
}

export class NotaOrdenDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  nota?: string;
}

export class RevisionLineaDto {
  @IsUUID()
  varianteId: string;

  // Pares que se van a enviar (lo que hay en bodega; puede ser menos de lo pedido).
  @IsInt()
  @Min(0)
  @Max(100000)
  cantidad: number;

  // Costo especial por par con que se traslada a la tienda. Obligatorio para lo que se envía.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9_999_999.99)
  costoTienda?: number;
}

export class RevisarOrdenDto {
  @IsIn(['aceptada', 'corregida'])
  resolucion: string;

  // La anotación de la revisión (obligatoria si se corrige).
  @IsOptional()
  @IsString()
  @MaxLength(300)
  nota?: string;

  @IsUUID()
  origenId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => RevisionLineaDto)
  lineas: RevisionLineaDto[];
}

export class RecepcionLineaDto {
  @IsUUID()
  varianteId: string;

  @IsInt()
  @Min(0)
  @Max(100000)
  cantidadRecibida: number;
}

// La tienda verifica lo que llegó contra lo que dice la orden.
export class RecibirTiendaDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => RecepcionLineaDto)
  lineas: RecepcionLineaDto[];

  @IsOptional()
  @IsString()
  @MaxLength(300)
  nota?: string;
}

// Mercadería aceptada en la tienda mientras no había internet; se envía al reconectarse.
export class PosRecepcionDto extends RecibirTiendaDto {
  @IsUUID()
  ordenId: string;
}

export class AjusteLineaDto {
  @IsUUID()
  varianteId: string;

  // Pares que se suman (positivo) o se restan (negativo) a la existencia de la tienda. Solo con el permiso de inventario.
  @IsInt()
  @Min(-100000)
  @Max(100000)
  cantidad: number;
}

// Ajuste de inventario hecho en la tienda (puede venir de cuando no había internet). Suma o resta, siempre con motivo.
export class PosAjusteDto {
  @IsUUID()
  id: string;

  // Ya no se exige: las facturas de compra tienen su propia entrada (PosEntradaFacturaDto). Se acepta por las terminales viejas.
  @IsOptional()
  @IsString()
  @MaxLength(60)
  documento?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  nota: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => AjusteLineaDto)
  lineas: AjusteLineaDto[];
}

export class EntradaFacturaLineaDto {
  @IsUUID()
  varianteId: string;

  @IsInt()
  @Min(1)
  @Max(100000)
  cantidad: number;

  // Costo por par según la factura (opcional). Si viene, actualiza el costo promedio de la tienda para ese producto.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(10_000_000)
  costo?: number;

  // Precios de venta nuevos (opcionales; solo con el permiso de precios): 1 = detalle, 2 = promoción, 3 = mayorista.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(10_000_000)
  precio1?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(10_000_000)
  precio2?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(10_000_000)
  precio3?: number;
}

// Factura de compra de mercadería que entra a la tienda. Solo sube el inventario: sin asientos, pagos ni cierre de caja.
export class PosEntradaFacturaDto {
  @IsUUID()
  id: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  proveedor: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  numeroFactura: string;

  @IsDateString()
  fecha: string;

  // Total de la factura, solo como referencia.
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000_000)
  monto: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  nota?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => EntradaFacturaLineaDto)
  lineas: EntradaFacturaLineaDto[];
}

export class SubirFotoEntradaDto {
  @IsString()
  @MaxLength(900000)
  foto: string;
}

export class EstadoOrdenDto {
  @IsIn(['rechazada', 'cancelada'])
  estado: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  respuesta?: string;
}

export class CambioPagoDto {
  @IsUUID()
  pagoId: string;

  @IsString()
  @MaxLength(20)
  medio: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  referencia?: string;
}

// Corregir la forma de pago de un tiquete que se cobró con otro medio por error (solo mientras su caja siga abierta).
export class CorregirFormaPagoDto {
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  motivo: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CambioPagoDto)
  pagos: CambioPagoDto[];
}

// Cambiar la unidad de venta de varios productos a la vez desde la caja (solo con el permiso de inventario).
export class CambiarUnidadesDto {
  @IsUUID()
  ubicacionId: string;

  @IsIn([...UNIDADES_VENTA], { message: 'La unidad de venta debe ser par, pieza, juego, paquete o docena.' })
  unidad: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @IsUUID('all', { each: true })
  varianteIds: string[];
}

// Crear un producto nuevo desde la caja (entrada por factura): exclusivo de la tienda, con su unidad y su precio de venta.
export class CrearProductoTiendaDto {
  @IsUUID()
  ubicacionId: string;

  @IsString()
  @MinLength(1, { message: 'Escriba el código del producto.' })
  @MaxLength(30, { message: 'El código del producto puede tener hasta 30 caracteres.' })
  codigo: string;

  @IsString()
  @MinLength(3, { message: 'Escriba el nombre del producto (al menos 3 letras).' })
  @MaxLength(160)
  nombre: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  color?: string;

  @IsIn([...UNIDADES_VENTA], { message: 'La unidad de venta debe ser par, pieza, juego, paquete o docena.' })
  unidad: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1, { message: 'El precio de venta debe ser mayor que cero.' })
  @Max(9_999_999)
  precio: number;

  // Precio 2 (promoción) y precio 3 (mayorista), opcionales. Si se anotan, el producto entra en la promoción y en el mayoreo.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(9_999_999)
  precio2?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(9_999_999)
  precio3?: number;

  // Desde cuántas unidades del mismo código se cobra el precio 2: 3 por defecto, 6 u otra cantidad.
  @IsOptional()
  @IsInt({ message: 'La promoción debe empezar en un número entero de unidades.' })
  @Min(2, { message: 'La promoción empieza como mínimo en 2 unidades.' })
  @Max(48)
  promoDesde?: number;

  // Proveedor y número de la factura en la que llegó (queda anotado en el historial del producto y en Actividad).
  @IsOptional()
  @IsString()
  @MaxLength(200)
  referencia?: string;
}

// Subir o bajar la existencia de un producto de una tienda desde el Panel (cantidad con signo: positiva sube, negativa baja).
export class AjustarInventarioPanelDto {
  @IsUUID()
  ubicacionId: string;

  @IsUUID()
  varianteId: string;

  @IsInt({ message: 'La cantidad debe ser un número entero.' })
  @Min(-100000)
  @Max(100000)
  cantidad: number;

  @IsString()
  @MinLength(5, { message: 'Escriba el motivo del ajuste (al menos 5 letras).' })
  @MaxLength(250)
  motivo: string;
}

// Crear una tienda nueva desde el Panel: nombre y código (2 a 6 letras mayúsculas o números, p. ej. T02).
export class CrearTiendaDto {
  @IsString()
  @MinLength(3, { message: 'Escriba el nombre de la tienda (al menos 3 letras).' })
  @MaxLength(120)
  nombre: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^[A-Z0-9]{2,6}$/, { message: 'El código debe tener de 2 a 6 letras mayúsculas o números, por ejemplo T02.' })
  codigo: string;
}

// Renombrar, desactivar o reactivar una tienda (el código no se cambia).
export class ActualizarTiendaDto {
  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'Escriba el nombre de la tienda (al menos 3 letras).' })
  @MaxLength(120)
  nombre?: string;

  @IsOptional()
  @IsBoolean()
  activa?: boolean;
}

export class AnularPosVentaDto {
  @IsString()
  @MaxLength(200)
  motivo: string;
}

// Datos de una tienda para su tiquete (cada campo es opcional: solo se cambia lo que viene).
export class ActualizarPerfilTiendaDto {
  @IsOptional() @IsString() @MaxLength(160) razonSocial?: string;
  @IsOptional() @IsString() @MaxLength(160) nombreComercial?: string;
  @IsOptional() @IsString() @MaxLength(30) cedulaJuridica?: string;
  @IsOptional() @IsString() @MaxLength(40) telefono?: string;
  @IsOptional() @IsString() @MaxLength(160) correo?: string;
  @IsOptional() @IsString() @MaxLength(300) direccion?: string;
  @IsOptional() @IsString() @MaxLength(300) pieTiquete?: string;
  @IsOptional() @IsString() @MaxLength(300) leyenda?: string;
}

export class ActualizarPosConfigDto {
  @IsOptional()
  @IsUUID()
  cuentaTarjetaId?: string | null;

  @IsOptional()
  @IsUUID()
  cuentaSinpeId?: string | null;

  @IsOptional()
  @IsUUID()
  cuentaTransferenciaId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  pieTiquete?: string;

  @IsOptional()
  @IsBoolean()
  modoPrueba?: boolean;

  // Múltiplo de colones al que se redondea el total de cada tiquete.
  @IsOptional()
  @IsIn([1, 5, 10])
  redondeoColones?: number;
}

// Cliente que se registra desde la caja (sobre todo clientes al por mayor). Las mismas reglas que el módulo de clientes.
export class RegistrarClientePosDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  nombre: string;

  @IsIn([TipoIdentificacion.FISICA, TipoIdentificacion.JURIDICA, TipoIdentificacion.DIMEX, TipoIdentificacion.NITE])
  tipoIdentificacion: string;

  @IsString()
  @MinLength(4, { message: 'La cédula debe tener al menos 4 caracteres.' })
  @MaxLength(40)
  cedula: string;

  @IsString()
  @MinLength(4, { message: 'El teléfono debe tener al menos 4 caracteres.' })
  @MaxLength(40)
  telefono: string;

  @IsString()
  @MaxLength(160)
  email: string;

  @IsOptional()
  @IsBoolean()
  esMayorista?: boolean;
}

// Proveedor que se registra desde la caja: es solo de esa tienda.
export class RegistrarProveedorPosDto extends CrearProveedorDto {
  @IsUUID()
  declare ubicacionId: string;
}

export class LineaNotaCreditoPosDto {
  @IsUUID()
  varianteId: string;

  @IsInt()
  @Min(0)
  @Max(10000)
  cantidad: number;
}

// Nota de crédito desde la caja: devuelve pares de un tiquete (por su número) y deja un saldo a favor.
export class CrearNotaCreditoPosDto {
  @IsUUID()
  ubicacionId: string;

  @IsString()
  @MinLength(3)
  @MaxLength(20)
  numeroTiquete: string;

  @IsString()
  @MinLength(5)
  @MaxLength(200)
  motivo: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => LineaNotaCreditoPosDto)
  lineas: LineaNotaCreditoPosDto[];
}
