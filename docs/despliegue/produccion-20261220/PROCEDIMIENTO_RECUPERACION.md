# Recuperación — producción 20/12/2026

Versión de recuperación inmediata: `dpl_E4gaf7gymeMdyztEs3NwziV9tFmP`
Código de esa versión: `db60329` en `release/produccion-20261219`
Alias: `https://app.farmafacil.solutions`

## Código

1. Reasignar el alias de producción a `dpl_E4gaf7gymeMdyztEs3NwziV9tFmP`.
2. No usar force push sobre `main`.
3. No desplegar STAGING, cartera comercial, migración 156 ni Maestro CIMA.

## Base de datos

La migración 157 no borra productos, pedidos ni historiales de importación.

Si hay que retirar el comportamiento nuevo de importación:

1. Restaurar `backup/ff_pharmacy_products_import_batch_v1.sql`.
2. Restaurar `backup/ff_pharmacy_products_import_revert_v1.sql`.
3. Restaurar el check de acciones desde `backup/pre_157_action_check.txt` solo si no existen filas `unchanged`.
4. Eliminar el trigger `pharmacy_products_catalog_history` si el código recuperado no debe registrar historial.

Las tablas nuevas de historial pueden permanecer: el código de `db60329` no las consulta.

No eliminar datos ni historiales para revertir.
