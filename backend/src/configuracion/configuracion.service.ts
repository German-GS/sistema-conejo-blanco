import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfiguracionDescuento } from './configuracion-descuento.entity.js';
import { SOCIEDAD_PRINCIPAL, SOCIEDADES_INICIALES, cedulaConGuiones, sociedadValida } from '../common/sociedades.js';
import { ConfiguracionFactura } from './configuracion-factura.entity.js';
import type { ActualizarConfiguracionFacturaDto } from './dto/actualizar-configuracion-factura.dto.js';
import type { ActualizarConfiguracionDescuentoDto } from './dto/actualizar-configuracion-descuento.dto.js';

const CONFIG_ID = 'general';
const DESCUENTO_MAXIMO_POR_DEFECTO = 10;

@Injectable()
export class ConfiguracionService {
  constructor(
    @InjectRepository(ConfiguracionDescuento)
    private readonly repo: Repository<ConfiguracionDescuento>,
    @InjectRepository(ConfiguracionFactura)
    private readonly facturaRepo: Repository<ConfiguracionFactura>,
  ) {}

  // Crea la fila con el valor por defecto la primera vez que se pide —
  // así no hace falta sembrarla a mano en cada entorno nuevo.
  async obtenerDescuento(): Promise<ConfiguracionDescuento> {
    const existente = await this.repo.findOneBy({ id: CONFIG_ID });
    if (existente) return existente;

    const nueva = this.repo.create({
      id: CONFIG_ID,
      descuentoMaximoVendedorPorcentaje: DESCUENTO_MAXIMO_POR_DEFECTO.toFixed(2),
    });
    return this.repo.save(nueva);
  }

  async actualizarDescuento(dto: ActualizarConfiguracionDescuentoDto): Promise<ConfiguracionDescuento> {
    const config = await this.obtenerDescuento();
    config.descuentoMaximoVendedorPorcentaje = dto.descuentoMaximoVendedorPorcentaje.toFixed(2);
    return this.repo.save(config);
  }

  // Encabezado y textos fijos de las facturas, uno por sociedad (id 'general' = Conejo Dorado). Se crea con los
  // datos conocidos la primera vez que se pide, y solo se rellenan campos vacíos: nunca se pisa lo configurado.
  async obtenerFactura(sociedadId: string = SOCIEDAD_PRINCIPAL): Promise<ConfiguracionFactura> {
    const id = sociedadValida(sociedadId);
    const semilla = SOCIEDADES_INICIALES[id as keyof typeof SOCIEDADES_INICIALES];
    const existente = await this.facturaRepo.findOneBy({ id });
    const fila = existente ?? this.facturaRepo.create({ id, logoUrl: null });
    let cambio = !existente;
    const rellenar = (campo: 'razonSocial' | 'cedulaJuridica' | 'telefono' | 'correo' | 'direccion', valor: string) => {
      if (!fila[campo] && valor) {
        fila[campo] = valor;
        cambio = true;
      }
    };
    rellenar('razonSocial', semilla.razonSocial);
    rellenar('cedulaJuridica', cedulaConGuiones(semilla.cedula));
    rellenar('telefono', semilla.telefono);
    rellenar('correo', semilla.correo);
    rellenar('direccion', semilla.otrasSenas);
    return cambio ? this.facturaRepo.save(fila) : fila;
  }

  async actualizarFactura(dto: ActualizarConfiguracionFacturaDto, sociedadId?: string): Promise<ConfiguracionFactura> {
    const config = await this.obtenerFactura(sociedadId);
    Object.assign(config, dto);
    return this.facturaRepo.save(config);
  }

  async guardarLogo(url: string, sociedadId?: string): Promise<ConfiguracionFactura> {
    const config = await this.obtenerFactura(sociedadId);
    config.logoUrl = url;
    return this.facturaRepo.save(config);
  }

  async quitarLogo(sociedadId?: string): Promise<ConfiguracionFactura> {
    const config = await this.obtenerFactura(sociedadId);
    config.logoUrl = null;
    return this.facturaRepo.save(config);
  }
}
