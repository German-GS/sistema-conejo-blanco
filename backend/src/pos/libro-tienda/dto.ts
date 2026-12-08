import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { CATEGORIAS_GASTO } from './cuentas-tienda.js';

export class RegistrarGastoDto {
  @IsUUID()
  ubicacionId: string;

  @IsIn([...CATEGORIAS_GASTO])
  categoria: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9_999_999_999.99)
  monto: number;

  @IsString()
  @MinLength(3, { message: 'Describa el gasto en al menos 3 letras.' })
  @MaxLength(200)
  descripcion: string;

  // Obligatorios: el gasto queda solo como constancia (sin asiento ni efecto en el cierre).
  @IsString()
  @MinLength(2, { message: 'Indique el proveedor del gasto.' })
  @MaxLength(120)
  proveedor: string;

  @IsString()
  @MinLength(1, { message: 'Indique el número de la factura del gasto.' })
  @MaxLength(60)
  numeroFactura: string;

  // Fecha que trae la factura (AAAA-MM-DD).
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de la factura no es válida.' })
  fechaFactura?: string;
}

// Corrección de un gasto con constancia (solo administración). Todo lo que se cambia queda anotado con el antes y el después.
export class ActualizarGastoDto {
  @IsIn([...CATEGORIAS_GASTO])
  categoria: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9_999_999_999.99)
  monto: number;

  @IsString()
  @MinLength(3, { message: 'Describa el gasto en al menos 3 letras.' })
  @MaxLength(200)
  descripcion: string;

  @IsString()
  @MinLength(2, { message: 'Indique el proveedor del gasto.' })
  @MaxLength(120)
  proveedor: string;

  @IsString()
  @MinLength(1, { message: 'Indique el número de la factura del gasto.' })
  @MaxLength(60)
  numeroFactura: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de la factura no es válida.' })
  fechaFactura?: string;

  @IsString()
  @MinLength(5, { message: 'Escriba el motivo de la corrección (al menos 5 letras).' })
  @MaxLength(200)
  motivo: string;
}

export class RegistrarDepositoDto {
  @IsUUID()
  ubicacionId: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9_999_999_999.99)
  monto: number;

  @IsUUID()
  cuentaBancariaId: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referencia?: string;
}

export class RechazarGastoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  motivo: string;
}
