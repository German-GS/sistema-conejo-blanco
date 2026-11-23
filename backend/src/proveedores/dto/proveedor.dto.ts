import { IsBoolean, IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CrearProveedorDto {
  // Solo administración puede escoger la tienda; quien registra desde la caja siempre usa la suya.
  @IsOptional()
  @IsUUID()
  ubicacionId?: string | null;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  nombre: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  cedula?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contacto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  telefono?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  direccion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  condicionesPago?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notas?: string;
}

// En una modificación todos los campos son opcionales: se cambia solo lo que viene.
export class ActualizarProveedorDto {
  @IsOptional()
  @IsUUID()
  ubicacionId?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  nombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  cedula?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contacto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  telefono?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  direccion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  condicionesPago?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notas?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
