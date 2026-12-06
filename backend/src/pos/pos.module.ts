import { EntradasFacturaService } from './entradas-factura.service.js';
import { EntradaFacturaTienda, EntradaFacturaTiendaLinea } from './entradas-factura.entities.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PosVenta } from './pos-venta.entity.js';
import { PosVentaLinea } from './pos-venta-linea.entity.js';
import { PosPago } from './pos-pago.entity.js';
import { PosCaja } from './pos-caja.entity.js';
import { PosConfiguracion } from './pos-configuracion.entity.js';
import { OrdenTienda } from './orden-tienda.entity.js';
import { OrdenTiendaLinea } from './orden-tienda-linea.entity.js';
import { OrdenTiendaEvento } from './orden-tienda-evento.entity.js';
import { OrdenesTiendaService } from './ordenes-tienda.service.js';
import { PruebasPosService } from './pruebas-pos.service.js';
import { EspejoPruebaService } from './espejo-prueba.service.js';
import { AjustesTiendaService } from './ajustes-tienda.service.js';
import { PerfilesTiendaService } from './perfiles-tienda.service.js';
import { PosTiendaPerfil } from './pos-tienda-perfil.entity.js';
import { TraspasosModule } from '../traspasos/traspasos.module.js';
import { Ubicacion } from '../ubicaciones/ubicacion.entity.js';
import { Usuario } from '../usuarios/usuario.entity.js';
import { PosService } from './pos.service.js';
import { AnalisisTiendaService } from './analisis-tienda.service.js';
import { VigilanciaTiendaService } from './vigilancia-tienda.service.js';
import { ImpresionTiendaService } from './impresion-tienda.service.js';
import { UnidadesVentaService } from './unidades-venta.service.js';
import { ProductosTiendaService } from './productos-tienda.service.js';
import { TiendasAdminService } from './tiendas-admin.service.js';
import { ConexionTiendaService } from './conexion-tienda.service.js';
import { PosController } from './pos.controller.js';
import { InventarioModule } from '../inventario/inventario.module.js';
import { ContabilidadModule } from '../contabilidad/contabilidad.module.js';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';
import { LibroTiendaService } from './libro-tienda/libro-tienda.service.js';
import { LibroTiendaController } from './libro-tienda/libro-tienda.controller.js';
import { PosGasto, PosDeposito, TiendaAsiento, TiendaAsientoLinea } from './libro-tienda/libro-tienda.entities.js';
import { CuentaBancaria } from '../pagos/cuenta-bancaria.entity.js';
import { ClientesModule } from '../clientes/clientes.module.js';
import { ProveedoresModule } from '../proveedores/proveedores.module.js';
import { NotasCreditoTiendaService } from './notas-credito-tienda.service.js';
import { PosNotaCredito, PosNotaCreditoLinea } from './notas-credito-tienda.entities.js';

@Module({
  imports: [TypeOrmModule.forFeature([EntradaFacturaTienda, EntradaFacturaTiendaLinea, PosVenta, PosVentaLinea, PosPago, PosCaja, PosConfiguracion, OrdenTienda, OrdenTiendaLinea, OrdenTiendaEvento, PosTiendaPerfil, Ubicacion, Usuario, TiendaAsiento, TiendaAsientoLinea, PosGasto, PosDeposito, CuentaBancaria, PosNotaCredito, PosNotaCreditoLinea]), InventarioModule, ContabilidadModule, ConfiguracionModule, TraspasosModule, ClientesModule, ProveedoresModule],
  providers: [ConexionTiendaService, UnidadesVentaService, ProductosTiendaService, TiendasAdminService, ImpresionTiendaService, AnalisisTiendaService, VigilanciaTiendaService, EntradasFacturaService, PosService, OrdenesTiendaService, PruebasPosService, EspejoPruebaService, AjustesTiendaService, PerfilesTiendaService, LibroTiendaService, NotasCreditoTiendaService],
  controllers: [PosController, LibroTiendaController],
  exports: [PosService],
})
export class PosModule {}
