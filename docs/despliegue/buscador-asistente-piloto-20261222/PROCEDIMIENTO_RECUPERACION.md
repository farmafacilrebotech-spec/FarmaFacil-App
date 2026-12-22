# Recuperación — buscador y asistente, 22/12/2026

No ejecutar sin autorización expresa de Pilar.
No usar force push sobre `main`.
No sustituir datos de farmacias reales.

## Código

1. Reasignar el alias al despliegue anterior:
   - Producción vigente antes de este bloque: `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv`
   - STAGING vigente antes de este bloque: `dpl_CFG9RWkNRu1v9SiE1Wpunef3RYBH`
   - STAGING inmediatamente anterior a la publicación del buscador sobre el Maestro: `dpl_2xHDeH2RQGMiAJsvBEwTb5gJtRS1`
2. El respaldo GitHub de producción es `backup/produccion-dpl-HdBd-20261220`.

## Base de datos

Restaurar las RPC desde `backup/`:

- `staging_ff_kiosk_search_products_v1.sql`
- `staging_ff_public_catalog_list_v1.sql`
- `staging_ff_pharmacy_catalog_list_v1.sql`

Las tablas `search_synonym_groups` y `search_synonym_terms` pueden permanecer: el código anterior no las usa.

No revertir la migración 160.

## Comprobación posterior

- Login profesional
- Catálogo del kiosko
- Catálogo público / app móvil
- Panel de catálogo de farmacia
- Pedidos y datos de Farmacia Margarita Taurá intactos
