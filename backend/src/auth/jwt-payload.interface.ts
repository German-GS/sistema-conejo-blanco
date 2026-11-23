import type { Rol } from '../common/enums/rol.enum.js';

export interface JwtPayload {
  sub: string;
  email: string;
  rol: Rol;
  // versionToken del usuario al emitir el token (ver Usuario.versionToken).
  v?: number;
  // 'portal': sesión abierta desde el Panel Conejo, que ya verificó a la persona con biometría.
  via?: 'portal';
}
