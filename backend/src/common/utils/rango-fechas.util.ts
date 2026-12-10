import { BadRequestException } from '@nestjs/common';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Valida un rango de fechas AAAA-MM-DD (desde ≤ hasta, máximo 400 días) para las consultas de series de los gráficos.
export function rangoValido(desde: string | undefined, hasta: string | undefined): [string, string] {
  if (!desde || !hasta || !ISO.test(desde) || !ISO.test(hasta)) throw new BadRequestException('Indique «desde» y «hasta» con el formato AAAA-MM-DD.');
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86_400_000;
  if (!Number.isFinite(dias) || dias < 0) throw new BadRequestException('La fecha «hasta» no puede ser anterior a «desde».');
  if (dias > 400) throw new BadRequestException('El rango máximo es de 400 días.');
  return [desde, hasta];
}
