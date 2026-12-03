import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsPositive, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { UNIDADES_VENTA } from '../unidades-venta.js';

export class ActualizarVarianteDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  color?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9_999_999_999.99)
  precioPorPar?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9_999_999_999.99)
  costo?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  // Precio al detalle de la tienda (POS). null = quitarlo (la variante deja de venderse en la tienda).
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9_999_999_999.99)
  precioTienda?: number | null;

  // Precio 2 (promoción por pares del mismo código) y precio 3 (cliente mayorista). null = quitarlo.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9_999_999_999.99)
  precioTienda2?: number | null;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9_999_999_999.99)
  precioTienda3?: number | null;

  // Si el producto entra en la promoción (precio 2) y en los precios de cliente mayorista (precio 3).
  // Desde cuántas unidades del mismo código se cobra el precio 2 (promoción): 3 por defecto, 6 u otra cantidad.
  @IsOptional()
  @IsInt({ message: 'La promoción debe empezar en un número entero de unidades.' })
  @Min(2, { message: 'La promoción empieza como mínimo en 2 unidades.' })
  @Max(48)
  promoMinimo?: number;

  @IsOptional()
  @IsBoolean()
  aplicaPromo?: boolean;

  @IsOptional()
  @IsBoolean()
  aplicaMayorista?: boolean;

  // Unidad en que se vende y se cuenta en la tienda: par, pieza, juego, paquete o docena.
  @IsOptional()
  @IsIn([...UNIDADES_VENTA], { message: 'La unidad de venta debe ser par, pieza, juego, paquete o docena.' })
  unidadVenta?: string;

  // Rebajo máximo en caja, en porcentaje (0 a 100). 0 = no se rebaja.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  rebajoMaxPct?: number;

  // Código de barras que lee el lector de la caja. null o vacío = quitarlo.
  @IsOptional()
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9._-]{4,40}$/, { message: 'El código de barras debe tener de 4 a 40 letras, números, punto, guion o guion bajo.' })
  codigoBarras?: string | null;
}
