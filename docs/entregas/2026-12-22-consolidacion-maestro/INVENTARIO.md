# Consolidación del Maestro — STAGING 22/12/2026

Producción fuera de alcance. No se reaplicaron migraciones existentes.

## 1. Migraciones 160 y 161

Hay dos archivos distintos numerados 160:

| Archivo | Entorno de código | Objetos |
| --- | --- | --- |
| `160_trial_activate_ai_consult_flag_v1.sql` | Piloto IA | `ff_commercial_trial_activate_v1` deja de llamar al helper interno |
| `160_commercial_portfolio_crm_v1.sql` | Cartera STAGING | columnas CRM y tablas `commercial_portfolio_*` |

Comprobación efectiva:

- STAGING: CRM presente. Activación de trial sin llamada al helper. Helper `(uuid, boolean)` sin `EXECUTE` para `anon`/`authenticated`.
- Producción, solo lectura: CRM ausente. Activación de trial sin llamada al helper. Maestro, buscador y kiosko de laboratorio ausentes.

No son la misma migración. Un despliegue futuro no puede dar por aplicada la 160 de Cartera solo porque exista la 160 del piloto, ni al revés.

Reserva 161:

- El piloto del buscador conserva `161_catalog_search_engine_v1.sql` y `162_catalog_search_engine_perf_v1.sql`.
- En STAGING el buscador viaja como `178_catalog_search_engine_v1.sql`.
- El kiosko de laboratorio usa `178_kiosk_laboratory_assign_lock_v1.sql`.
- El buscador tiene en curso `179_catalog_search_precision_v1.sql`.
- Esta consolidación usa 180 y 181.

Objetos del buscador presentes en STAGING: `search_synonym_groups` (56), `ff_catalog_search_match_v1`.

## 2. Simulación Hefame

Importación aislada `3e570586-155c-41f5-977c-8fea7126cb02`, 8.050 filas.
Recuperada en STAGING como `analyzed`, derechos `unreviewed`.
Maestro sigue en 46.771 referencias. No se confirmó la importación.

| Grupo | Recuento |
| --- | --- |
| Referencias nuevas | 7.844 |
| Coincidencias exactas | 26 |
| Coincidencias dudosas | 180 |
| Duplicados por nombre | 4 filas (2 pares) |
| Duplicados por CN | 0 |
| Medicamentos con CN de CIMA | 0 |
| Accesorios existentes | 206 |
| Parafarmacia declarada por la fuente | 0 |
| Candidatas de parafarmacia | 7.844 |
| Marcas en origen | 0 |
| Laboratorios en coincidencias | 9 |
| Sin información suficiente | 8.050 |

## 3 y 4. Esquema nuevo

- `180_catalog_master_enrichment_v1.sql`
- `181_catalog_pharmacy_link_v1.sql`

## Conservado

Cartera, kiosko de laboratorio `KSK-LAB-001`, `KSK-0001` comercial, buscador.
