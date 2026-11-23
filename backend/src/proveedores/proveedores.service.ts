import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Proveedor } from './proveedor.entity.js';
import type { ActualizarProveedorDto, CrearProveedorDto } from './dto/proveedor.dto.js';

const limpio = (t?: string | null): string | null => (t === undefined || t === null || t.trim() === '' ? null : t.trim());

@Injectable()
export class ProveedoresService {
  constructor(@InjectRepository(Proveedor) private readonly repo: Repository<Proveedor>) {}

  async listar(f: { buscar?: string; inactivos?: boolean; ubicacionId?: string; generales?: boolean }): Promise<Proveedor[]> {
    const qb = this.repo.createQueryBuilder('p').leftJoinAndSelect('p.ubicacion', 'u').orderBy('p.nombre', 'ASC').limit(1000);
    if (!f.inactivos) qb.andWhere('p.activo = true');
    if (f.ubicacionId) qb.andWhere('p.ubicacion_id = :u', { u: f.ubicacionId });
    if (f.generales) qb.andWhere('p.ubicacion_id IS NULL');
    const t = f.buscar?.trim();
    if (t) qb.andWhere('(p.nombre ILIKE :t OR p.cedula ILIKE :t OR p.contacto ILIKE :t)', { t: `%${t}%` });
    return qb.getMany();
  }

  async buscarOFallar(id: string): Promise<Proveedor> {
    const p = await this.repo.findOneBy({ id });
    if (!p) throw new NotFoundException('El proveedor no existe.');
    return p;
  }

  private async cedulaLibre(cedula: string | null, ignorarId?: string): Promise<void> {
    if (!cedula) return;
    const qb = this.repo.createQueryBuilder('p').where('p.cedula = :c', { c: cedula });
    if (ignorarId) qb.andWhere('p.id <> :id', { id: ignorarId });
    if (await qb.getCount()) throw new BadRequestException('Ya hay un proveedor con esa cédula.');
  }

  async crear(dto: CrearProveedorDto, ubicacionId?: string | null): Promise<Proveedor> {
    const cedula = limpio(dto.cedula);
    await this.cedulaLibre(cedula);
    const ubicacion = ubicacionId !== undefined ? ubicacionId : (dto.ubicacionId ?? null);
    return this.repo.save(
      this.repo.create({
        nombre: dto.nombre.trim(),
        cedula,
        ubicacionId: ubicacion,
        contacto: limpio(dto.contacto),
        telefono: limpio(dto.telefono),
        email: limpio(dto.email),
        direccion: limpio(dto.direccion),
        condicionesPago: limpio(dto.condicionesPago),
        notas: limpio(dto.notas),
        activo: true,
      }),
    );
  }

  async actualizar(id: string, dto: ActualizarProveedorDto): Promise<Proveedor> {
    const p = await this.buscarOFallar(id);
    const cedula = dto.cedula === undefined ? p.cedula : limpio(dto.cedula);
    await this.cedulaLibre(cedula, id);
    Object.assign(p, {
      nombre: dto.nombre !== undefined ? dto.nombre.trim() : p.nombre,
      cedula,
      contacto: dto.contacto !== undefined ? limpio(dto.contacto) : p.contacto,
      telefono: dto.telefono !== undefined ? limpio(dto.telefono) : p.telefono,
      email: dto.email !== undefined ? limpio(dto.email) : p.email,
      direccion: dto.direccion !== undefined ? limpio(dto.direccion) : p.direccion,
      condicionesPago: dto.condicionesPago !== undefined ? limpio(dto.condicionesPago) : p.condicionesPago,
      notas: dto.notas !== undefined ? limpio(dto.notas) : p.notas,
      ubicacionId: dto.ubicacionId !== undefined ? dto.ubicacionId : p.ubicacionId,
      activo: dto.activo !== undefined ? dto.activo : p.activo,
    });
    return this.repo.save(p);
  }
}
