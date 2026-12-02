# Matriz de conflictos de migraciones 107–119 · CIMA vs STAGING

**Fecha:** 2026-12-02 · **Solo documentación** · **No ejecutar** migraciones CIMA en staging  
**Fuentes:**  
- STAGING tip `86aaea2` — `.worktrees/integration-staging-merge/supabase/migrations`  
- CIMA tip `acf56e0` — `FarmaFacil-App-catalogo-maestro-cima/supabase/migrations`

---

## 1. Principio

La colisión **no** es solo numérica: mismos prefijos `107`/`108`/`119` definen **dominios distintos** (pedidos/asistente vs catálogo maestro). Aplicar CIMA tal cual sobre la DB staging **sobrescribiría o fallaría** sobre objetos ya existentes (p. ej. `CREATE OR REPLACE` de `ff_get_order_by_access_token_v1` vs tablas `ff_catalog_*`).

**Estrategia autorizada más adelante:** renumerar el paquete CIMA a **≥123** (o hueco 109–118 **solo** si se demuestra ausencia de objetos y se reescribe el orden de dependencias internas), preservando el SQL de contenido.

---

## 2. Matriz número a número

| Nº | STAGING (pedidos / asistente) | Dominio | CIMA (maestro) | Dominio | Conflicto |
|----|-------------------------------|---------|----------------|---------|-----------|
| **107** | `107_price_pending_closed_orders_corrective_v1.sql` (~57 L) · comentarios / correctivo `price_pending` en líneas de pedido | Pedidos | `107_catalog_commercial_identity_v1.sql` (~730 L) · tablas `ff_catalog_*` + RPCs identidad comercial | Catálogo | **HARD** — mismo nº, objetos disjuntos; en DB staging 107 ya “consumido” |
| **108** | `108_public_order_returns_on_access_token_v1.sql` · **reemplaza** `ff_get_order_by_access_token_v1` (returns en token público) | Pedidos `/o` | `108_catalog_cima_import_v1.sql` · import CIMA, runs/errors/payloads | Catálogo | **HARD** |
| **109** | *(ausente — hueco)* | — | `109_catalog_cima_error_resolution_v1.sql` · col `resolved_at` | Catálogo | **SOFT** — libre en tip staging, pero depende de 108 CIMA |
| **110** | ausente | — | `110_catalog_sync_v1.sql` · sync runs/events/schedules/state | Catálogo | SOFT + deps 107–108 CIMA |
| **111** | ausente | — | `111_catalog_master_admin_v1.sql` · master search/sheet + `ff_isolated_staff_*` | Catálogo | SOFT + deps |
| **112** | ausente | — | `112_catalog_sync_history_v1.sql` · amplía `ff_catalog_sync_status` | Catálogo | SOFT |
| **113** | ausente | — | `113_catalog_master_sort_v1.sql` · indicadores/ordenación | Catálogo | SOFT |
| **114** | ausente | — | `114_catalog_nomenclator_accessories_v1.sql` | Catálogo | SOFT |
| **115** | ausente | — | `115_catalog_universal_import_v1.sql` · imports universales | Catálogo | SOFT |
| **116** | ausente | — | `116_catalog_master_indicators_identity_v1.sql` | Catálogo | SOFT |
| **117** | ausente | — | `117_catalog_import_sessions_v1.sql` · cols sesión import | Catálogo | SOFT |
| **118** | ausente | — | `118_catalog_intelligence_v1.sql` · jobs/propuestas/cache | Catálogo | SOFT |
| **119** | `119_assistant_customer_portal_channel_stt_v1.sql` · canal portal + STT + metering | Asistente | `119_catalog_attribute_protection.sql` · cols protección atributos | Catálogo | **HARD** |

**Colindantes STAGING (no CIMA, pero cadena pedidos):** `105` tokens kiosko · `106` valoración/devoluciones · `120`–`122` FAQs/consultas/origen QR.

---

## 3. Dependencias internas CIMA (contenido)

Orden lógico observado (no ejecutar):

```
107 identity (tablas base ff_catalog_*)
  → 108 cima import (+ runs/errors)
    → 109 error resolution
  → 110 sync framework
    → 112 sync history (touch status)
  → 111 master admin UI RPCs
    → 113–116 indicadores / nomenclátor / identity indicators
  → 115 universal import (+ 117 sessions)
  → 118 intelligence
  → 119 attribute protection (cols sobre hechos/identidad)
```

**Conclusión:** no se puede “rellenar solo 109–118” sin haber materializado antes el esquema 107–108 CIMA bajo **nuevos números**.

---

## 4. Dependencias STAGING que hay que preservar

| Objeto | Introducido / tocado | No debe ser pisado por CIMA |
|--------|----------------------|-----------------------------|
| `pharmacy_order_access_tokens` | 105 | Tablas/catálogo no relacionadas |
| `ff_get_order_by_access_token_v1` | 105 → 106 → **108** | CIMA no debe CREATE OR REPLACE este nombre |
| Valoración / returns | 106 | — |
| Assistant portal/STT | **119**–121 | Renumerar protección CIMA fuera de 119 |
| Origen QR + issue token público | **122** | — |

---

## 5. Plan de renumeración propuesto (futuro · no aplicar ahora)

| CIMA actual | Destino sugerido | Notas |
|-------------|------------------|-------|
| 107–119 catálogo | **123–135** (secuencial) | Mantener orden interno; actualizar comentarios/refs en docs CIMA |
| STAGING 119–122 asistente | **sin cambio** | Ya en DB staging |

Validación previa a apply: dry-run en copia DB o `IF NOT EXISTS` audit; smoke pedidos `/o` + catálogo SA.

---

## 6. Qué no hacer

- No `psql -f` de migs CIMA 107–119 sobre staging.  
- No reutilizar el nº 119 para attribute protection.  
- No borrar 107–108 staging para “hacer sitio”.
