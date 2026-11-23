import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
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

  @IsOptional()
  @IsString()
  @MaxLength(120)
  proveedor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  numeroFactura?: string;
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
