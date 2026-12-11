import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNumber, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export class DescuentoLineaDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  codigo: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  porcentaje: number;
}

export class ReemplazarDescuentosLineaDto {
  @IsArray()
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => DescuentoLineaDto)
  items: DescuentoLineaDto[];
}
