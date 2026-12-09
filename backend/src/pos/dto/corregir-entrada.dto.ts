import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { UNIDADES_VENTA } from '../../catalogo/unidades-venta.js';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsNumber, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export class CorregirLineaEntradaDto {
  @IsUUID()
  varianteId: string;

  @IsInt({ message: 'La cantidad debe ser un número entero.' })
  @Min(1)
  @Max(100_000)
  cantidad: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99_999_999)
  costo: number;

  // Unidad en que se vende el producto (par, pieza, juego, paquete, docena). Opcional: si no viene o es la misma, no cambia.
  // La unidad es del producto y vale para todas las tiendas; no mueve existencias ni dinero.
  @IsOptional()
  @IsIn([...UNIDADES_VENTA], { message: 'La unidad de venta debe ser par, pieza, juego, paquete o docena.' })
  unidad?: string;
}

// Corrección de una entrada por factura (solo administración): mismas líneas, cantidad y costo corregidos. El motivo es obligatorio.
export class CorregirEntradaFacturaDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CorregirLineaEntradaDto)
  lineas: CorregirLineaEntradaDto[];

  @IsString()
  @MinLength(5, { message: 'Escriba el motivo de la corrección (al menos 5 letras).' })
  @MaxLength(200)
  motivo: string;
}
