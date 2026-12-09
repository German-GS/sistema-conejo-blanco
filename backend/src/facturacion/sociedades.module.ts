import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmisorConfig } from './emisor-config.entity.js';
import { EmisorConfigService } from './emisor-config.service.js';
import { SociedadesController } from './sociedades.controller.js';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';

// Las sociedades de la fábrica y sus datos de emisor. Aparte de FacturacionModule para que Pedidos pueda
// calcular el IVA de cada sociedad sin depender de Facturación (que ya depende de Pedidos).
@Module({
  imports: [TypeOrmModule.forFeature([EmisorConfig]), ConfiguracionModule],
  providers: [EmisorConfigService],
  controllers: [SociedadesController],
  exports: [EmisorConfigService],
})
export class SociedadesModule {}
