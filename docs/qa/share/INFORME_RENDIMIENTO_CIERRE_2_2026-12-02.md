# Segunda entrega — cierre de rendimiento (STAGING)

**Fecha:** 02/12/2026  
**Rama:** `perf/global-optimization-2026-12-02`  
**Base:** informe 1 (`INFORME_RENDIMIENTO_GLOBAL_2026-12-02.md`) + ENTREGA 1B.1  
**Sin:** prod, APK prod, rotación de passwords QA, CIMA/Cartera, IA de pago.

> **Incidencia 02/12 (post-medición):** `staging-perf-probe.mjs --set-temp-password` alteró solo `catalog.owner.074@…` y **no restauró**. Restaurado con `E2E_PASSWORD` (kit completo verificado). Flag deshabilitado; probes usan `perf.probe.074@farmafacil.test` + magiclink.

---

## 1. Catálogo — paginación servidor

| Requisito | Implementación |
|-----------|----------------|
| Paginación real | `listPharmacyProducts` con `count: 'exact'`, `page`/`pageSize` (default 50, max 100) |
| Búsqueda sobre catálogo completo | Filtros `q`/`category`/`status` en PostgREST antes del `range` |
| Total visible | UI: «N resultados (catálogo completo) · página X / Y» |
| Acceso a todos | Navegación Anterior/Siguiente + búsqueda; import usa `listPharmacyProductIdentities` (páginas de 1000) |
| Stock no bloqueante | Sin cambios de política |
| Catálogo maestro | Sin tocar rama/maestro; solo listado farmacia |

**Evidencia probe:** `catalog_page1` → `rows:50, total:2101`; búsqueda `crema` → `total:143` (sobre catálogo completo, no sobre la página).

Archivos: `lib/pharmacies/products.ts`, `pharmacy-catalog-view.tsx`, `catalogo/actions.ts` (`searchPharmacyCatalogAction`).

---

## 2. Índice `(pharmacy_id, name)`

| Plan | Antes | Después (mig 125) |
|------|-------|-------------------|
| EXPLAIN `ORDER BY name LIMIT 50` | Seq Scan + sort **2.67 ms** | **Index Scan** `pharmacy_products_pharmacy_name_sort_idx` **0.08 ms** |
| Índice `lower(name)` | No usable para `ORDER BY name` | Conservado |

Migración aplicada en DB staging: `125_pharmacy_products_name_sort_idx_v1.sql`.  
No se eliminó ningún índice.

---

## 3. Polling unificado

- `OpsNotificationsProvider`: **una** llamada a `getPharmacyOpsNotificationSnapshotAction`.
- Campana + badge consumen el mismo snapshot.
- Poll solo con `document.visibilityState === 'visible'`.
- Refresh inmediato en `focus` y al volver a visible.
- Intervalo: 30 s (entrega 1).
- Snapshot DB paralelo (orders+consults): **p50 144 ms** (Mac→EU).

---

## 4. PDF frío

- Reuso de Chromium en `globalThis.__ffPdfBrowserSlot` dentro del mismo isolate (Fluid/warm).
- Relanzamiento único si el browser reutilizado falla.
- Plantillas/permisos/legales: sin cambio de contenido.
- Medición STAGING `/api/commercial/quote-pdf` (SA autenticado, quote aceptado):

| Hit | ms | status | bytes |
|-----|-----|--------|-------|
| cold (1º) | **4702** | 200 | 71203 |
| warm | **949 / 882 / 692** | 200 | 71203 |

Warm p50 ≈ **882 ms**; cold bajo objetivo 5 s.

---

## 5. Mediciones (sin rotar passwords)

Probe: `node scripts/staging-perf-ux-probe.mjs`  
Auth: magiclink admin + cookies SSR sintetizadas (sin Site URL localhost).  
Cliente de medición: Mac ES · 02/12/2026 · deploy `dpl_tsZof7uvWbqmX5MNKH3mYQNcVLKs` · región **dub1**.

### 5.1 ANTES (referencia entrega 1 · iad1)

