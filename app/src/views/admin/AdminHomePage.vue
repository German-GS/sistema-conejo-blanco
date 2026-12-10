<script setup>
import ResumenEmpresa from './ResumenEmpresa.vue';
import BandejaPendientes from '../../components/BandejaPendientes.vue';

// El inicio de toda cuenta es el tablero de la empresa (ventas de la fábrica y de cada tienda, alertas de inventario,
// cuentas por cobrar), con lo que cada perfil tenga permiso de ver. Las métricas del servidor ya no están aquí: viven en el Panel Conejo.
</script>

<template>
  <div class="flex flex-col gap-5">
    <BandejaPendientes />
    <ResumenEmpresa />
  </div>
</template>
