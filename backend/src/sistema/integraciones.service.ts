import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { SecretosService } from '../facturacion/secretos.service.js';
import { SECRETO_CORREO } from '../facturacion/correo.service.js';
import { aIntegracion, apagada, detalleAlmacenamiento, integracionesHacienda, medirTcp, resumirArchivos, type Integracion, type RespuestaIntegraciones } from './integraciones.util.js';

const TOPE_ARCHIVOS = 5_000;
const VIDA_ALMACENAMIENTO_MS = 10 * 60_000;
const FACTURACION = { id: 'facturacion', grupo: 'facturacion' as const, nombre: 'Facturación electrónica (Hacienda)' };
const CORREO = { id: 'correo', grupo: 'correo' as const, nombre: 'Correo saliente (facturas a clientes)' };
const ALMACENAMIENTO = { id: 'almacenamiento', grupo: 'almacenamiento' as const, nombre: 'Almacenamiento de imágenes y archivos' };

// Recorre la carpeta (que en producción es el bucket montado) sin pasar del tope.
async function listar(dir: string, tope: number): Promise<{ size: number }[]> {
  const salida: { size: number }[] = [];
  const pendientes = [dir];
  while (pendientes.length && salida.length < tope) {
    const actual = pendientes.pop() as string;
    for (const e of await readdir(actual, { withFileTypes: true }).catch(() => [])) {
      if (salida.length >= tope) break;
      const ruta = join(actual, e.name);
      if (e.isDirectory()) pendientes.push(ruta);
      else salida.push({ size: (await stat(ruta).catch(() => ({ size: 0 }))).size });
    }
  }
  return salida;
}

@Injectable()
export class IntegracionesService {
  private readonly secretos = new SecretosService();
  private almacenamiento: { en: number; item: Integracion } | null = null;

  constructor(private readonly config: ConfigService) {}

  private cache: { en: number; datos: RespuestaIntegraciones } | null = null;

  // Se guarda un minuto: las pruebas hacen llamadas a servicios externos y el panel no necesita más seguido.
  async revisar(): Promise<RespuestaIntegraciones> {
    if (this.cache && Date.now() - this.cache.en < 60_000) return this.cache.datos;
    const items = await this.medir();
    const datos = { revisadoEn: new Date().toISOString(), items };
    this.cache = { en: Date.now(), datos };
    return datos;
  }

  private async medir(): Promise<Integracion[]> {
    const [facturacion, correo, almacenamiento] = await Promise.all([this.facturacion(), this.correo(), this.espacio()]);
    return [...facturacion, correo, almacenamiento];
  }

  private async facturacion(): Promise<Integracion[]> {
    const modo = String(this.config.get('HACIENDA_MODO') ?? 'noop').toLowerCase();
    if (modo !== 'pruebas' && modo !== 'produccion') return [apagada(FACTURACION, 'La facturación electrónica está apagada (no envía comprobantes a Hacienda).')];
    return integracionesHacienda(modo);
  }

  private async correo(): Promise<Integracion> {
    try {
      const url = new URL(await this.secretos.leerTexto(SECRETO_CORREO));
      const puerto = Number(url.port) || (url.protocol === 'smtps:' ? 465 : 587);
      return aIntegracion(CORREO, await medirTcp(url.hostname, puerto));
    } catch {
      return apagada(CORREO, 'No hay un servidor de correo configurado: las facturas no se envían por correo.');
    }
  }

  private async espacio(): Promise<Integracion> {
    if (this.almacenamiento && Date.now() - this.almacenamiento.en < VIDA_ALMACENAMIENTO_MS) return this.almacenamiento.item;
    const inicio = Date.now();
    const r = resumirArchivos(await listar(join(process.cwd(), 'uploads'), TOPE_ARCHIVOS), TOPE_ARCHIVOS);
    const item = aIntegracion(ALMACENAMIENTO, { ok: true, ms: Date.now() - inicio, detalle: detalleAlmacenamiento(r) });
    this.almacenamiento = { en: Date.now(), item };
    return item;
  }
}
