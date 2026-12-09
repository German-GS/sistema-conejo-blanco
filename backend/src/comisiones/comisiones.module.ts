import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Comision } from './comision.entity.js';
import { ComisionesService } from './comisiones.service.js';
import { ComisionesController, MisComisionesController } from './comisiones.controller.js';
import { ContabilidadModule } from '../contabilidad/contabilidad.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([Comision]), ContabilidadModule],
  providers: [ComisionesService],
  controllers: [MisComisionesController, ComisionesController],
  exports: [ComisionesService],
})
export class ComisionesModule {}
