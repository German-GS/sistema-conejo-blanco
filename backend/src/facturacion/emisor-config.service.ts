import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { EmisorConfig } from './emisor-config.entity.js';
import { ConfiguracionService } from '../configuracion/configuracion.service.js';
import { IDS_SOCIEDADES, SOCIEDAD_PRINCIPAL, SOCIEDADES_INICIALES, sociedadValida } from '../common/sociedades.js';

const CAMPOS_TEXTO = [
  'razonSocial', 'nombreComercial', 'tipoIdentificacion', 'actividadEconomica', 'proveedorSistemas', 'provincia', 'canton',
  'distrito', 'otrasSenas', 'telefono', 'correo', 'cabysPredeterminado', 'nombreCorto',
] as const;

export type CamposEmisor = Partial<Pick<EmisorConfig, (typeof CAMPOS_TEXTO)[number] | 'cedula' | 'emisionDesde'>> & {
  ivaPorcentaje?: number | string;
  emiteElectronica?: boolean;
  sucursal?: string;
  terminal?: string;
};

const digitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '');

@Injectable()
export class EmisorConfigService implements OnModuleInit {
  private readonly log = new Logger(EmisorConfigService.name);

  constructor(
    @InjectRepository(EmisorConfig) private readonly repo: Repository<EmisorConfig>,
    private readonly config: ConfigService,
    private readonly configuracion: ConfiguracionService,
  ) {}

  // Deja creadas las dos sociedades. Solo rellena campos vacíos: nunca pisa lo que administración configuró.
  async onModuleInit(): Promise<void> {
    try {
      await this.sembrar();
    } catch (err) {
      this.log.warn(`No se pudieron preparar las sociedades: ${err instanceof Error ? err.message : err}`);
    }
  }

  async sembrar(): Promise<void> {
    for (const id of IDS_SOCIEDADES) {
      const fila = await this.obtener(id);
      const semilla = SOCIEDADES_INICIALES[id as keyof typeof SOCIEDADES_INICIALES];
      let cambio = false;
      const rellenar = <K extends keyof EmisorConfig>(campo: K, valor: EmisorConfig[K]) => {
        const actual = fila[campo];
        if ((actual === '' || actual === null || actual === undefined) && valor !== '') {
          fila[campo] = valor;
          cambio = true;
        }
      };
      rellenar('nombreCorto', semilla.nombreCorto);
      rellenar('razonSocial', semilla.razonSocial);
      rellenar('nombreComercial', semilla.nombreComercial);
      rellenar('cedula', semilla.cedula);
      rellenar('telefono', semilla.telefono);
      rellenar('correo', semilla.correo);
      rellenar('otrasSenas', semilla.otrasSenas);
      if (id !== SOCIEDAD_PRINCIPAL) {
        rellenar('sucursal', '001');
        rellenar('terminal', '00002'); // terminal propia: sus consecutivos nunca chocan con los de Conejo Dorado
      }
      if (fila.orden !== semilla.orden) {
        fila.orden = semilla.orden;
        cambio = true;
      }
      if (cambio) await this.repo.save(fila);
    }
  }

  // Una fila por sociedad; la primera vez se parte de lo ya configurado (Conejo Dorado) o de los datos iniciales.
  async obtener(sociedadId: string = SOCIEDAD_PRINCIPAL): Promise<EmisorConfig> {
    const id = sociedadValida(sociedadId);
    const existente = await this.repo.findOneBy({ id });
    if (existente) return existente;
    if (id !== SOCIEDAD_PRINCIPAL) {
      const semilla = SOCIEDADES_INICIALES[id as keyof typeof SOCIEDADES_INICIALES];
      return this.repo.save(
        this.repo.create({
          id,
          ...semilla,
          actividadEconomica: '',
          emiteElectronica: false, // Jojo Socks: régimen simplificado, sin factura electrónica
          sucursal: '001',
          terminal: '00002',
        }),
      );
    }
    // Primera vez: se parte de lo que ya está configurado para las facturas.
    const f = await this.configuracion.obtenerFactura();
    const actividad = /\d{6}/.exec(f.actividadEconomica ?? '')?.[0] ?? '';
    return this.repo.save(
      this.repo.create({
        id,
        razonSocial: f.razonSocial ?? '',
        nombreComercial: '',
        cedula: digitos(f.cedulaJuridica || this.config.get('EMISOR_CEDULA')),
        tipoIdentificacion: '02',
        actividadEconomica: actividad,
        otrasSenas: (f.direccion ?? '').slice(0, 250),
        telefono: f.telefono ?? '',
        correo: f.correo ?? '',
      }),
    );
  }

