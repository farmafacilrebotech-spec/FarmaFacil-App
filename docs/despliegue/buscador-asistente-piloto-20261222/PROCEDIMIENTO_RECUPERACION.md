# Recuperación — buscador y asistente, 22/12/2026

No ejecutar sin autorización expresa de Pilar.
No usar force push sobre `main`.
No sustituir datos de farmacias reales.

## Código

1. Reasignar el alias al despliegue anterior:
   - Producción vigente antes de este bloque: `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv`
   - STAGING vigente antes de este bloque: `dpl_GBdaLHrrBGtAHE78nc7VBPCin2Vy`
2. El respaldo GitHub de producción es `backup/produccion-dpl-HdBd-20261220`.
3. El código de STAGING consolidado del Maestro está en `integration/catalogo-maestro-consolidacion-20261222` (`6ecacc2`).

## Base de datos

Restaurar las RPC de STAGING desde `backup/`:

- `staging_pre_182_ff_kiosk_search_products_v1.sql`
- `staging_pre_182_ff_public_catalog_list_v1.sql`
- `staging_pre_182_ff_pharmacy_catalog_list_v1.sql`

Las funciones anteriores a la precisión 179 están en `staging_pre_179_search_functions.sql`.

La columna `search_haystack` puede permanecer: el código anterior no la usa.

Las tablas `search_synonym_groups` y `search_synonym_terms` pueden permanecer.

No revertir las migraciones 160, 180 ni 181.

## Comprobación posterior

- Login profesional
- Catálogo del kiosko
- Catálogo público / app móvil
- Panel de catálogo de farmacia
- Maestro STAGING intacto
- Pedidos y datos de Farmacia Margarita Taurá intactos