| Operación | p50 (ms) | p95 (ms) |
|-----------|----------|----------|
| GET `/login` | 191 | 298 |
| GET `/e/…/catalogo` | 532 | 645 |
| DB products 500 filas | 2322 | 2391 |
| DB orders 80 | 191 | 198 |
| Catálogo UI | truncado 150 | pérdida acceso |
| PDF | sin reuso | — |

### 5.2 DESPUÉS (cierre 2)

| Operación | p50 | p95 | Notas |
|-----------|-----|-----|-------|
| GET `/login` | **140** | 232 | dub1 |
| Login→shell queries (owner) | **239** | 239 | profile∥memberships∥commercial |
| HTML auth `/f/…/dashboard` | **3179** | 3248 | cookies Next, 200, dub1 |
| HTML auth `/f/…/catalogo` | **2921** | 3825 | página 50 + total 2101 |
| HTML auth `/f/…/pedidos` | **548** | 570 | |
| HTML auth `/f/…/consultas` | **373** | 499 | |
| HTML auth `/farmacias` (SA) | **302** | 331 | nav SuperAdmin |
| DB catálogo page1 size50 | 2602 | 2625 | Mac→EU; `total:2101` |
| DB búsqueda `crema` | 4987 | 5680 | `total:143` full-set |
| DB catálogo page2 | 2662 | 2712 | acceso >150 OK |
| DB orders 80 | **221** | 301 | |
| Ops snapshot unificado | **144** | 157 | |
| Mis consultas (RPC) | **89** | 162 | |
| Valoración: lectura líneas | **181** | 215 | sin mutar |
| GET `/e/…/catalogo` | **205** | 329 | −62 % vs iad1 base |
| SA list pharmacies | **88** | 227 | |
| PDF presupuesto cold | **4702** | — | |
| PDF presupuesto warm | **882** | 949 | |

**No medido con mutación** (evitar side-effects QA): guardado valoración, cambio estado pedido, envío solicitud móvil. Equivalentes de lectura/navegación cubiertos arriba; HTML público `/e` como proxy de apertura catálogo móvil.

---

## 6. Preparación despliegue progresivo (no prod aún)

| Bloque | Contenido | Independiente de features | Dependencias | Riesgo | Pruebas regresión | Rollback |
|--------|-----------|---------------------------|--------------|--------|-------------------|----------|
| **A · Región** | `vercel.json` `regions: ["dub1"]` | Sí | Proyecto Vercel EU | Bajo | `/login`, `/e/catalogo` header `::dub1::` | Quitar regions / redeploy iad1 |
| **B · Código perf** | cache/auth, loading, poll unificado, PDF reuse, paginación UI | Sí (tras A) | Ninguna mig nueva | Medio-bajo | Login→dashboard, catálogo pág 2+, campana/badge, PDF presupuesto | Redeploy tip previo |
| **C · Migraciones** | `123`–`124` (fixes), `125` (índice sort) | `125` sí; 123/124 son funcionales | Backup / ventana corta | Bajo–medio | Pedidos SELECT, guest token, consultas digest, EXPLAIN Index Scan | No drop index sin OK; revert código + redeploy |

**Orden recomendado a prod (cuando se autorice):** A → B → C(125) → validar → resto funcional.

**Qué NO mezclar en el mismo bloque prod:** CIMA/Cartera, catálogo maestro, APK, cambios legales PDF, rotación credenciales QA.

---

## 7. Commit / deploy

- Commits: `2fe6406` (cierre 2) + docs/probe follow-up
- Deploy STAGING: `dpl_tsZof7uvWbqmX5MNKH3mYQNcVLKs` · https://farmafacil-staging.vercel.app · región **dub1**
- Índice 125: aplicado en DB staging
- Pendientes reales:
  - LCP percibido browser (Mac/iPhone) para matizar TTFB HTML auth
  - Warm-up PDF programado (opcional; cold ya ≤5 s)
  - FTS/trigram si ILIKE degrada >10k SKUs
  - Autorización prod por bloques A→B→C
  - Medir mutaciones (valoración/estado/solicitud) en ventana QA controlada
