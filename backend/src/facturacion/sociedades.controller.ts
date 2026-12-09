import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { EmisorConfigService } from './emisor-config.service.js';

// Las sociedades con las que factura la fábrica (nombre y tarifa de IVA), para los selectores de pedidos,
// productos y facturas. Lo puede leer cualquier cuenta de personal; los datos fiscales completos viven en
// Facturación electrónica y solo los edita quien gestiona la facturación.
@Controller('sociedades')
@UseGuards(JwtAuthGuard)
export class SociedadesController {
  constructor(private readonly emisor: EmisorConfigService) {}

  @Get()
  async listar() {
    return (await this.emisor.listar()).map((e) => ({
      id: e.id,
      nombreCorto: e.nombreCorto || e.razonSocial,
      razonSocial: e.razonSocial,
      ivaPorcentaje: Number(e.ivaPorcentaje),
    }));
  }
}
