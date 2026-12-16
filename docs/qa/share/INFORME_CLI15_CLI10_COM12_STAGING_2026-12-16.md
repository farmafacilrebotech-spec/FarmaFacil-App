# Informe — CLI-15, CLI-10 y COM-12 (STAGING)

**Fecha:** 2026-12-16  
**Entorno:** solo STAGING. Producción intacta.

## CLI-15 — Identidad visual farmacia activa

En Mi cuenta / Perfil (`showGreeting`), la cabecera conservaba avatar + saludo del cliente pero el nombre de farmacia iba sin logo. Pedidos / Compras / Asistente (sin saludo) ya mostraban `PharmacyLogo`.

**Cambio:** en `CustomerAppShell`, con saludo activo, se muestra el logo de la farmacia activa junto a su nombre. El logo sigue resolviéndose por `publicId` / entrypoint; no altera datos globales del cliente.

## CLI-10 — Aviso de recogida obsoleto

En Mis pedidos, el banner «listo para recoger» se acumulaba en estado local y no se retiraba al pasar a preparación / entregado.

**Cambio:**
- `reconcileCustomerOrderAlerts`: solo mantiene avisos coherentes con el estado actual (`ready` / presupuesto pendiente).
- Deduplica por `kind:orderId`.
- Hub: presupuesto pendiente solo en estados activos; «listo» solo con `status === 'ready'`.
- El listado/histórico del pedido no se borra.

## COM-12 — Combinaciones contractuales

Decisión: **no** permitir compromiso flexible + facturación anual anticipada.  
Combinaciones válidas (diagnóstico actualizado, sin implementar facturación aún):

1. Flexible + mensual  
2. Anual 12 m + mensual (−15 % software)  
3. Anual 12 m + anual anticipada (−15 % software; kiosko mensual)

Sin cambios en contratos históricos ni cobros automáticos.
