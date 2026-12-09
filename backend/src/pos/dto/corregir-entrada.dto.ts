import { Type } from 'class-transformer';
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
