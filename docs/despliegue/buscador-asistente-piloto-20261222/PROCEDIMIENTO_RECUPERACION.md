# Recuperación — buscador y asistente, 22/12/2026

No ejecutar sin autorización expresa de Pilar.
No usar force push sobre `main`.
No sustituir datos de farmacias reales.

## Código

1. Reasignar el alias de producción a `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv`.
2. El respaldo GitHub de producción es `backup/produccion-dpl-HdBd-20261220`.

## Base de datos

Restaurar las RPC de producción desde `backup/`:

- `prod_pre_search_ff_kiosk_search_products_v1.sql`
- `prod_pre_search_ff_public_catalog_list_v1.sql`
- `prod_pre_search_ff_pharmacy_catalog_list_v1.sql`

La columna `search_haystack` puede permanecer: el código anterior no la usa.

Las tablas `search_synonym_groups` y `search_synonym_terms` pueden permanecer.

No revertir la migración 160 de activación de prueba.

No aplicar en producción las migraciones de Maestro, Cartera ni kiosko de laboratorio.

## Comprobación posterior

- Login profesional
- Catálogo del kiosko
- Catálogo público / app móvil
- Panel de catálogo de farmacia
- Pedidos y datos de Farmacia Margarita Taurá intactos
