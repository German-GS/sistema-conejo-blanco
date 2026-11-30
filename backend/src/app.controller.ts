import { Controller, Get, Header, HttpCode } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Sondeo de conexión de las cajas (cada pocos segundos): público, sin datos y sin base de datos; solo responde para medir si llega.
  @Get('latido')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  latido(): void {
    /* a propósito vacío */
  }

  @Get()
  estado() {
    return this.appService.estado();
  }
}