  // Las sociedades en su orden de siempre (Conejo Dorado primero).
  async listar(): Promise<EmisorConfig[]> {
    const todas = await Promise.all(IDS_SOCIEDADES.map((id) => this.obtener(id)));
    return todas.sort((a, b) => a.orden - b.orden);
  }

  // Tarifa de IVA de cada sociedad (para calcular pedidos).
  async tarifas(): Promise<Map<string, number>> {
    return new Map((await this.listar()).map((e) => [e.id, Number(e.ivaPorcentaje)]));
  }

  // Sucursal y terminal de los consecutivos; vacíos = los de las variables de entorno.
  numeracionDe(e: EmisorConfig): { sucursal: string; terminal: string } {
    return {
      sucursal: e.sucursal || this.config.get<string>('EMISOR_SUCURSAL', '001'),
      terminal: e.terminal || this.config.get<string>('EMISOR_TERMINAL', '00001'),
    };
  }

  // Cédula con la que se arma la clave: la de la sociedad; para la principal, de respaldo la variable EMISOR_CEDULA.
  cedulaDe(e: EmisorConfig): string {
    const c = digitos(e.cedula || (e.id === SOCIEDAD_PRINCIPAL ? this.config.get('EMISOR_CEDULA') : ''));
    if (c.length < 9) throw new BadRequestException(`Falta la cédula jurídica de ${e.nombreCorto || e.razonSocial || 'la sociedad'} (Facturación electrónica → Emisor).`);
    return c;
  }

  async actualizar(cambios: CamposEmisor, sociedadId: string = SOCIEDAD_PRINCIPAL): Promise<EmisorConfig> {
    const fila = await this.obtener(sociedadId);
    for (const campo of CAMPOS_TEXTO) {
      if (cambios[campo] !== undefined && cambios[campo] !== null) fila[campo] = String(cambios[campo]).trim();
    }
    if (cambios.cedula !== undefined) fila.cedula = digitos(cambios.cedula);
    fila.actividadEconomica = digitos(fila.actividadEconomica);
    fila.proveedorSistemas = digitos(fila.proveedorSistemas);
    fila.cabysPredeterminado = digitos(fila.cabysPredeterminado);
    if (cambios.emisionDesde !== undefined) fila.emisionDesde = cambios.emisionDesde || null;
    if (cambios.ivaPorcentaje !== undefined && cambios.ivaPorcentaje !== null && String(cambios.ivaPorcentaje) !== '') {
      const iva = Number(cambios.ivaPorcentaje);
      if (![0, 1, 2, 4, 13].includes(iva)) throw new BadRequestException('El IVA debe ser 0, 1, 2, 4 o 13 %.');
      fila.ivaPorcentaje = iva.toFixed(2);
    }
    if (cambios.emiteElectronica !== undefined) fila.emiteElectronica = Boolean(cambios.emiteElectronica);
    if (cambios.sucursal !== undefined) fila.sucursal = digitos(cambios.sucursal).padStart(3, '0').slice(-3) || null;
    if (cambios.terminal !== undefined) fila.terminal = digitos(cambios.terminal).padStart(5, '0').slice(-5) || null;
    // Dos sociedades con la misma sucursal y terminal cruzarían sus consecutivos.
    const mia = this.numeracionDe(fila);
    for (const otra of await this.listar()) {
      if (otra.id === fila.id) continue;
      const n = this.numeracionDe(otra);
      if (n.sucursal === mia.sucursal && n.terminal === mia.terminal) {
        throw new BadRequestException(`La terminal ${mia.terminal} ya la usa ${otra.nombreCorto || otra.razonSocial}: cada sociedad necesita la suya para que los consecutivos no se crucen.`);
      }
    }
    return this.repo.save(fila);
  }

  // Lo que falta para poder armar un comprobante, en palabras para administración.
  faltantes(e: EmisorConfig): string[] {
    const f: string[] = [];
    if (!e.emiteElectronica) return f; // sin factura electrónica no hay nada que Hacienda pida
    if (!e.razonSocial.trim()) f.push('Razón social del emisor');
    if (e.cedula.length < 9) f.push('Cédula jurídica del emisor');
    if (!/^\d{6}$/.test(e.actividadEconomica)) f.push('Código de actividad económica (6 dígitos)');
    if (e.proveedorSistemas.length < 9) f.push('Cédula del proveedor de sistemas');
    if (!e.otrasSenas.trim()) f.push('Dirección del emisor');
    if (!e.correo.trim()) f.push('Correo del emisor');
    if (!/^\d{13}$/.test(e.cabysPredeterminado)) f.push('CABYS predeterminado (13 dígitos) para productos sin uno propio');
    return f;
  }
}
